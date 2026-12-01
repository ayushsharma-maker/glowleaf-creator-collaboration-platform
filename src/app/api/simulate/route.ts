import { classifyWithRules } from "@/lib/classifier-rules";
import { getInvitation, tick } from "@/lib/engine";
import { ApiError, appUrl, createFromValidated, flush, handleError, json, processReply, readBody, validateFromRequest } from "@/lib/service";
import { isFinal } from "@/lib/types";

export const maxDuration = 60;

/**
 * POST /api/simulate — run a whole campaign in one stateless request (for automated testing).
 * Body: {"workbook": {"Creators": [...], "Invitations": [...]}} or {"workbookBase64": "..."},
 *       "replies": {"INV-001": ["Sounds good"], "INV-003": [null, "yes"]}  (null = no reply / timer expires),
 *       "reader"?: "ai" | "rules"  (default: ai when ANTHROPIC_API_KEY is set, else rules)
 * Every invitation without enough replies is treated as silent until it reaches a final status.
 * Emails are always simulated here.
 */
export async function POST(req: Request) {
  try {
    const body = await readBody(req);
    const replies = (body.replies ?? {}) as Record<string, (string | null)[] | string | null>;
    if (typeof replies !== "object" || Array.isArray(replies)) throw new ApiError(400, '"replies" must be an object keyed by invite id.');
    const validation = await validateFromRequest(new Request(req.url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ ...body, mode: "demo" }) }));
    if (!validation.ok) {
      return json({ ok: false, error: "Workbook failed validation. No emails were sent.", errors: validation.errors, emailsSent: 0 }, 422);
    }
    const c = await createFromValidated(validation, "demo");
    const queues = new Map<string, (string | null)[]>();
    for (const [k, v] of Object.entries(replies)) {
      const inv = getInvitation(c, k);
      if (!inv) throw new ApiError(400, `replies references unknown invitation ${k}.`);
      queues.set(inv.invite_id, Array.isArray(v) ? v : [v]);
    }
    const useRules = body.reader === "rules";
    // Round-robin: one step per invitation per round, like replies arriving over time.
    for (let round = 0; round < 10; round++) {
      let any = false;
      for (const inv of c.invitations) {
        if (isFinal(inv.status)) continue;
        const q = queues.get(inv.invite_id) ?? [];
        if (round < q.length) {
          any = true;
          const r = q[round];
          if (r === null || r === undefined) tick(c, { force: [inv.invite_id] });
          else
            await processReply(c, inv.invite_id, String(r), {
              transport: "simulated",
              appUrl: appUrl(req),
              classification: useRules ? classifyWithRules(String(r), { offeredFee: inv.offeredFee }) : undefined,
            });
        }
      }
      if (!any) break;
    }
    for (let i = 0; i < 3 && !c.invitations.every((x) => isFinal(x.status)); i++) {
      tick(c, { force: c.invitations.filter((x) => !isFinal(x.status)).map((x) => x.invite_id) });
    }
    await flush(c);
    return json({
      ok: true,
      campaignId: c.id,
      summary: c.summary,
      invitations: c.invitations.map((i) => ({ invite_id: i.invite_id, status: i.status, agreed_fee: i.agreedFee, opted_out: i.optedOut, reason: i.finalReason })),
      emails: c.messages.map((m) => ({ direction: m.direction, kind: m.kind, to: m.to, subject: m.subject, body: m.body, delivery: m.delivery, classification: m.classification })),
    });
  } catch (e) {
    return handleError(e);
  }
}
