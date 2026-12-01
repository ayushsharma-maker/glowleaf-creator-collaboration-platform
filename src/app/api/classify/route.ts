import { classifyReply } from "@/lib/classifier";
import { classifyWithRules } from "@/lib/classifier-rules";
import { ApiError, handleError, json, readBody } from "@/lib/service";

/** POST /api/classify {"text": "...", "offeredFee"?: 10000} — read a reply without changing any campaign. */
export async function POST(req: Request) {
  try {
    const body = await readBody(req);
    const text = String(body.text ?? "");
    if (!text.trim()) throw new ApiError(400, '"text" is required.');
    const offeredFee = Number(body.offeredFee) > 0 ? Number(body.offeredFee) : 10000;
    const classification =
      body.reader === "rules"
        ? classifyWithRules(text, { offeredFee })
        : await classifyReply(text, { offeredFee, stage: "reply to our first offer", deliverables: String(body.deliverables ?? "1 Reel and 2 Stories"), campaign: String(body.campaign ?? "Glow Serum Launch") });
    return json({ classification });
  } catch (e) {
    return handleError(e);
  }
}
