import { guardLive, handleError, json, readBody, resolveCampaign } from "@/lib/service";
import { summaryCsv, summaryLines, SUMMARY_SUBJECT } from "@/lib/templates";
import type { Campaign } from "@/lib/types";

function respond(c: Campaign, format: string) {
  const lines = summaryLines(c.invitations);
  const complete = c.status === "COMPLETED";
  if (format === "txt") {
    return new Response(lines.join("\n") + "\n", {
      headers: { "Content-Type": "text/plain; charset=utf-8", "Content-Disposition": `attachment; filename="creator-outreach-summary-${c.id}.txt"` },
    });
  }
  if (format === "csv") {
    return new Response(summaryCsv(c.invitations), {
      headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="creator-outreach-summary-${c.id}.csv"` },
    });
  }
  const emails = c.messages.filter((m) => m.kind === "summary");
  return json({ complete, subject: SUMMARY_SUBJECT, lines, text: lines.join("\n"), summaryEmails: emails });
}

/** GET /api/campaigns/:id/summary?format=json|txt|csv. Lines for unfinished invitations show AWAITING_REPLY. */
export async function GET(req: Request, ctx: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await ctx.params;
    const c = await resolveCampaign(id);
    await guardLive(req, c.mode);
    return respond(c, new URL(req.url).searchParams.get("format") || "json");
  } catch (e) {
    return handleError(e);
  }
}

export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await ctx.params;
    const body = await readBody(req);
    const c = await resolveCampaign(id, body.snapshot);
    await guardLive(req, c.mode, body);
    return respond(c, String(body.format || new URL(req.url).searchParams.get("format") || "json"));
  } catch (e) {
    return handleError(e);
  }
}
