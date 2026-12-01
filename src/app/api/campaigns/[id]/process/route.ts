import { guardLive, handleError, json, processTick, readBody, resolveCampaign } from "@/lib/service";

export const maxDuration = 60;

/**
 * POST /api/campaigns/:id/process  {"force"?: ["INV-008"], "snapshot"?: Campaign}
 * Runs time-based rules: one reminder after REMINDER_AFTER_MINUTES of silence, then NO_RESPONSE
 * after NO_RESPONSE_AFTER_MINUTES. "force" simulates the timer running out for those invitations.
 */
export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await ctx.params;
    const body = await readBody(req);
    const force = Array.isArray(body.force) ? body.force.map(String) : typeof body.force === "string" ? [body.force] : undefined;
    const campaign = await resolveCampaign(id, body.snapshot);
    // Normal timer checks are safe for anyone; forcing a timer to expire early needs the key.
    if (force?.length) await guardLive(req, campaign.mode, body);
    const result = await processTick(campaign, force);
    return json({ result, campaign });
  } catch (e) {
    return handleError(e);
  }
}
