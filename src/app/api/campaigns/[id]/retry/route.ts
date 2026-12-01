import { guardLive, handleError, json, readBody, resolveCampaign, retryFailed } from "@/lib/service";

export const maxDuration = 60;

/**
 * POST /api/campaigns/:id/retry — re-attempt every email whose delivery failed.
 * Each message keeps its idempotency key, so an email the provider already accepted
 * is never delivered twice.
 */
export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await ctx.params;
    const body = await readBody(req);
    const campaign = await resolveCampaign(id, body.snapshot);
    await guardLive(req, campaign.mode, body);
    const result = await retryFailed(campaign);
    return json({ result, campaign });
  } catch (e) {
    return handleError(e);
  }
}
