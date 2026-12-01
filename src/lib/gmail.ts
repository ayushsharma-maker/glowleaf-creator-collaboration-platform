import "server-only";
import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";

/**
 * Gmail sending via Google OAuth ("Connect Gmail").
 *
 *   GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET   OAuth web client from Google Cloud (secret: Sensitive)
 *   GOOGLE_REDIRECT_URI                      optional; defaults to <APP_URL or request origin>/api/auth/google/callback
 *
 * Scopes: gmail.send (send only; the app cannot read your mailbox) + openid/email (to show
 * which address is connected). The refresh token is stored encrypted (AES-256-GCM) in an
 * httpOnly cookie in the owner's browser, and also in Redis when KV/Upstash is configured so
 * cron and inbound webhooks can send too. Nothing is ever exposed to client-side JavaScript.
 */

export const GMAIL_COOKIE = "glowleaf_gmail";
export const STATE_COOKIE = "glowleaf_oauth_state";
export const GMAIL_SCOPES = ["openid", "email", "https://www.googleapis.com/auth/gmail.send"];
const TOKEN_URL = "https://oauth2.googleapis.com/token";

export interface GmailConnection {
  refreshToken: string;
  email: string;
  connectedAt: string;
}

export function googleConfigured(): boolean {
  return Boolean(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET);
}

export function redirectUri(origin: string): string {
  return process.env.GOOGLE_REDIRECT_URI || `${(process.env.APP_URL || origin).replace(/\/$/, "")}/api/auth/google/callback`;
}

export function authUrl(origin: string, state: string): string {
  const p = new URLSearchParams({
    client_id: process.env.GOOGLE_CLIENT_ID!,
    redirect_uri: redirectUri(origin),
    response_type: "code",
    scope: GMAIL_SCOPES.join(" "),
    access_type: "offline", // ask for a refresh token
    prompt: "consent", // always return a refresh token, even on reconnect
    include_granted_scopes: "true",
    state,
  });
  return `https://accounts.google.com/o/oauth2/v2/auth?${p}`;
}

export function newState(): string {
  return randomBytes(24).toString("base64url");
}

/* ---------- encryption for the cookie ---------- */

function key(): Buffer {
  return createHash("sha256")
    .update(`glowleaf-gmail|${process.env.GOOGLE_CLIENT_SECRET ?? ""}|${process.env.LIVE_ACCESS_KEY ?? ""}`)
    .digest();
}

export function sealConnection(c: GmailConnection): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key(), iv);
  const enc = Buffer.concat([cipher.update(JSON.stringify(c), "utf8"), cipher.final()]);
  return [iv, cipher.getAuthTag(), enc].map((b) => b.toString("base64url")).join(".");
}

export function openConnection(sealed: string | undefined | null): GmailConnection | null {
  if (!sealed) return null;
  try {
    const [iv, tag, enc] = sealed.split(".").map((p) => Buffer.from(p, "base64url"));
    const d = createDecipheriv("aes-256-gcm", key(), iv);
    d.setAuthTag(tag);
    const c = JSON.parse(Buffer.concat([d.update(enc), d.final()]).toString("utf8")) as GmailConnection;
    return c.refreshToken && c.email ? c : null;
  } catch {
    return null; // tampered, or the secrets changed: treat as not connected
  }
}

/* ---------- token exchange ---------- */

function decodeJwtEmail(idToken: string | undefined): string | null {
  if (!idToken) return null;
  try {
    const payload = JSON.parse(Buffer.from(idToken.split(".")[1], "base64url").toString("utf8")) as { email?: string; email_verified?: boolean };
    return payload.email && payload.email_verified !== false ? payload.email : null;
  } catch {
    return null;
  }
}

/** Exchange the OAuth code (received directly from Google over TLS) for tokens. */
export async function exchangeCode(code: string, origin: string): Promise<GmailConnection> {
  const res = await fetch(TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      code,
      client_id: process.env.GOOGLE_CLIENT_ID!,
      client_secret: process.env.GOOGLE_CLIENT_SECRET!,
      redirect_uri: redirectUri(origin),
      grant_type: "authorization_code",
    }),
  });
  const json = (await res.json().catch(() => ({}))) as { refresh_token?: string; id_token?: string; scope?: string; error?: string; error_description?: string };
  if (!res.ok) throw new Error(`Google rejected the sign-in: ${json.error_description || json.error || res.status}`);
  if (!json.scope?.includes("gmail.send")) throw new Error("Permission to send email was not granted. Tick the 'Send email on your behalf' box when connecting.");
  if (!json.refresh_token) throw new Error("Google did not return a refresh token. Remove GlowLeaf at myaccount.google.com/permissions and connect again.");
  const email = decodeJwtEmail(json.id_token);
  if (!email) throw new Error("Could not read the Gmail address from Google's response.");
  return { refreshToken: json.refresh_token, email, connectedAt: new Date().toISOString() };
}

const accessCache = new Map<string, { token: string; exp: number }>();

export class GmailAuthError extends Error {}

export async function accessToken(refreshToken: string): Promise<string> {
  const cached = accessCache.get(refreshToken);
  if (cached && cached.exp > Date.now() + 60_000) return cached.token;
  const res = await fetch(TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: process.env.GOOGLE_CLIENT_ID!,
      client_secret: process.env.GOOGLE_CLIENT_SECRET!,
      refresh_token: refreshToken,
      grant_type: "refresh_token",
    }),
  });
  const json = (await res.json().catch(() => ({}))) as { access_token?: string; expires_in?: number; error?: string; error_description?: string };
  if (!res.ok || !json.access_token) {
    if (json.error === "invalid_grant") {
      throw new GmailAuthError(
        "The Gmail connection has expired or was revoked (Google expires tokens after 7 days while the OAuth app is in Testing). Click Connect Gmail again.",
      );
    }
    throw new Error(`Could not refresh Gmail access: ${json.error_description || json.error || res.status}`);
  }
  accessCache.set(refreshToken, { token: json.access_token, exp: Date.now() + (json.expires_in ?? 3600) * 1000 });
  return json.access_token;
}

export async function revoke(refreshToken: string) {
  accessCache.delete(refreshToken);
  await fetch(`https://oauth2.googleapis.com/revoke?token=${encodeURIComponent(refreshToken)}`, { method: "POST" }).catch(() => {});
}

/* ---------- MIME ---------- */

const b64 = (s: string) => Buffer.from(s, "utf8").toString("base64");
/** RFC 2047 encoded-word so subjects/names with ₹ or other non-ASCII survive. */
export const encodeHeader = (s: string) => (/^[\x20-\x7e]*$/.test(s) ? s : `=?UTF-8?B?${b64(s)}?=`);
const wrap = (s: string) => s.replace(/.{1,76}/g, "$&\r\n").trimEnd();
const clean = (s: string) => s.replace(/[\r\n]+/g, " ").trim(); // no header injection

export function buildMime(m: { from: string; to: string; subject: string; text: string; html: string; replyTo?: string; inviteId?: string | null; messageId: string }): string {
  const boundary = `glowleaf_${randomBytes(12).toString("hex")}`;
  const fromMatch = clean(m.from).match(/^(.*)<(.+)>$/);
  const from = fromMatch ? `${encodeHeader(fromMatch[1].trim().replace(/^"|"$/g, ""))} <${fromMatch[2].trim()}>` : clean(m.from);
  const headers = [
    `From: ${from}`,
    `To: ${clean(m.to)}`,
    `Subject: ${encodeHeader(clean(m.subject))}`,
    `Message-ID: <${m.messageId}>`,
    "MIME-Version: 1.0",
    m.replyTo ? `Reply-To: ${clean(m.replyTo)}` : "",
    m.inviteId ? `X-Glowleaf-Invite: ${clean(m.inviteId)}` : "",
    `Content-Type: multipart/alternative; boundary="${boundary}"`,
  ].filter(Boolean);
  return [
    ...headers,
    "",
    `--${boundary}`,
    'Content-Type: text/plain; charset="UTF-8"',
    "Content-Transfer-Encoding: base64",
    "",
    wrap(b64(m.text)),
    `--${boundary}`,
    'Content-Type: text/html; charset="UTF-8"',
    "Content-Transfer-Encoding: base64",
    "",
    wrap(b64(m.html)),
    `--${boundary}--`,
    "",
  ].join("\r\n");
}

/** Send one MIME message through the Gmail API. Returns Gmail's message id. */
export async function gmailSend(refreshToken: string, mime: string): Promise<{ id?: string; status: number; error?: string }> {
  const token = await accessToken(refreshToken);
  const res = await fetch("https://gmail.googleapis.com/gmail/v1/users/me/messages/send", {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify({ raw: Buffer.from(mime, "utf8").toString("base64url") }),
  });
  const json = (await res.json().catch(() => ({}))) as { id?: string; error?: { message?: string; status?: string } };
  if (res.status === 401) accessCache.delete(refreshToken);
  return { id: res.ok ? json.id : undefined, status: res.status, error: json.error?.message };
}
