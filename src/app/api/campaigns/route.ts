import { createFromValidated, guardLive, handleError, hasLiveAccess, json, liveProtected, validateFromRequest } from "@/lib/service";
import { listCampaigns } from "@/lib/store";
import { configuredProvider } from "@/lib/email";

// Live campaigns send one email at a time; give a 15-creator roster room to finish.
export const maxDuration = 60;

/**
 * POST /api/campaigns — validate the workbook and, only if it is valid, create the campaign
 * and send one invitation per row. mode=demo forces simulated email.
 */
export async function POST(req: Request) {
  try {
    const result = await validateFromRequest(req);
    const mode = result.mode === "live" ? "live" : "demo";
    await guardLive(req, mode, { accessKey: result.accessKey });
    if (!result.ok) {
      return json({ ok: false, error: "Workbook failed validation. No emails were sent.", errors: result.errors, warnings: result.warnings, emailsSent: 0 }, 422);
    }
    const campaign = await createFromValidated(result, mode, { knownKeys: result.knownKeys, allowDuplicates: result.allowDuplicates });
    const failed = campaign.messages.filter((m) => m.delivery === "failed").length;
    return json({ ok: true, campaign, emailProvider: mode === "demo" ? "simulated" : configuredProvider(), emailsFailed: failed }, 201);
  } catch (e) {
    return handleError(e);
  }
}

/** Lists campaigns. When real email is enabled, only holders of LIVE_ACCESS_KEY may list. */
export async function GET(req: Request) {
  if (liveProtected() && !hasLiveAccess(req)) return json({ error: "Listing all campaigns on the server needs the LIVE_ACCESS_KEY." }, 403);
  const all = await listCampaigns();
  return json({
    campaigns: all.map((c) => ({
      id: c.id,
      name: c.name,
      mode: c.mode,
      status: c.status,
      createdAt: c.createdAt,
      invitations: c.invitations.length,
    })),
  });
}
