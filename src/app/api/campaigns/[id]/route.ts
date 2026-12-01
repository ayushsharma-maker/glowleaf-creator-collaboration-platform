import { guardLive, handleError, json, readBody, resolveCampaign } from "@/lib/service";

export async function GET(req: Request, ctx: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await ctx.params;
    const campaign = await resolveCampaign(id);
    await guardLive(req, campaign.mode);
    return json({ campaign });
  } catch (e) {
    return handleError(e);
  }
}

/** POST with {"snapshot": campaign} lets a client recover a campaign on a fresh serverless instance. */
export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await ctx.params;
    const body = await readBody(req);
    const campaign = await resolveCampaign(id, body.snapshot);
    await guardLive(req, campaign.mode, body);
    return json({ campaign });
  } catch (e) {
    return handleError(e);
  }
}
