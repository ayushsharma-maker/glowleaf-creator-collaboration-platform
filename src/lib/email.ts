import "server-only";
import { renderEmailHtml } from "./email-html";
import { buildMime, GMAIL_COOKIE, GmailAuthError, gmailSend, googleConfigured, openConnection, type GmailConnection } from "./gmail";
import { loadGmailSeal } from "./store";
import type { EmailMessage, Transport } from "./types";

/**
 * Email provider abstraction (server only; no key ever reaches the browser).
 *
 *   RESEND_API_KEY          Resend API key (Vercel: mark it Sensitive)
 *   VERIFIED_SENDER_EMAIL   sender on a domain verified in Resend, e.g. outreach@yourdomain.com
 *                           (or onboarding@resend.dev for testing to your own Resend account address)
 *   SENDER_NAME             optional display name, default "Glowleaf Partnerships"
 *   GOOGLE_CLIENT_ID/SECRET Gmail sending: the owner clicks "Connect Gmail" once (see gmail.ts)
 *   EMAIL_PROVIDER          optional: "gmail" | "resend" | "smtp" | "simulated" (forces simulation).
 *                           When unset: Gmail if Google OAuth is configured, else Resend if configured.
 *   EMAIL_REDIRECT_TO       optional: deliver every real email to this one address (safe testing)
 *   EMAIL_REPLY_TO          optional: Reply-To header
 *
 * Demo campaigns always use the simulated provider. An email is reported as "sent" only when the
 * provider accepted it and returned a message id; anything else is "failed" with the reason.
 */

export interface SendResult {
  delivery: "sent" | "simulated" | "failed";
  transport: Transport;
  providerId?: string;
  error?: string;
  deliveredTo?: string;
}

export function senderAddress(): string | null {
  const raw = (process.env.VERIFIED_SENDER_EMAIL || process.env.EMAIL_FROM || "").trim();
  if (!raw) return null;
  if (raw.includes("<")) return raw; // already "Name <email>"
  const name = (process.env.SENDER_NAME || "Glowleaf Partnerships").replace(/[<>"]/g, "");
  return `${name} <${raw}>`;
}

export type Provider = "gmail" | "resend" | "smtp" | "simulated";

export function configuredProvider(): Provider {
  const p = (process.env.EMAIL_PROVIDER || "").toLowerCase();
  if (p === "simulated") return "simulated";
  if (p === "gmail" || (p === "" && googleConfigured())) return googleConfigured() ? "gmail" : "simulated";
  if (p === "smtp") return process.env.SMTP_HOST && senderAddress() ? "smtp" : "simulated";
  if ((p === "" || p === "resend") && process.env.RESEND_API_KEY && senderAddress()) return "resend";
  return "simulated";
}

/**
 * Where a real email is actually delivered: the test inbox when EMAIL_REDIRECT_TO is set.
 * EMAIL_REDIRECT_TO=self sends every email to the sender's own mailbox (the connected Gmail,
 * or the Resend sender address), so no personal address has to be configured anywhere.
 */
export function deliveryAddress(to: string, self?: string): string {
  const r = (process.env.EMAIL_REDIRECT_TO || "").trim();
  if (!r) return to;
  if (r.toLowerCase() === "self") return self || to;
  return r;
}

function testNote(m: EmailMessage, to: string): string | undefined {
  return to.toLowerCase() !== m.to.toLowerCase() ? `TEST DELIVERY: this email was addressed to ${m.to} and redirected to the test inbox.` : undefined;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function sendResend(m: EmailMessage): Promise<SendResult> {
  const to = deliveryAddress(m.to, senderAddress()?.match(/<(.+)>/)?.[1]);
  const note = testNote(m, to);
  const payload = {
    from: senderAddress(),
    to: [to],
    subject: m.subject,
    text: note ? `${note}\n\n${m.body}` : m.body,
    html: renderEmailHtml(m.kind, m.subject, m.body, { testNote: note }),
    reply_to: process.env.EMAIL_REPLY_TO || undefined,
    headers: m.inviteId ? { "X-Glowleaf-Invite": m.inviteId } : undefined,
    tags: [
      { name: "kind", value: m.kind },
      ...(m.inviteId ? [{ name: "invite", value: m.inviteId.replace(/[^A-Za-z0-9_-]/g, "_") }] : []),
    ],
  };
  let lastError = "";
  for (let attempt = 0; attempt < 4; attempt++) {
    let res: Response;
    try {
      res = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${process.env.RESEND_API_KEY}`,
          "Content-Type": "application/json",
          "User-Agent": "glowleaf-creator-outreach/1.0",
          // Same key on every retry: Resend sends at most once per key (kept 24h).
          "Idempotency-Key": `glowleaf-${m.id}`,
        },
        body: JSON.stringify(payload),
      });
    } catch (e) {
      lastError = `Network error reaching Resend: ${(e as Error).message}`;
      await sleep(500 * (attempt + 1));
      continue;
    }
    const json = (await res.json().catch(() => ({}))) as { id?: string; message?: string; name?: string };
    if (res.ok && typeof json.id === "string" && json.id) {
      return { delivery: "sent", transport: "resend", providerId: json.id, deliveredTo: to };
    }
    const reason = json.message ? `${json.message}${json.name ? ` (${json.name})` : ""}` : `HTTP ${res.status}`;
    lastError = res.ok ? "Resend responded without a message id, so the email is not treated as sent." : `Resend rejected the email: ${reason}`;
    // Retry only what can succeed later: rate limits, an in-flight duplicate, server errors.
    const retryable = res.status === 429 || res.status === 409 || res.status >= 500;
    if (!retryable) break;
    const after = Number(res.headers.get("retry-after"));
    await sleep(Math.min(5000, Number.isFinite(after) && after > 0 ? after * 1000 : 600 * (attempt + 1)));
  }
  return { delivery: "failed", transport: "resend", error: lastError, deliveredTo: to };
}

/** The connected Gmail account: from this browser's encrypted cookie, else server storage. */
export async function gmailConnection(): Promise<GmailConnection | null> {
  try {
    const { cookies } = await import("next/headers");
    const fromCookie = openConnection((await cookies()).get(GMAIL_COOKIE)?.value);
    if (fromCookie) return fromCookie;
  } catch {
    /* not inside a request (tests, background work): fall through to storage */
  }
  return openConnection(await loadGmailSeal());
}

async function sendGmail(m: EmailMessage): Promise<SendResult> {
  const conn = await gmailConnection();
  if (!conn) {
    return { delivery: "failed", transport: "gmail", error: "Gmail is not connected. Go to Campaigns → Live email and click Connect Gmail, then retry." };
  }
  const to = deliveryAddress(m.to, conn.email);
  const note = testNote(m, to);
  const name = (process.env.SENDER_NAME || "Glowleaf Partnerships").replace(/[<>"]/g, "");
  const mime = buildMime({
    from: `${name} <${conn.email}>`, // Gmail only sends from the connected address (or its verified aliases)
    to,
    subject: m.subject,
    text: note ? `${note}\n\n${m.body}` : m.body,
    html: renderEmailHtml(m.kind, m.subject, m.body, { testNote: note }),
    replyTo: process.env.EMAIL_REPLY_TO || undefined,
    inviteId: m.inviteId,
    messageId: `glowleaf-${m.id}@glowleaf.app`,
  });
  let lastError = "";
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const r = await gmailSend(conn.refreshToken, mime);
      if (r.id) return { delivery: "sent", transport: "gmail", providerId: r.id, deliveredTo: to };
      lastError = r.status >= 200 && r.status < 300 ? "Gmail responded without a message id, so the email is not treated as sent." : `Gmail rejected the email (HTTP ${r.status}): ${r.error ?? "unknown error"}`;
      // Only a rate limit is safe to retry automatically; other errors could mean Gmail already sent it.
      if (r.status !== 429) break;
      await sleep(1000 * (attempt + 1));
    } catch (e) {
      lastError = e instanceof GmailAuthError ? e.message : `Could not reach Gmail: ${(e as Error).message}`;
      break;
    }
  }
  return { delivery: "failed", transport: "gmail", error: lastError, deliveredTo: to };
}

async function sendSmtp(m: EmailMessage): Promise<SendResult> {
  const nodemailer = await import("nodemailer");
  const to = deliveryAddress(m.to);
  const note = testNote(m, to);
  const transporter = nodemailer.createTransport({
    host: process.env.SMTP_HOST,
    port: Number(process.env.SMTP_PORT || 587),
    secure: Number(process.env.SMTP_PORT) === 465,
    auth: process.env.SMTP_USER ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS } : undefined,
  });
  const info = await transporter.sendMail({
    from: senderAddress() ?? undefined,
    to,
    subject: m.subject,
    text: note ? `${note}\n\n${m.body}` : m.body,
    html: renderEmailHtml(m.kind, m.subject, m.body, { testNote: note }),
    replyTo: process.env.EMAIL_REPLY_TO || undefined,
    headers: m.inviteId ? { "X-Glowleaf-Invite": m.inviteId } : undefined,
  });
  if (!info.messageId || (info.rejected && info.rejected.length)) {
    return { delivery: "failed", transport: "smtp", error: `SMTP server rejected ${String(info.rejected?.join(", ") || "the message")}`, deliveredTo: to };
  }
  return { delivery: "sent", transport: "smtp", providerId: info.messageId, deliveredTo: to };
}

export async function deliver(m: EmailMessage, mode: "demo" | "live"): Promise<SendResult> {
  const provider = mode === "demo" ? "simulated" : configuredProvider();
  if (provider === "simulated") return { delivery: "simulated", transport: "simulated" };
  try {
    return provider === "gmail" ? await sendGmail(m) : provider === "resend" ? await sendResend(m) : await sendSmtp(m);
  } catch (e) {
    return { delivery: "failed", transport: provider, error: (e as Error).message };
  }
}
