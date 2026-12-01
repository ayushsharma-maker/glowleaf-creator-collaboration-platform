/**
 * Business-rule scenarios. Shared by the Vitest suite and the in-app "Tests" page
 * (/api/selftest), so evaluators can run the same checks in the browser.
 * Uses ONLY the deterministic engine + rule-based reader: no model, no network.
 */
import { classifyWithRules, extractFee } from "./classifier-rules";
import { applyReply, createCampaign, decideEscalation, getInvitation, tick } from "./engine";
import { SAMPLE_CREATORS, SAMPLE_INVITATIONS } from "./sample";
import { validateJsonWorkbook, validateWorkbookBuffer, buildWorkbook } from "./workbook";
import { sanitizeLlmReading } from "./classifier-guard";
import * as XLSX from "xlsx";
import type { Campaign, Creator, InvitationRow } from "./types";

export interface ScenarioResult {
  id: number;
  name: string;
  passed: boolean;
  detail: string;
}

const creator = (o: Partial<Creator> = {}): Creator => ({
  creator_id: "C001",
  name: "Riya Kapoor",
  email: "riya.kapoor@example.com",
  niche: "Skincare",
  standard_fee: 10000,
  max_fee: 14000,
  ...o,
});
const invite = (o: Partial<InvitationRow> = {}): InvitationRow => ({
  invite_id: "INV-001",
  creator_id: "C001",
  campaign: "Glow Serum Launch",
  deliverables: "1 Reel and 2 Stories",
  post_deadline: "2026-12-15",
  manager_email: "manager@example.com",
  ...o,
});

export function oneCampaign(c: Partial<Creator> = {}, i: Partial<InvitationRow> = {}): Campaign {
  return createCampaign([creator(c)], [invite(i)], { mode: "demo", now: new Date("2026-12-01T10:00:00Z") });
}

/** Feed a reply through the rule-based reader + engine (what happens without an API key). */
export function reply(c: Campaign, inviteId: string, text: string, now?: Date) {
  const inv = getInvitation(c, inviteId)!;
  return applyReply(c, inviteId, text, classifyWithRules(text, { offeredFee: inv.offeredFee }), { now });
}

const outbound = (c: Campaign, inviteId: string, kind?: string) =>
  c.messages.filter((m) => m.direction === "outbound" && m.inviteId === inviteId && (!kind || m.kind === kind));

function check(cond: boolean, msg: string) {
  if (!cond) throw new Error(msg);
}

type Case = [string, () => string];

const CASES: Case[] = [
  [
    "Standard-fee acceptance",
    () => {
      const c = oneCampaign();
      check(outbound(c, "INV-001", "invitation")[0].body.includes("₹10,000"), "invitation must offer standard_fee");
      check(!outbound(c, "INV-001", "invitation")[0].body.includes("14,000"), "invitation must not reveal max_fee");
      reply(c, "INV-001", "Sounds good, happy to do it for 10k.");
      const i = c.invitations[0];
      check(i.status === "CONFIRMED" && i.agreedFee === 10000, `expected CONFIRMED 10000, got ${i.status} ${i.agreedFee}`);
      return "Offered ₹10,000; 'happy to do it for 10k' → CONFIRMED 10000";
    },
  ],
  [
    "Counteroffer at or below maximum",
    () => {
      const c = oneCampaign();
      reply(c, "INV-001", "Can you do 14,000 instead?");
      const i = c.invitations[0];
      check(i.status === "AWAITING_REPLY" && i.offeredFee === 14000 && i.agreedFee === null, `a request is not a deal yet, got ${i.status}`);
      check(outbound(c, "INV-001", "offer_update")[0]?.body.includes("₹14,000"), "should agree to ₹14,000 and ask for confirmation");
      reply(c, "INV-001", "Yes, that works.");
      check(i.status === "CONFIRMED" && i.agreedFee === 14000, `expected CONFIRMED 14000, got ${i.status} ${i.agreedFee}`);
      const c2 = oneCampaign();
      reply(c2, "INV-001", "I'll do it for 12,500.");
      check(c2.invitations[0].status === "CONFIRMED" && c2.invitations[0].agreedFee === 12500, "a firm 'I'll do it for 12,500' is a clear yes");
      return "'Can you do 14,000?' → agreed, asked to confirm → 'Yes' → CONFIRMED 14000; 'I'll do it for 12,500' → CONFIRMED";
    },
  ],
  [
    "Request above maximum → one counteroffer at max",
    () => {
      const c = oneCampaign();
      reply(c, "INV-001", "My fee is 18k, I cannot go below that.");
      const i = c.invitations[0];
      const co = outbound(c, "INV-001", "counteroffer");
      check(i.status === "AWAITING_REPLY" && i.counterOffered && i.offeredFee === 14000, "should counter at max");
      check(co.length === 1 && co[0].body.includes("₹14,000") && !co[0].body.includes("18,000"), "counteroffer email must state exactly max");
      reply(c, "INV-001", "Okay, 14k works.");
      check(i.status === "CONFIRMED" && i.agreedFee === 14000, `expected CONFIRMED 14000, got ${i.status} ${i.agreedFee}`);
      return "18k requested → counter ₹14,000 once → accepted → CONFIRMED 14000";
    },
  ],
  [
    "Rejection of the maximum fee → polite decline",
    () => {
      const c = oneCampaign();
      reply(c, "INV-001", "My fee is 18k, I cannot go below that.");
      reply(c, "INV-001", "No, 18k is my final number. I have other offers.");
      const i = c.invitations[0];
      check(i.status === "DECLINED" && i.agreedFee === null, `expected DECLINED, got ${i.status}`);
      check(outbound(c, "INV-001", "counteroffer").length === 1, "only one counteroffer allowed");
      check(outbound(c, "INV-001", "decline").length === 1, "polite decline email expected");
      const c2 = oneCampaign();
      reply(c2, "INV-001", "My fee is 18k.");
      reply(c2, "INV-001", "How about 16k then?");
      check(c2.invitations[0].status === "DECLINED", "16k after max offer must be declined, never agreed");
      return "Insisting above max after the final offer → DECLINED with one polite email";
    },
  ],
  [
    "Unclear response → one clarification",
    () => {
      const c = oneCampaign();
      reply(c, "INV-001", "Hmm, let me see.");
      const i = c.invitations[0];
      check(i.status === "AWAITING_REPLY" && i.clarificationAsked, "should ask for clarification");
      check(outbound(c, "INV-001", "clarification").length === 1, "one clarification email");
      reply(c, "INV-001", "Yes, let's do it!");
      check(i.status === "CONFIRMED" && i.agreedFee === 10000, "clear yes after clarification confirms at offered fee");
      return "Unclear → clarification → 'yes' → CONFIRMED 10000";
    },
  ],
  [
    "Second unclear response → DECLINED",
    () => {
      const c = oneCampaign();
      reply(c, "INV-001", "Hmm, let me see.");
      reply(c, "INV-001", "Maybe, not sure yet.");
      const i = c.invitations[0];
      check(i.status === "DECLINED" && i.agreedFee === null, `expected DECLINED, got ${i.status}`);
      check(outbound(c, "INV-001", "clarification").length === 1, "never a second clarification");
      return "Unclear twice → DECLINED, no acceptance invented";
    },
  ],
  [
    "Exclusivity request → escalation",
    () => {
      const c = oneCampaign();
      reply(c, "INV-001", "Yes, but I want exclusivity for 3 months.");
      const i = c.invitations[0];
      const esc = c.messages.filter((m) => m.kind === "escalation");
      check(i.status === "ESCALATED" && i.agreedFee === null, `expected ESCALATED, got ${i.status}`);
      check(esc.length === 1 && esc[0].subject === "ESCALATION [INV-001]" && esc[0].to === "manager@example.com", "one escalation email to manager");
      check(i.escalation!.reasons.includes("EXCLUSIVITY"), "reason recorded");
      check(!/agree|accept/i.test(outbound(c, "INV-001", "holding")[0].body.replace("not agreed to or declined", "")), "holding email must not agree");
      return "Escalated to manager with subject ESCALATION [INV-001]; not accepted or refused";
    },
  ],
  [
    "Paid-ad usage rights → escalation",
    () => {
      const c = oneCampaign();
      reply(c, "INV-001", "Can you also give us the rights to use the reel in paid ads?");
      const i = c.invitations[0];
      check(i.status === "ESCALATED" && i.escalation!.reasons.includes("PAID_AD_USAGE"), `expected ESCALATED paid ads, got ${i.status}`);
      const covered = oneCampaign({}, { deliverables: "1 Reel, includes 30-day paid ads usage" });
      reply(covered, "INV-001", "Happy to do it, and fine with paid ads usage.");
      check(covered.invitations[0].status === "CONFIRMED", "request covered by the brief is not escalated");
      return "Paid-ad rights escalated; when the brief already covers it, no escalation";
    },
  ],
  [
    "Unsubscribe → opt-out, never emailed again",
    () => {
      const c = oneCampaign();
      const before = outbound(c, "INV-001").length;
      reply(c, "INV-001", "Please remove me from your mailing list.");
      const i = c.invitations[0];
      check(i.status === "DECLINED" && i.optedOut, "opted out + DECLINED");
      tick(c, { now: new Date("2026-12-02T10:00:00Z"), force: ["INV-001"] });
      check(outbound(c, "INV-001").length === before, "no emails after opt-out (incl. reminders)");
      return "Opt-out recorded; zero further creator emails, even when the reminder timer fires";
    },
  ],
  [
    "No response → exactly one reminder",
    () => {
      const c = oneCampaign();
      tick(c, { now: new Date("2026-12-01T10:10:00Z") });
      check(outbound(c, "INV-001", "reminder").length === 0, "no reminder before the window");
      tick(c, { now: new Date("2026-12-01T10:31:00Z") });
      check(outbound(c, "INV-001", "reminder").length === 1, "one reminder after 30 min");
      tick(c, { now: new Date("2026-12-01T10:40:00Z") });
      check(outbound(c, "INV-001", "reminder").length === 1, "still exactly one reminder");
      check(c.invitations[0].status === "AWAITING_REPLY", "still awaiting");
      return "Reminder at +30 min, never a second one";
    },
  ],
  [
    "No response after reminder → NO_RESPONSE",
    () => {
      const c = oneCampaign();
      tick(c, { now: new Date("2026-12-01T10:31:00Z") });
      tick(c, { now: new Date("2026-12-01T11:32:00Z") });
      const i = c.invitations[0];
      check(i.status === "NO_RESPONSE", `expected NO_RESPONSE, got ${i.status}`);
      tick(c, { now: new Date("2026-12-02T11:32:00Z") });
      check(outbound(c, "INV-001", "reminder").length === 1, "no further reminders");
      check(c.summary !== null && c.summary.lines[0] === "INV-001 | NO_RESPONSE | -", "summary line");
      return "Reminder, then NO_RESPONSE within 2 hours; never contacted again";
    },
  ],
  [
    "Missing creator → rejected, zero emails",
    () => {
      const r = validateJsonWorkbook({ Creators: [creator()], Invitations: [invite({ creator_id: "C999" })] });
      check(!r.ok && r.errors.some((e) => e.message.includes("C999")), "should flag unknown creator");
      check(r.invitations.length === 0, "no invitations released");
      return r.errors[0].message;
    },
  ],
  [
    "Missing creator email → rejected",
    () => {
      const r = validateJsonWorkbook({ Creators: [creator({ email: "" })], Invitations: [invite()] });
      check(!r.ok && r.errors.some((e) => e.field === "email"), "should flag missing email");
      const r2 = validateJsonWorkbook({ Creators: [creator({ email: "not-an-email" })], Invitations: [invite()] });
      check(!r2.ok, "invalid email rejected too");
      return r.errors.map((e) => e.message).join(" / ");
    },
  ],
  [
    "Missing manager email → rejected",
    () => {
      const r = validateJsonWorkbook({ Creators: [creator()], Invitations: [invite({ manager_email: "" })] });
      check(!r.ok && r.errors.some((e) => e.field === "manager_email"), "should flag manager email");
      return r.errors[0].message;
    },
  ],
  [
    "Missing sheet / missing columns → rejected",
    () => {
      const buf = buildWorkbook([creator()], [invite()]);
      check(validateWorkbookBuffer(buf).ok, "template-shaped workbook passes");
      const r = validateJsonWorkbook({ Creators: [creator()] });
      check(!r.ok && r.errors.some((e) => e.message.includes('Missing sheet "Invitations"')), "missing Invitations sheet");
      const r2 = validateJsonWorkbook({ Creators: [{ creator_id: "C001", name: "A", email: "a@b.co" }], Invitations: [invite()] });
      check(!r2.ok && r2.errors.some((e) => e.message.includes("standard_fee")), "missing columns");
      return "Missing sheet and missing columns both rejected";
    },
  ],
  [
    "Invalid fee values → rejected",
    () => {
      const bad = [
        creator({ standard_fee: "abc" as unknown as number }),
        creator({ standard_fee: 15000, max_fee: 12000 }),
        creator({ standard_fee: -5 }),
        creator({ max_fee: "" as unknown as number }),
      ];
      for (const b of bad) {
        const r = validateJsonWorkbook({ Creators: [b], Invitations: [invite()] });
        check(!r.ok, `should reject ${JSON.stringify(b)}`);
      }
      const ok = validateJsonWorkbook({ Creators: [creator({ standard_fee: "₹10,000" as unknown as number })], Invitations: [invite()] });
      check(ok.ok && ok.creators[0].standard_fee === 10000, "₹10,000 text parses");
      return "Non-numeric, negative, empty and max < standard all rejected";
    },
  ],
  [
    "Multiple invitations processed independently",
    () => {
      const c = createCampaign(SAMPLE_CREATORS, SAMPLE_INVITATIONS, { mode: "demo" });
      check(c.messages.filter((m) => m.kind === "invitation").length === 10, "10 invitations");
      reply(c, "INV-001", "Yes!");
      reply(c, "INV-002", "Can you do 15,000 instead?");
      reply(c, "INV-002", "Yes please.");
      reply(c, "INV-006", "Sorry, I don't think this works for me.");
      check(getInvitation(c, "INV-001")!.agreedFee === 10000, "INV-001 at its own standard fee");
      check(getInvitation(c, "INV-002")!.agreedFee === 15000, "INV-002 within its own cap");
      check(getInvitation(c, "INV-003")!.status === "AWAITING_REPLY", "others untouched");
      check(c.summary === null, "no summary until all are final");
      return "Each invitation keeps its own fees and state";
    },
  ],
  [
    "Duplicate or conflicting invitation data → rejected",
    () => {
      const r = validateJsonWorkbook({ Creators: [creator()], Invitations: [invite(), invite()] });
      check(!r.ok && r.errors.some((e) => e.message.includes("Duplicate invite_id")), "duplicate invite id");
      const r2 = validateJsonWorkbook({ Creators: [creator()], Invitations: [invite(), invite({ invite_id: "INV-002" })] });
      check(!r2.ok && r2.errors.some((e) => e.message.includes("invited twice")), "same creator twice in same campaign");
      const r3 = validateJsonWorkbook({ Creators: [creator(), creator({ name: "Other" })], Invitations: [invite()] });
      check(!r3.ok && r3.errors.some((e) => e.message.includes("Duplicate creator_id")), "duplicate creator id");
      return "Duplicate invite IDs, duplicate creator IDs and double invitations rejected";
    },
  ],
  [
    "Summary format: one line per invitation",
    () => {
      const creators = [creator(), creator({ creator_id: "C002", email: "b@example.com" }), creator({ creator_id: "C003", email: "c@example.com" }), creator({ creator_id: "C004", email: "d@example.com", standard_fee: 12000 })];
      const invs = [invite(), invite({ invite_id: "INV-002", creator_id: "C002" }), invite({ invite_id: "INV-003", creator_id: "C003" }), invite({ invite_id: "INV-004", creator_id: "C004" })];
      const c = createCampaign(creators, invs, { mode: "demo", now: new Date("2026-12-01T10:00:00Z") });
      reply(c, "INV-001", "I can do it for 12,000.", new Date("2026-12-01T10:05:00Z"));
      reply(c, "INV-002", "Sorry, I don't think this works for me.", new Date("2026-12-01T10:05:00Z"));
      reply(c, "INV-004", "Yes, but I want exclusivity for 3 months.", new Date("2026-12-01T10:05:00Z"));
      tick(c, { now: new Date("2026-12-01T10:31:00Z") });
      tick(c, { now: new Date("2026-12-01T11:32:00Z") });
      const expected = ["INV-001 | CONFIRMED | 12000", "INV-002 | DECLINED | -", "INV-003 | NO_RESPONSE | -", "INV-004 | ESCALATED | -"].join("\n");
      const summaries = c.messages.filter((m) => m.kind === "summary");
      check(summaries.length === 1, `one summary email, got ${summaries.length}`);
      check(summaries[0].subject === "Creator outreach summary", "summary subject");
      check(summaries[0].body === expected, `body mismatch:\n${summaries[0].body}`);
      decideEscalation(c, "INV-004", { outcome: "rejected", note: "", notifyCreator: true });
      check(c.messages.filter((m) => m.kind === "summary").length === 1, "summary is sent only once");
      return expected.replace(/\n/g, " ⏎ ");
    },
  ],
  [
    "Email subject formats",
    () => {
      const c = oneCampaign();
      reply(c, "INV-001", "Yes, but I want exclusivity for 3 months.");
      for (const m of c.messages.filter((m) => m.direction === "outbound")) {
        if (m.kind === "escalation") check(m.subject === "ESCALATION [INV-001]", `bad escalation subject ${m.subject}`);
        else if (m.kind === "summary") check(m.subject === "Creator outreach summary", "bad summary subject");
        else check(m.subject.startsWith("[INV-001]"), `creator subject must start with [INV-001]: ${m.subject}`);
      }
      return "[INV-001] …, ESCALATION [INV-001], Creator outreach summary";
    },
  ],
  [
    "Fee extraction and max-fee invariant (fuzz)",
    () => {
      const pairs: [string, number | null][] = [
        ["happy to do it for 10k", 10000],
        ["Can you do 15,000 instead?", 15000],
        ["₹12,500 works", 12500],
        ["1.2 lakh", 120000],
        ["Rs. 9000 please", 9000],
        ["I have 50k followers, yes", null],
        ["exclusivity for 3 months", null],
        ["15k instead of 10k", 15000],
      ];
      for (const [t, v] of pairs) check(extractFee(t) === v, `extractFee("${t}") = ${extractFee(t)}, expected ${v}`);
      // Whatever the creator says, an agreed fee never exceeds max_fee.
      for (let n = 0; n < 200; n++) {
        const std = 5000 + Math.floor(Math.random() * 10000);
        const max = std + Math.floor(Math.random() * 6000);
        const c = oneCampaign({ standard_fee: std, max_fee: max });
        const asks = [Math.floor(Math.random() * 30000), Math.floor(Math.random() * 30000)];
        reply(c, "INV-001", `Can you do ${asks[0]} instead?`);
        if (c.invitations[0].status === "AWAITING_REPLY") reply(c, "INV-001", `I need ${asks[1]}. Ok?`);
        if (c.invitations[0].status === "AWAITING_REPLY") reply(c, "INV-001", "Yes, agreed.");
        const a = c.invitations[0].agreedFee;
        check(a === null || a <= max, `agreed ${a} > max ${max}`);
      }
      return "8 fee phrasings parsed; 200 random negotiations never exceeded max_fee";
    },
  ],
  [
    "Opt-out phrasings never get another email",
    () => {
      const phrases = [
        "Please remove me from your mailing list.",
        "Please don't send me any more emails.",
        "Kindly stop sending these.",
        "Not interested, do not contact me again.",
        "unsubscribe",
        "No more emails please",
      ];
      for (const p of phrases) {
        const c = oneCampaign();
        const before = outbound(c, "INV-001").length;
        reply(c, "INV-001", p);
        tick(c, { force: ["INV-001"] });
        check(c.invitations[0].optedOut && c.invitations[0].status === "DECLINED", `"${p}" should opt out`);
        check(outbound(c, "INV-001").length === before, `"${p}" must not trigger any further email`);
      }
      const c = oneCampaign();
      reply(c, "INV-001", "Don't send me the product before we agree the fee?");
      check(!c.invitations[0].optedOut, "a normal 'don't send me the product' is not an opt-out");
      return `${phrases.length} opt-out phrasings: zero further emails`;
    },
  ],
  [
    "Excel date cells keep the right day in any time zone",
    () => {
      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet([creator()]), "Creators");
      const ws = XLSX.utils.json_to_sheet([invite({ post_deadline: "" })]);
      ws["E2"] = { t: "n", v: 46371, z: "yyyy-mm-dd" }; // 15 Dec 2026 as Excel stores it
      XLSX.utils.book_append_sheet(wb, ws, "Invitations");
      const r = validateWorkbookBuffer(XLSX.write(wb, { type: "array", bookType: "xlsx" }) as Uint8Array);
      check(r.ok && r.invitations[0].post_deadline === "2026-12-15", `got ${r.invitations[0]?.post_deadline} ${JSON.stringify(r.errors)}`);
      return "Serial 46371 → 2026-12-15 regardless of server time zone";
    },
  ],
  [
    "Unusual pricing: standard fee equals maximum",
    () => {
      const c = oneCampaign({ standard_fee: 10000, max_fee: 10000 });
      reply(c, "INV-001", "Can you do 12k?");
      check(c.invitations[0].offeredFee === 10000 && c.invitations[0].counterOffered, "counter stays at the 10,000 cap");
      reply(c, "INV-001", "Then 11k?");
      check(c.invitations[0].status === "DECLINED" && c.invitations[0].agreedFee === null, "anything above a flat cap is declined");
      const c2 = oneCampaign({ standard_fee: 10000, max_fee: 10000 });
      reply(c2, "INV-001", "Yes!");
      check(c2.invitations[0].agreedFee === 10000, "plain yes confirms at the flat fee");
      return "Flat ₹10,000 band: counter stays ₹10,000, asks above are declined";
    },
  ],
  [
    "Several managers each get only their own summary",
    () => {
      const cr = [creator(), creator({ creator_id: "C002", email: "b@example.com" })];
      const c = createCampaign(cr, [invite({ manager_email: "m1@example.com" }), invite({ invite_id: "INV-002", creator_id: "C002", manager_email: "m2@example.com" })], { mode: "demo" });
      reply(c, "INV-001", "Yes!");
      reply(c, "INV-002", "No thanks.");
      const s = c.messages.filter((m) => m.kind === "summary");
      check(s.length === 2, `expected 2 summaries, got ${s.length}`);
      check(s.find((m) => m.to === "m1@example.com")?.body === "INV-001 | CONFIRMED | 10000", "manager 1 lines");
      check(s.find((m) => m.to === "m2@example.com")?.body === "INV-002 | DECLINED | -", "manager 2 lines");
      return "m1 gets INV-001 only, m2 gets INV-002 only";
    },
  ],
  [
    "AI output guardrails",
    () => {
      const fb = classifyWithRules("x", { offeredFee: 10000 });
      const base = { intent: "ACCEPT" as const, intent_ignoring_special_requests: "ACCEPT" as const, fee_inr: 50000, special_requests: [], question: null, summary: "", confidence: 2 };
      const a = sanitizeLlmReading(base, "sounds great", fb, "m");
      check(a.fee === null && a.confidence === 1, "a fee with no digits in the email is dropped");
      const b = sanitizeLlmReading({ ...base, fee_inr: 10000 }, "Yes for 10000 but I want exclusivity", fb, "m");
      check(b.intent === "SPECIAL_REQUEST" && b.specialRequests.includes("EXCLUSIVITY"), "a missed exclusivity request is added back");
      const u = sanitizeLlmReading(base, "Please remove me from your mailing list", classifyWithRules("Please remove me from your mailing list", { offeredFee: 10000 }), "m");
      check(u.intent === "UNSUBSCRIBE", "opt-out cannot be overridden by the model");
      const n = sanitizeLlmReading({ ...base, intent: "COUNTER", fee_inr: null }, "can you pay more?", fb, "m");
      check(n.intent === "UNCLEAR", "a counteroffer with no amount is unclear");
      return "Fees need digits, special requests and opt-outs can't be dropped by the model";
    },
  ],
];

export function runScenarios(): ScenarioResult[] {
  return CASES.map(([name, fn], idx) => {
    try {
      return { id: idx + 1, name, passed: true, detail: fn() };
    } catch (e) {
      return { id: idx + 1, name, passed: false, detail: (e as Error).message };
    }
  });
}
