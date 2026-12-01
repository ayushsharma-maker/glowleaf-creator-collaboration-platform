import { ApiError, appUrl, guardLive, handleError, json, processReply, readBody, resolveCampaign } from "@/lib/service";

export const maxDuration = 60;

/**
 * POST /api/campaigns/:id/replies  {"inviteId": "INV-001", "text": "Sounds good!", "snapshot"?: Campaign}
 * Records a creator reply (simulated inbox) and runs it through the AI reader + negotiation engine.
 */
export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await ctx.params;
    const body = await readBody(req);
    const inviteId = String(body.inviteId ?? body.invite_id ?? "").trim();
    const text = String(body.text ?? body.reply ?? "");
    if (!inviteId) throw new ApiError(400, '"inviteId" is required.');
    if (text.length > 20000) throw new ApiError(413, "Reply text is too long.");
    const campaign = await resolveCampaign(id, body.snapshot);
    await guardLive(req, campaign.mode, body);
    // In a live campaign a reply typed into the app is a manual entry, not a simulation.
    const transport = campaign.mode === "live" ? "manual" : "simulated";
    const { outcome, classification } = await processReply(campaign, inviteId, text, { transport, appUrl: appUrl(req) });
    return json({ outcome, classification, campaign });
  } catch (e) {
    return handleError(e);
  }
}
