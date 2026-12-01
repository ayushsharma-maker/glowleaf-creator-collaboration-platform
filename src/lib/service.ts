import "server-only";
import { classifyReply } from "./classifier";
import { timingSafeEqual } from "node:crypto";
import { configuredProvider, deliver, gmailConnection, senderAddress } from "./email";
import { applyReply, createCampaign, getInvitation, tick, type ReplyOutcome } from "./engine";
import { claimInvites, loadCampaign, saveCampaign, storeKind } from "./store";
import type { Campaign, CampaignConfig, Classification, WorkbookResult } from "./types";
import { validateJsonWorkbook, validateWorkbookBuffer } from "./workbook";

export class ApiError extends Error {
  constructor(public status: number, message: string, public details?: unknown) {
    super(message);
  }
}

export function json(data: unknown, status = 200) {
  return Response.json(data, { status, headers: { "Cache-Control": "no-store" } });
}

export function handleError(e: unknown) {
  if (e instanceof ApiError) return json({ error: e.message, details: e.details }, e.status);
  console.error(e);
  return json({ error: (e as Error).message || "Internal error" }, 500);
}

export function appUrl(req: Request) {
  return process.env.APP_URL || new URL(req.url).origin;
}

export function envConfig(): Partial<CampaignConfig> {
  const n = (v: string | undefined) => (v && Number.isFinite(Number(v)) && Number(v) > 0 ? Number(v) : undefined);
  const cfg: Partial<CampaignConfig> = {};
  const r = n(process.env.REMINDER_AFTER_MINUTES);
  const nr = n(process.env.NO_RESPONSE_AFTER_MINUTES);
  if (r) cfg.reminderAfterMinutes = r;
  if (nr) cfg.noResponseAfterMinutes = nr;
  const sender = senderAddress();
  if (sender) {
    const m = sender.match(/^(.*)<(.+)>$/);
    cfg.senderEmail = m ? m[2].trim() : sender;
    if (m && m[1].trim()) cfg.senderName = m[1].trim().replace(/^"|"$/g, "");
  }
  return cfg;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * Deliver every queued email, one at a time, and record the provider's real answer.
 * Sending sequentially with a gap keeps a 15-creator roster under Resend's 10 requests/second
 * team limit. Only messages still "queued" are touched, so a message is never sent twice
 * by the app; each one also carries a provider idempotency key.
 */
export async function flush(c: Campaign, opts: { statuses?: ("queued" | "failed")[] } = {}) {
  const statuses = opts.statuses ?? ["queued"];
  const pending = c.messages.filter((m) => m.direction === "outbound" && (statuses as string[]).includes(m.delivery));
  let real = false;
  for (const m of pending) {
    if (real) await sleep(150);
    const retry = m.delivery === "failed";
    const r = await deliver(m, c.mode);
    real = r.delivery !== "simulated";
    m.delivery = r.delivery;
    m.transport = r.transport;
    m.providerId = r.providerId;
    m.error = r.error;
    m.deliveredTo = r.deliveredTo;
    m.attempts = (m.attempts ?? 0) + (real ? 1 : 0);
    const to = r.deliveredTo && r.deliveredTo.toLowerCase() !== m.to.toLowerCase() ? `${m.to} (delivered to test inbox ${r.deliveredTo})` : m.to;
    c.events.push({
      id: `ev_${m.id}_${m.attempts ?? 0}`,
      at: new Date().toISOString(),
      type: r.delivery === "sent" ? "email_sent" : r.delivery === "simulated" ? "email_simulated" : "email_failed",
      inviteId: m.inviteId,
      message:
        r.delivery === "sent"
          ? `${retry ? "Retry succeeded: e" : "E"}mail accepted by ${r.transport} (id ${r.providerId}) for ${to}: "${m.subject}"`
          : r.delivery === "simulated"
            ? `Simulated email (not actually sent) to ${m.to}: "${m.subject}"`
            : `Email to ${to} FAILED via ${r.transport}: ${r.error}`,
    });
  }
  if (pending.length) c.updatedAt = new Date().toISOString();
}

/** Re-attempt emails that failed (same idempotency key, so nothing is sent twice). */
export async function retryFailed(c: Campaign) {
  const failed = c.messages.filter((m) => m.direction === "outbound" && m.delivery === "failed");
  await flush(c, { statuses: ["failed"] });
  await saveCampaign(c);
  return { retried: failed.length, stillFailing: c.messages.filter((m) => m.direction === "outbound" && m.delivery === "failed").length };
}

/** Key that identifies "this invitation was already sent to this creator for this campaign". */
export function inviteKey(email: string, campaign: string, inviteId: string) {
  return `${email.trim().toLowerCase()}|${campaign.trim().toLowerCase()}|${inviteId.trim().toLowerCase()}`;
}

function looksLikeCampaign(x: unknown): x is Campaign {
  const c = x as Campaign;
  return Boolean(c && typeof c.id === "string" && Array.isArray(c.invitations) && Array.isArray(c.messages) && Array.isArray(c.events) && c.config);
}

/** Load a campaign from the store, or fall back to the client's snapshot (serverless without KV). */
export async function resolveCampaign(id: string, snapshot?: unknown): Promise<Campaign> {
  const stored = await loadCampaign(id);
  // A client snapshot is untrusted (anyone can edit fees or addresses in it), so it is only
  // accepted when it cannot cause a real email to be sent.
  const usable = looksLikeCampaign(snapshot) && snapshot.id === id && (await snapshotAllowed(snapshot));
  if (stored) {
    // Prefer whichever copy is newer (the client may hold a newer copy if a cold start lost memory).
    if (storeKind() === "memory" && usable && snapshot.updatedAt > stored.updatedAt && snapshot.updatedAt > stored.updatedAt && snapshot.events.length > stored.events.length) {
      return snapshot;
    }
    return stored;
  }
  if (usable) return snapshot;
  if (looksLikeCampaign(snapshot))
    throw new ApiError(404, `Live campaign ${id} was not found in server storage, and live snapshots are not accepted while real email is enabled. Configure KV/Upstash storage.`);
  throw new ApiError(404, `Campaign ${id} not found. Re-upload the workbook or include a "snapshot" of the campaign.`);
}

/** True when a real email provider is configured, i.e. live campaigns can send real email. */
export function liveProtected(): boolean {
  return configuredProvider() !== "simulated";
}

async function snapshotAllowed(c: Campaign): Promise<boolean> {
  if (c.mode === "demo" || !liveProtected()) return true;
  // With Gmail, a live email can only ever be sent from the Gmail connected in the requester's own
  // browser, so a browser that has connected Gmail may resume its own campaign from a snapshot.
  return configuredProvider() === "gmail" && Boolean(await gmailConnection());
}

function safeEqual(a: string, b: string) {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

/** Checks LIVE_ACCESS_KEY from the x-access-key header, an accessKey body field or ?key=. */
export function hasLiveAccess(req: Request, body?: Record<string, unknown>): boolean {
  const key = process.env.LIVE_ACCESS_KEY;
  if (!key) return false;
  const given = req.headers.get("x-access-key") || (typeof body?.accessKey === "string" ? body.accessKey : "") || new URL(req.url).searchParams.get("key") || "";
  return safeEqual(given, key);
}

/**
 * Who may create or change a live campaign when real email is enabled:
 * - Gmail: whoever has connected their Gmail in this browser. The encrypted, httpOnly
 *   connection cookie is the credential, and emails only ever go out from that person's own
 *   Gmail, so no extra password is needed.
 * - Resend/SMTP (a shared sender): the holder of LIVE_ACCESS_KEY.
 */
export async function guardLive(req: Request, mode: "demo" | "live", body?: Record<string, unknown>) {
  if (mode !== "live" || !liveProtected()) return;
  if (configuredProvider() === "gmail") {
    if (await gmailConnection()) return;
    throw new ApiError(403, "Connect your Gmail first: Campaigns → Live email → Connect Gmail. Live emails are sent from the Gmail connected in this browser.");
  }
  if (!process.env.LIVE_ACCESS_KEY) throw new ApiError(403, "Live email is switched off on this server: set LIVE_ACCESS_KEY to enable it. Demo mode works without it.");
  if (!hasLiveAccess(req, body)) throw new ApiError(403, "This action sends real email. Provide the live access key (x-access-key header).");
}

export async function createFromValidated(
  result: WorkbookResult,
  mode: "demo" | "live",
  opts: { knownKeys?: string[]; allowDuplicates?: boolean } = {},
): Promise<Campaign> {
  if (!result.ok) throw new ApiError(422, "Workbook failed validation. No emails were sent.", { errors: result.errors, warnings: result.warnings });
  if (mode === "live" && !opts.allowDuplicates) {
    // Never send the same invitation twice by accident (double upload, double click, re-run).
    const emailOf = new Map(result.creators.map((cr) => [cr.creator_id, cr.email]));
    const keys = result.invitations.map((i) => ({ id: i.invite_id, key: inviteKey(emailOf.get(i.creator_id) ?? "", i.campaign, i.invite_id) }));
    const client = new Set((opts.knownKeys ?? []).map((k) => k.toLowerCase()));
    let dupeKeys = keys.filter((k) => client.has(k.key)).map((k) => k.key);
    if (!dupeKeys.length) dupeKeys = await claimInvites(keys.map((k) => k.key));
    const dupes = keys.filter((k) => dupeKeys.includes(k.key)).map((k) => k.id);
    if (dupes.length) {
      throw new ApiError(
        409,
        `Not sent: ${dupes.length} invitation(s) were already emailed in an earlier live campaign (${dupes.slice(0, 5).join(", ")}${dupes.length > 5 ? ", …" : ""}). Retry failed emails from that campaign instead, or change the invite_id / campaign name for a genuinely new send.`,
        { duplicates: dupes },
      );
    }
  }
  const c = createCampaign(result.creators, result.invitations, { mode, config: envConfig() });
  c.warnings = result.warnings.map((w) => `${w.sheet}${w.row ? ` row ${w.row}` : ""}: ${w.message}`);
  await flush(c);
  await saveCampaign(c);
  return c;
}

export async function processReply(
  c: Campaign,
  inviteId: string,
  text: string,
  opts: { transport: "simulated" | "manual" | "inbound"; from?: string; appUrl: string; classification?: Classification },
): Promise<{ outcome: ReplyOutcome; classification: Classification }> {
  const inv = getInvitation(c, inviteId);
  if (!inv) throw new ApiError(404, `Invitation ${inviteId} is not part of campaign ${c.id}.`);
  const stage = inv.counterOffered ? "after our final (maximum) offer" : inv.clarificationAsked ? "after we asked for clarification" : "reply to our first offer";
  const classification =
    opts.classification ?? (await classifyReply(text, { offeredFee: inv.offeredFee, stage, deliverables: inv.deliverables, campaign: inv.campaign }));
  const outcome = applyReply(c, inviteId, text, classification, { transport: opts.transport, from: opts.from, appUrl: opts.appUrl });
  await flush(c);
  await saveCampaign(c);
  return { outcome, classification };
}

export async function processTick(c: Campaign, force?: string[]) {
  const res = tick(c, { force });
  await flush(c);
  await saveCampaign(c);
  return res;
}

export async function readBody(req: Request): Promise<Record<string, unknown>> {
  const ct = req.headers.get("content-type") || "";
  if (ct.includes("application/json")) {
    try {
      return (await req.json()) as Record<string, unknown>;
    } catch {
      throw new ApiError(400, "Request body is not valid JSON.");
    }
  }
  if (ct.includes("form")) {
    const fd = await req.formData();
    const o: Record<string, unknown> = {};
    fd.forEach((v, k) => (o[k] = v));
    return o;
  }
  const t = await req.text();
  if (!t) return {};
  try {
    return JSON.parse(t) as Record<string, unknown>;
  } catch {
    throw new ApiError(400, "Request body must be JSON or form data.");
  }
}

type ValidatedRequest = WorkbookResult & { mode?: string; accessKey?: string; knownKeys?: string[]; allowDuplicates?: boolean };

function parseKeys(v: unknown): string[] {
  try {
    const arr = typeof v === "string" ? JSON.parse(v) : v;
    return Array.isArray(arr) ? arr.filter((x): x is string => typeof x === "string").slice(0, 5000) : [];
  } catch {
    return [];
  }
}

export async function validateFromRequest(req: Request): Promise<ValidatedRequest> {
  const ct = req.headers.get("content-type") || "";
  if (ct.includes("multipart/form-data")) {
    const fd = await req.formData();
    const file = fd.get("file");
    if (!(file instanceof Blob)) throw new ApiError(400, 'Upload the workbook as multipart field "file".');
    if (file.size > 5 * 1024 * 1024) throw new ApiError(413, "Workbook is larger than 5 MB.");
    return { ...validateWorkbookBuffer(new Uint8Array(await file.arrayBuffer())), mode: String(fd.get("mode") || ""), accessKey: String(fd.get("accessKey") || ""), knownKeys: parseKeys(fd.get("knownKeys")), allowDuplicates: fd.get("allowDuplicates") === "true" };
  }
  const body = await readBody(req);
  if (typeof body.workbookBase64 === "string") {
    return { ...validateWorkbookBuffer(Uint8Array.from(Buffer.from(body.workbookBase64, "base64"))), mode: String(body.mode || ""), accessKey: String(body.accessKey || ""), knownKeys: parseKeys(body.knownKeys), allowDuplicates: body.allowDuplicates === true };
  }
  if (body.workbook || body.Creators || body.Invitations || body.creators || body.invitations) {
    return { ...validateJsonWorkbook(body.workbook ?? body), mode: String(body.mode || ""), accessKey: String(body.accessKey || ""), knownKeys: parseKeys(body.knownKeys), allowDuplicates: body.allowDuplicates === true };
  }
  throw new ApiError(400, 'Send multipart "file", JSON {"workbookBase64": "..."} or JSON {"workbook": {"Creators": [...], "Invitations": [...]}}.');
}

/** Remove quoted earlier messages from an email reply so only the new text is read. */
export function stripQuoted(text: string): string {
  const cut = text.split(/\n\s*(On .{0,300}wrote:|-{2,}\s*Original Message\s*-{2,}|From: .+\nSent: )/i)[0];
  return cut
    .split("\n")
    .filter((l) => !l.trim().startsWith(">"))
    .join("\n")
    .trim();
}
