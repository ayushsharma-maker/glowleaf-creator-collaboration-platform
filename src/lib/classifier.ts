import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { z } from "zod";
import { sanitizeLlmReading } from "./classifier-guard";
import { classifyWithRules } from "./classifier-rules";
import type { Classification } from "./types";

/**
 * The language model is used ONLY to read the creator's email and return structured
 * facts (intent, fee named, special requests). It never sees max_fee and never decides
 * the outcome: the negotiation engine applies the business rules in plain code.
 */

const LlmSchema = z.object({
  intent: z.enum(["ACCEPT", "COUNTER", "REJECT", "QUESTION", "SPECIAL_REQUEST", "UNSUBSCRIBE", "UNCLEAR"]),
  intent_ignoring_special_requests: z.enum(["ACCEPT", "COUNTER", "REJECT", "QUESTION", "UNCLEAR"]),
  fee_inr: z.number().nullable(),
  special_requests: z.array(z.enum(["EXCLUSIVITY", "PAID_AD_USAGE", "CONTENT_REUSE"])),
  question: z.string().nullable(),
  summary: z.string(),
  confidence: z.number(),
});

const SYSTEM = `You read email replies from social-media creators to a skincare brand's collaboration offer and extract structured facts. You do not negotiate or decide anything.

Intents:
- ACCEPT: clearly agrees to do the collaboration (at the offered fee, or at a fee they state).
- COUNTER: asks for or insists on a different fee (usually higher). Use only when a specific amount is named or clearly implied by the reply.
- REJECT: declines, says it does not work, or refuses the latest offer without naming a new amount.
- QUESTION: asks a question about the brief without accepting or declining.
- SPECIAL_REQUEST: asks for exclusivity, paid-ad / whitelisting usage, or rights to reuse/licence the content (even if they also accept).
- UNSUBSCRIBE: asks not to be contacted / emailed again or to be removed from a list.
- UNCLEAR: anything ambiguous, non-committal, off-topic or empty. When in doubt, choose UNCLEAR. Never infer acceptance that is not explicit.

intent_ignoring_special_requests: what the reply would mean if any special request were removed (e.g. "Yes, but I want exclusivity" -> ACCEPT).
fee_inr: the fee the creator is proposing or agreeing to in THIS reply, in Indian rupees as a plain number (10k = 10000, 1.2 lakh = 120000). null if they did not state an amount. Ignore follower counts, durations and amounts they say they are NOT willing to accept.
special_requests: list every exclusivity / paid-ad usage / content reuse request present (empty list if none).
question: the creator's question verbatim if any, else null.
summary: one short sentence describing the reply.
confidence: 0 to 1.`;

let client: Anthropic | null = null;

export function aiEnabled(): boolean {
  return Boolean(process.env.ANTHROPIC_API_KEY);
}

export function aiModel(): string {
  return process.env.ANTHROPIC_MODEL || "claude-opus-5-5";
}

export async function classifyReply(
  text: string,
  context: { offeredFee: number; stage: string; deliverables: string; campaign: string },
): Promise<Classification> {
  const fallback = classifyWithRules(text, { offeredFee: context.offeredFee });
  if (!aiEnabled() || process.env.GLOWLEAF_DISABLE_AI === "1") return fallback;
  try {
    client ??= new Anthropic();
    const response = await client.messages.parse(
      {
        model: aiModel(),
        max_tokens: 2000,
        output_config: { effort: "low", format: zodOutputFormat(LlmSchema) },
        system: SYSTEM,
        messages: [
          {
            role: "user",
            content: `Context: The brand offered INR ${context.offeredFee} for "${context.deliverables}" in the "${context.campaign}" campaign. Conversation stage: ${context.stage}.\n\n<creator_reply>\n${text.slice(0, 6000)}\n</creator_reply>`,
          },
        ],
      },
      { timeout: 25_000, maxRetries: 1 },
    );
    if (response.stop_reason === "refusal" || !response.parsed_output) {
      return { ...fallback, summary: `${fallback.summary} (model returned no usable output; rule-based reading used)` };
    }
    const out = LlmSchema.parse(response.parsed_output);
    return sanitizeLlmReading(out, text, fallback, aiModel());
  } catch (e) {
    console.error("[classifier] model call failed, using rules:", (e as Error).message);
    return { ...fallback, summary: `${fallback.summary} (AI unavailable; rule-based reading used)` };
  }
}
