import { decideEscalation } from "@/lib/engine";
import { ApiError, flush, guardLive, handleError, json, readBody, resolveCampaign } from "@/lib/service";
import { saveCampaign } from "@/lib/store";

export const maxDuration = 60;

/**
 * POST /api/campaigns/:id/escalations/:inviteId
 * {"decision": "approved" | "rejected", "note": "...", "notifyCreator": true}
 * Records the brand manager's decision. The AI never makes this decision.
 */
export async function POST(req: Request, ctx: { params: Promise<{ id: string; inviteId: string }> }) {
  try {
    const { id, inviteId } = await ctx.params;
    const body = await readBody(req);
    const outcome = body.decision;
    if (outcome !== "approved" && outcome !== "rejected") throw new ApiError(400, '"decision" must be "approved" or "rejected".');
    const campaign = await resolveCampaign(id, body.snapshot);
    await guardLive(req, campaign.mode, body);
    try {
      decideEscalation(campaign, inviteId, { outcome, note: String(body.note ?? "").slice(0, 2000), notifyCreator: body.notifyCreator !== false });
    } catch (e) {
      throw new ApiError(409, (e as Error).message);
    }
    await flush(campaign);
    await saveCampaign(campaign);
    return json({ campaign });
  } catch (e) {
    return handleError(e);
  }
}
