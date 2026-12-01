import type { Classification, ReplyIntent, SpecialRequestType } from "./types";

/**
 * Deterministic reply classifier. Used when no ANTHROPIC_API_KEY is configured,
 * when the model call fails, and as the reference behaviour in tests.
 */

const UNIT_WORDS = /^(?:\s*)(months?|mos?|weeks?|days?|hours?|hrs?|reels?|stories|story|posts?|videos?|followers?|subs(?:cribers)?|views?|%|percent|x\b|times)/i;

interface FeeCandidate {
  value: number;
  index: number;
  strong: boolean; // had a currency marker or k/lakh suffix
}

/** Pull the most likely fee (INR) a creator is naming. Returns null if none. */
export function extractFee(text: string): number | null {
  const t = text.replace(/ /g, " ");
  const re = /(₹|rs\.?|inr)?\s*(\d{1,3}(?:,\d{2,3})+|\d+(?:\.\d+)?)\s*(k\b|k(?=[^a-z])|thousand|lakhs?|lacs?|l\b)?/gi;
  const cands: FeeCandidate[] = [];
  let m: RegExpExecArray | null;
  while ((m = re.exec(t))) {
    const [full, cur, numRaw, unitRaw] = m;
    const after = t.slice(m.index + full.length);
    const unit = (unitRaw || "").toLowerCase();
    if (!unit && UNIT_WORDS.test(after)) continue; // "3 months", "2 stories"
    if (unit === "k" && /^\s*(followers?|subs|views)/i.test(after)) continue; // "50k followers"
    let value = Number(numRaw.replace(/,/g, ""));
    if (!Number.isFinite(value)) continue;
    if (unit === "k" || unit === "thousand") value *= 1000;
    else if (unit.startsWith("lakh") || unit.startsWith("lac") || unit === "l") value *= 100000;
    const strong = Boolean(cur) || Boolean(unit);
    if (!strong && value < 1000) continue; // bare small numbers are rarely fees
    if (value > 100_000_000) continue;
    const before = t.slice(Math.max(0, m.index - 22), m.index).toLowerCase();
    if (/(instead of|rather than|more than|not|from|up from|vs\.?|versus)\s*$/.test(before)) continue;
    if (/(\+?91[\s-]?|phone|call|whatsapp)\s*$/.test(before)) continue;
    cands.push({ value: Math.round(value), index: m.index, strong });
  }
  if (!cands.length) return null;
  const strong = cands.filter((c) => c.strong);
  const pool = strong.length ? strong : cands;
  return pool[pool.length - 1].value;
}

const RX = {
  unsubscribe:
    /(unsubscribe|remove me|take me off|leave me alone|opt(ed)?[\s-]?out|mailing list|stop (emailing|e-mailing|contacting|messaging|sending|writing)|(don'?t|do not|never) (contact|email|e-mail|message|reach out to|write to) me|(don'?t|do not|never|please stop|stop) (send(ing)?|email(ing)?|e-?mail(ing)?|messag(e|ing)|contact(ing)?|writ(e|ing)) (to )?(me|us)? ?(any ?more|again|further|these|(any )?(emails?|e-mails?|messages?|mails?))|(any ?more|no more|no further) (emails|e-mails|messages|mails|contact)|stop all (emails|communication))/i,
  exclusivity: /(exclusiv|non[-\s]?compete|only work with (you|glowleaf)|no other (skincare )?brands?)/i,
  paidAds:
    /(paid[\s-]?(ads?|media|promotions?|partnerships?|campaigns?|usage|social)|(ads?|advert(isement)?s?)\s*(usage|rights)|use (it|the (reel|video|content|post)s?|my (reel|video|content)) (in|for) (ads|advert)|in (your |paid )?ads\b|whitelist|spark ads?|dark posts?|boost(ed|ing)? (the |my )?(post|reel)|partnership ads?)/i,
  reuse: /(usage rights|content (usage|reuse|rights|licens)|re-?use|repurpos|licens(e|ing)|perpetual|in perpetuity|own(ership)? (of )?(the )?content|raw footage)/i,
  reject:
    /(not interested|(doesn'?t|does not|won'?t|will not) work for me|(don'?t|do not) think (this|it) (works|will work)|(i'?ll|i will|i have to|i must|going to|gonna) pass|\bpass on this|(have to|must|will) decline|\bdecline\b|(can'?t|cannot|won'?t|unable to) (do|take|accept|commit to) (this|it|that)|no,? thanks|not (for|right for) me|won'?t be able|not able to (do|take)|can'?t make it work|not a fit|\bno\b[.!]?$|^\s*no\b)/i,
  accept:
    /(\byes\b|\byep\b|\byup\b|\bsure\b|sounds (good|great|fine)|happy to|\bdeal\b|\bagreed?\b|works for me|count me in|i'?m in\b|let'?s do (it|this)|\bconfirm(ed)?\b|\baccept(ed)?\b|\bperfect\b|\bokay\b|\bok\b|\bdone\b|go ahead|i('?d| would) love to|on board|let'?s (do|go with|lock|settle)|i'?ll do it|i can do|(?<!(n'?t|not) )\bworks\b)/i,
  counterWords: /(can you do|could you do|how about|what about|instead|would you (do|pay|consider)|my (fee|rate|price) is|i charge|i usually charge|i need|i want|i'?d need|minimum|at least|final (number|offer|price)|cannot go below|can'?t go below|not below|bump|increase|raise|more)/i,
  unclear: /(maybe|not sure|let me (think|check|see)|i'?ll (think|get back)|will get back|depends|perhaps|possibly|hmm+|we'?ll see)/i,
};

export function detectSpecialRequests(text: string): SpecialRequestType[] {
  const out: SpecialRequestType[] = [];
  if (RX.exclusivity.test(text)) out.push("EXCLUSIVITY");
  if (RX.paidAds.test(text)) out.push("PAID_AD_USAGE");
  else if (RX.reuse.test(text)) out.push("CONTENT_REUSE");
  return out;
}

export function classifyWithRules(text: string, context: { offeredFee: number }): Classification {
  const clean = text.trim();
  const base = { source: "rules" as const, question: null as string | null };
  if (!clean) {
    return { ...base, intent: "UNCLEAR", fee: null, specialRequests: [], summary: "Empty reply.", confidence: 0.9 };
  }
  // Strip quoted previous emails ("> ..." lines and "On ... wrote:" blocks).
  const body = clean
    .split(/\n\s*On .{0,200}wrote:\s*\n/i)[0]
    .split("\n")
    .filter((l) => !l.trim().startsWith(">"))
    .join("\n");

  const fee = extractFee(body);
  const special = detectSpecialRequests(body);
  const question = body.includes("?") ? body.split(/(?<=\?)/)[0].trim().slice(0, 240) : null;

  let intent: ReplyIntent;
  let summary: string;
  if (RX.unsubscribe.test(body)) {
    intent = "UNSUBSCRIBE";
    summary = "Creator asked not to be contacted again.";
  } else if (RX.reject.test(body) && (fee === null || fee <= context.offeredFee)) {
    intent = "REJECT";
    summary = "Creator declined the offer.";
  } else if (fee !== null) {
    const counterish = RX.counterWords.test(body) || body.includes("?") || RX.reject.test(body);
    if (RX.accept.test(body) && !counterish) {
      intent = "ACCEPT";
      summary = `Creator accepted at ₹${fee.toLocaleString("en-IN")}.`;
    } else if (fee === context.offeredFee && RX.accept.test(body)) {
      intent = "ACCEPT";
      summary = `Creator accepted at ₹${fee.toLocaleString("en-IN")}.`;
    } else {
      intent = "COUNTER";
      summary = `Creator asked for ₹${fee.toLocaleString("en-IN")}.`;
    }
  } else if (RX.unclear.test(body)) {
    intent = "UNCLEAR";
    summary = "Reply does not commit either way.";
  } else if (RX.accept.test(body) && !body.includes("?")) {
    intent = "ACCEPT";
    summary = "Creator accepted the offered fee.";
  } else if (body.includes("?")) {
    intent = RX.counterWords.test(body) ? "UNCLEAR" : "QUESTION";
    summary = intent === "QUESTION" ? "Creator asked a question." : "Creator wants a different fee but named no amount.";
  } else {
    intent = "UNCLEAR";
    summary = "Could not determine what the creator wants.";
  }

  const underlyingIntent = intent;
  if (special.length && intent !== "UNSUBSCRIBE") {
    intent = "SPECIAL_REQUEST";
    summary = `Creator raised terms outside the standard brief: ${special.join(", ").toLowerCase().replace(/_/g, " ")}.`;
  }
  return { ...base, intent, underlyingIntent, fee, specialRequests: special, question, summary, confidence: 0.7 };
}
