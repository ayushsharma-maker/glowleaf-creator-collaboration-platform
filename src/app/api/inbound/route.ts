import { ApiError, appUrl, handleError, json, liveProtected, processReply, readBody, resolveCampaign, stripQuoted } from "@/lib/service";
import { findCampaignsByInvite } from "@/lib/store";
import type { Campaign, Invitation } from "@/lib/types";

export const maxDuration = 60;

/**
 * Inbound email webhook. Point your provider's inbound parsing (Resend inbound, SendGrid Inbound
 * Parse, Postmark, Mailgun routes, or a Zapier/Make forwarder) at POST /api/inbound.
 * Accepted bodies (JSON or form data):
 *   {"from": "...", "subject": "Re: [INV-001] ...", "text": "..."}
 *   {"type": "email.received", "data": {"from": ..., "subject": ..., "text": ...}}
 * The invitation is found from the [INV-xxx] tag in the subject (or "inviteId").
 * If INBOUND_SECRET is set, send it as header "x-inbound-secret" or ?secret=. When a real email
 * provider is configured the secret is mandatory, so nobody can post fake creator replies.
 */
function addr(v: unknown): string {
  if (!v) return "";
  if (typeof v === "string") return (v.match(/<([^>]+)>/)?.[1] ?? v).trim();
  if (Array.isArray(v)) return addr(v[0]);
  const o = v as { email?: string; address?: string; value?: unknown };
  return addr(o.email ?? o.address ?? o.value);
}

export async function POST(req: Request) {
  try {
    const secret = process.env.INBOUND_SECRET;
    if (!secret && liveProtected()) throw new ApiError(503, "Inbound email is disabled: set INBOUND_SECRET on the server.");
    if (secret) {
      const given = req.headers.get("x-inbound-secret") || new URL(req.url).searchParams.get("secret");
      if (given !== secret) throw new ApiError(401, "Invalid inbound secret.");
    }
    const raw = await readBody(req);
    const body = (raw.data && typeof raw.data === "object" ? raw.data : raw) as Record<string, unknown>;
    const from = addr(body.from ?? body.sender ?? body.From);
    const subject = String(body.subject ?? body.Subject ?? "");
    const text = String(body.text ?? body["stripped-text"] ?? body.TextBody ?? body.plain ?? body.body ?? "");
    const inviteId = String(body.inviteId ?? raw.inviteId ?? subject.match(/\[([A-Za-z0-9][A-Za-z0-9_-]*)\]/)?.[1] ?? "").trim();
    if (!inviteId) throw new ApiError(422, "Could not find an invitation id like [INV-001] in the subject.");
    const campaignId = String(body.campaignId ?? raw.campaignId ?? "");
    const allowed = (inv: Invitation) => [inv.creator.email, process.env.EMAIL_REDIRECT_TO].filter(Boolean).map((x) => x!.toLowerCase());
    const anySender = process.env.INBOUND_ALLOW_ANY_SENDER === "1";
    if (!from && !anySender) throw new ApiError(422, 'The email has no "from" address.');
    const candidates: Campaign[] = campaignId ? [await resolveCampaign(campaignId, raw.snapshot)] : await findCampaignsByInvite(inviteId);
    // Invite ids repeat across campaigns, so pick the campaign whose invitation belongs to this
    // sender, preferring one still waiting for a reply, then the newest.
    const matches = candidates
      .map((c) => ({ c, inv: c.invitations.find((i) => i.invite_id.toLowerCase() === inviteId.toLowerCase()) }))
      .filter((m): m is { c: Campaign; inv: Invitation } => Boolean(m.inv))
      .filter((m) => anySender || allowed(m.inv).includes(from.toLowerCase()));
    if (!candidates.length) throw new ApiError(404, `No campaign found for ${inviteId}. On Vercel, configure KV/Upstash so campaigns persist between requests.`);
    if (!matches.length) throw new ApiError(403, `Sender ${from} is not the creator on any invitation ${inviteId}; reply ignored.`);
    const pick = matches.find((m) => m.inv.status === "AWAITING_REPLY") ?? matches[0];
    const campaign = pick.c;
    const inv = pick.inv;
    const { outcome, classification } = await processReply(campaign, inv.invite_id, stripQuoted(text), {
      transport: "inbound",
      from: from || inv.creator.email,
      appUrl: appUrl(req),
    });
    return json({ ok: true, campaignId: campaign.id, inviteId: inv.invite_id, outcome, classification });
  } catch (e) {
    return handleError(e);
  }
}
