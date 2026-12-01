import { describe, expect, it } from "vitest";
import { runScenarios } from "@/lib/scenarios";
import { classifyWithRules } from "@/lib/classifier-rules";
import { createCampaign } from "@/lib/engine";
import { SAMPLE_CREATORS, SAMPLE_INVITATIONS, DEMO_SCRIPT } from "@/lib/sample";
import { applyReply, getInvitation, tick } from "@/lib/engine";

describe("Glowleaf business rules (independent of the LLM)", () => {
  for (const r of runScenarios()) {
    it(`${r.id}. ${r.name}`, () => {
      expect(r.passed, r.detail).toBe(true);
    });
  }
});

describe("rule-based reply reader", () => {
  const cases: [string, string, number | null][] = [
    ["Sounds good, happy to do it for 10k.", "ACCEPT", 10000],
    ["Can you do 15,000 instead?", "COUNTER", 15000],
    ["My fee is 18k, I cannot go below that.", "COUNTER", 18000],
    ["Yes, but I want exclusivity for 3 months.", "SPECIAL_REQUEST", null],
    ["Can you also give us the rights to use the reel in paid ads?", "SPECIAL_REQUEST", null],
    ["Sorry, I don't think this works for me.", "REJECT", null],
    ["Please remove me from your mailing list.", "UNSUBSCRIBE", null],
    ["Hmm, let me see.", "UNCLEAR", null],
    ["What is the posting deadline?", "QUESTION", null],
    ["Yes!", "ACCEPT", null],
    ["Please don't send me any more emails.", "UNSUBSCRIBE", null],
    ["Not for less than 15k.", "COUNTER", 15000],
    ["Let's do 14000.", "ACCEPT", 14000],
    ["I'll do it for 12,500", "ACCEPT", 12500],
  ];
  for (const [text, intent, fee] of cases) {
    it(`"${text}" → ${intent}`, () => {
      const c = classifyWithRules(text, { offeredFee: 10000 });
      expect(c.intent).toBe(intent);
      expect(c.fee).toBe(fee);
    });
  }
});

describe("guided demo script end to end", () => {
  it("resolves all 10 sample invitations with the expected summary", () => {
    const c = createCampaign(SAMPLE_CREATORS, SAMPLE_INVITATIONS, { mode: "demo" });
    for (const step of DEMO_SCRIPT) {
      if (step.reply === null) tick(c, { force: [step.inviteId] });
      else applyReply(c, step.inviteId, step.reply, classifyWithRules(step.reply, { offeredFee: getInvitation(c, step.inviteId)!.offeredFee }));
    }
    expect(c.summary?.lines).toEqual([
      "INV-001 | CONFIRMED | 10000",
      "INV-002 | CONFIRMED | 15000",
      "INV-003 | DECLINED | -",
      "INV-004 | ESCALATED | -",
      "INV-005 | ESCALATED | -",
      "INV-006 | DECLINED | -",
      "INV-007 | DECLINED | -",
      "INV-008 | NO_RESPONSE | -",
      "INV-009 | DECLINED | -",
      "INV-010 | CONFIRMED | 15000",
    ]);
    expect(c.messages.filter((m) => m.kind === "offer_update").map((m) => m.inviteId)).toEqual(["INV-002"]);
    expect(c.messages.filter((m) => m.kind === "escalation").map((m) => m.subject)).toEqual(["ESCALATION [INV-004]", "ESCALATION [INV-005]"]);
    expect(c.messages.filter((m) => m.to === "tara.joshi@example.com" && m.kind !== "invitation")).toHaveLength(0);
  });
});
