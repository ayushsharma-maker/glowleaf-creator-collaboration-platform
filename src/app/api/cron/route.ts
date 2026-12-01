import { ApiError, handleError, json, processTick } from "@/lib/service";
import { listCampaigns } from "@/lib/store";

export const maxDuration = 60;

/**
 * GET /api/cron — run reminder / no-response timers for every live campaign in the store.
 * Call it every few minutes from an external scheduler (or Vercel Cron) with
 * "Authorization: Bearer $CRON_SECRET" (or ?secret=$CRON_SECRET for schedulers that cannot set
 * headers, e.g. cron-job.org every 5 minutes). Needs KV/Upstash on serverless hosts.
 */
export async function GET(req: Request) {
  try {
    const secret = process.env.CRON_SECRET;
    const given = req.headers.get("authorization") === `Bearer ${secret}` || new URL(req.url).searchParams.get("secret") === secret;
    if (secret && !given) throw new ApiError(401, "Unauthorized");
    const out: Record<string, unknown> = {};
    for (const c of await listCampaigns()) {
      if (c.status !== "PROCESSING" || c.mode !== "live") continue;
      out[c.id] = await processTick(c);
    }
    return json({ ok: true, processed: out });
  } catch (e) {
    return handleError(e);
  }
}
