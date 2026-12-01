import { detectSpecialRequests } from "./classifier-rules";
import type { Classification, ReplyIntent, SpecialRequestType } from "./types";

export interface RawLlmReading {
  intent: ReplyIntent;
  intent_ignoring_special_requests: Exclude<ReplyIntent, "SPECIAL_REQUEST" | "UNSUBSCRIBE">;
  fee_inr: number | null;
  special_requests: SpecialRequestType[];
  question: string | null;
  summary: string;
  confidence: number;
}

/**
 * Safety checks applied to every model reading before the engine sees it.
 * - a fee must be a positive, sane number and the reply must actually contain digits
 * - deterministic opt-out and special-request detection can only add, never be removed
 * - a counteroffer without an amount is treated as unclear
 */
export function sanitizeLlmReading(out: RawLlmReading, text: string, fallback: Classification, model: string): Classification {
  let fee = out.fee_inr;
  if (fee !== null && (!Number.isFinite(fee) || fee <= 0 || fee > 100_000_000 || !/\d/.test(text))) fee = null;
  if (fee !== null) fee = Math.round(fee);
  const special = Array.from(new Set([...out.special_requests, ...detectSpecialRequests(text)]));
  let intent = out.intent;
  if (fallback.intent === "UNSUBSCRIBE") intent = "UNSUBSCRIBE";
  if (special.length && intent !== "UNSUBSCRIBE") intent = "SPECIAL_REQUEST";
  if (intent === "COUNTER" && fee === null) intent = "UNCLEAR";
  let underlying: ReplyIntent = out.intent_ignoring_special_requests;
  if (underlying === "COUNTER" && fee === null) underlying = "UNCLEAR";
  return {
    intent,
    underlyingIntent: underlying,
    fee,
    specialRequests: special,
    question: out.question,
    summary: out.summary,
    confidence: Number.isFinite(out.confidence) ? Math.max(0, Math.min(1, out.confidence)) : 0.5,
    source: "llm",
    model,
  };
}
