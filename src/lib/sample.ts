import type { Creator, InvitationRow } from "./types";

/** Sample roster used by demo mode. Everything is processed by the real engine. */
export const SAMPLE_CREATORS: Creator[] = [
  { creator_id: "C001", name: "Riya Kapoor", email: "riya.kapoor@example.com", niche: "Skincare", standard_fee: 10000, max_fee: 14000 },
  { creator_id: "C002", name: "Arjun Mehta", email: "arjun.mehta@example.com", niche: "Men's grooming", standard_fee: 12000, max_fee: 16000 },
  { creator_id: "C003", name: "Sana Sheikh", email: "sana.sheikh@example.com", niche: "Beauty", standard_fee: 8000, max_fee: 11000 },
  { creator_id: "C004", name: "Kabir Rao", email: "kabir.rao@example.com", niche: "Lifestyle", standard_fee: 15000, max_fee: 20000 },
  { creator_id: "C005", name: "Meera Iyer", email: "meera.iyer@example.com", niche: "Clean beauty", standard_fee: 9000, max_fee: 12000 },
  { creator_id: "C006", name: "Dev Malhotra", email: "dev.malhotra@example.com", niche: "Fitness & self-care", standard_fee: 11000, max_fee: 13000 },
  { creator_id: "C007", name: "Tara Joshi", email: "tara.joshi@example.com", niche: "Wellness", standard_fee: 7000, max_fee: 9000 },
  { creator_id: "C008", name: "Nikhil Verma", email: "nikhil.verma@example.com", niche: "Travel & sun care", standard_fee: 13000, max_fee: 17000 },
  { creator_id: "C009", name: "Aisha Khan", email: "aisha.khan@example.com", niche: "Makeup", standard_fee: 9500, max_fee: 12500 },
  { creator_id: "C010", name: "Rohan Das", email: "rohan.das@example.com", niche: "Skincare science", standard_fee: 11000, max_fee: 15000 },
];

export const SAMPLE_INVITATIONS: InvitationRow[] = SAMPLE_CREATORS.map((c, i) => ({
  invite_id: `INV-${String(i + 1).padStart(3, "0")}`,
  creator_id: c.creator_id,
  campaign: "Glow Serum Launch",
  deliverables: i % 3 === 1 ? "1 Reel" : "1 Reel and 2 Stories",
  post_deadline: "2026-12-15",
  manager_email: "manager@example.com",
}));

export interface ScriptStep {
  inviteId: string;
  /** null = the creator stays silent and the timer runs out */
  reply: string | null;
  narration: string;
}

/** Guided demo script: one realistic scenario per business rule. */
export const DEMO_SCRIPT: ScriptStep[] = [
  { inviteId: "INV-001", reply: "Sounds good, happy to do it for 10k.", narration: "Clear yes at the standard fee → CONFIRMED at ₹10,000." },
  { inviteId: "INV-002", reply: "Can you do 15,000 instead?", narration: "Asks ₹15,000: above standard (₹12,000) but within the ₹16,000 cap → Glowleaf agrees and asks Arjun to confirm. A question is not yet a deal." },
  { inviteId: "INV-003", reply: "My fee is 18k, I cannot go below that.", narration: "₹18,000 is above the ₹11,000 cap → one counteroffer at exactly ₹11,000." },
  { inviteId: "INV-003", reply: "No, 18k is my final number.", narration: "Insists above the cap after the final offer → polite no, DECLINED." },
  { inviteId: "INV-004", reply: "Yes, but I want exclusivity for 3 months.", narration: "Exclusivity is not in the brief → ESCALATED to the manager, no promise made." },
  { inviteId: "INV-005", reply: "Can you also give us the rights to use the reel in paid ads?", narration: "Paid-ad usage rights → separate ESCALATION email to the manager." },
  { inviteId: "INV-006", reply: "Sorry, I don't think this works for me.", narration: "Polite rejection → DECLINED." },
  { inviteId: "INV-007", reply: "Please remove me from your mailing list.", narration: "Opt-out recorded. No further emails, ever → DECLINED." },
  { inviteId: "INV-008", reply: null, narration: "Silence → exactly one reminder is sent." },
  { inviteId: "INV-009", reply: "Hmm, let me see.", narration: "Unclear → the system asks for clarification once." },
  { inviteId: "INV-010", reply: "18k?", narration: "₹18,000 is above Rohan's ₹15,000 cap → counteroffer ₹15,000." },
  { inviteId: "INV-008", reply: null, narration: "Still silent after the reminder → NO_RESPONSE. Never chased again." },
  { inviteId: "INV-009", reply: "I'll think about it and maybe get back.", narration: "Still unclear after clarification → treated as a no, DECLINED." },
  { inviteId: "INV-002", reply: "Yes, 15k works. Let's lock it.", narration: "Clear yes to ₹15,000 → CONFIRMED." },
  { inviteId: "INV-010", reply: "Okay, 15k works. Let's do it.", narration: "Clear yes to ₹15,000 → CONFIRMED. All 10 resolved → summary email sent." },
];

export const REPLY_PRESETS: { label: string; text: string }[] = [
  { label: "Accept", text: "Sounds good, happy to do it for the offered fee!" },
  { label: "Yes", text: "Yes, that works. Let's lock it in." },
  { label: "Counter within cap", text: "Can you do {within} instead?" },
  { label: "Counter above cap", text: "My fee is {above}, I cannot go below that." },
  { label: "Reject", text: "Sorry, I don't think this works for me." },
  { label: "Exclusivity", text: "Yes, but I want exclusivity for 3 months." },
  { label: "Paid ads", text: "Can you also give us the rights to use the reel in paid ads?" },
  { label: "Unclear", text: "Hmm, let me see." },
  { label: "Unsubscribe", text: "Please remove me from your mailing list." },
];
