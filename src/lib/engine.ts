/**
 * Negotiation engine: every business rule lives here as plain, deterministic code.
 * Functions mutate the campaign passed in and queue outbound emails on campaign.messages
 * with delivery "queued". The service layer (service.ts) then delivers queued emails.
 *
 * The engine never calls a language model. It receives a Classification (from the LLM or
 * the rule-based reader) and decides what happens. No path can agree a fee above max_fee.
 */
import {
  acknowledgeDeclineEmail,
  clarificationEmail,
  confirmationEmail,
  counterofferEmail,
  escalationEmail,
  feeAgreedEmail,
  holdingEmail,
  inr,
  invitationEmail,
  managerDecisionEmail,
  politeDeclineEmail,
  REQUEST_LABEL,
  reminderEmail,
  SUMMARY_SUBJECT,
  summaryLines,
} from "./templates";
import type {
  Campaign,
  CampaignConfig,
  CampaignEvent,
  Classification,
  Creator,
  EmailMessage,
  EventType,
  Invitation,
  InvitationRow,
  MessageKind,
  SpecialRequestType,
} from "./types";
import { isFinal } from "./types";

export const DEFAULT_CONFIG: CampaignConfig = {
  reminderAfterMinutes: 30,
  noResponseAfterMinutes: 60,
  senderName: "Glowleaf Partnerships",
  senderEmail: "partnerships@glowleaf.example",
};

let seq = 0;
const uid = (p: string) => `${p}_${Date.now().toString(36)}${(++seq).toString(36)}${Math.random().toString(36).slice(2, 6)}`;

function log(c: Campaign, now: Date, type: EventType, inviteId: string | null, message: string, data?: Record<string, unknown>) {
  const ev: CampaignEvent = { id: uid("ev"), at: now.toISOString(), type, inviteId, message, data };
  c.events.push(ev);
  return ev;
}

function queue(
  c: Campaign,
  now: Date,
  inv: Invitation | null,
  kind: MessageKind,
  to: string,
  email: { subject: string; body: string },
): EmailMessage {
  // Hard rule: a creator who opted out is never emailed again.
  if (inv && inv.optedOut && to.toLowerCase() === inv.creator.email.toLowerCase()) {
    throw new Error(`Refusing to email opted-out creator for ${inv.invite_id}`);
  }
  const msg: EmailMessage = {
    id: uid("msg"),
    inviteId: inv?.invite_id ?? null,
    direction: "outbound",
    kind,
    from: `${c.config.senderName} <${c.config.senderEmail}>`,
    to,
    subject: email.subject,
    body: email.body,
    at: now.toISOString(),
    delivery: "queued",
  };
  c.messages.push(msg);
  if (inv && to.toLowerCase() === inv.creator.email.toLowerCase()) inv.lastOutboundAt = now.toISOString();
  return msg;
}

export function createCampaign(
  creators: Creator[],
  rows: InvitationRow[],
  opts: { mode: "demo" | "live"; now?: Date; config?: Partial<CampaignConfig>; openers?: Record<string, string>; id?: string },
): Campaign {
  const now = opts.now ?? new Date();
  const byId = new Map(creators.map((c) => [c.creator_id, c]));
  const names = Array.from(new Set(rows.map((r) => r.campaign)));
  const c: Campaign = {
    id: opts.id ?? uid("cmp"),
    name: names.length === 1 ? names[0] : `${names[0]} + ${names.length - 1} more`,
    mode: opts.mode,
    createdAt: now.toISOString(),
    updatedAt: now.toISOString(),
    status: "PROCESSING",
    completedAt: null,
    config: { ...DEFAULT_CONFIG, ...opts.config },
    creators,
    invitations: rows.map((r) => {
      const creator = byId.get(r.creator_id);
      if (!creator) throw new Error(`Invitation ${r.invite_id} references unknown creator ${r.creator_id}`);
      return {
        ...r,
        creator,
        status: "AWAITING_REPLY",
        offeredFee: creator.standard_fee, // Rule A: always open at standard_fee
        agreedFee: null,
        counterOffered: false,
        clarificationAsked: false,
        reminderSent: false,
        optedOut: false,
        lastOutboundAt: null,
        lastInboundAt: null,
        finalReason: null,
        escalation: null,
      } satisfies Invitation;
    }),
    messages: [],
    events: [],
    summary: null,
    warnings: [],
  };
  log(c, now, "campaign_created", null, `Campaign created with ${c.invitations.length} invitation(s) for ${creators.length} creator(s).`);
  for (const inv of c.invitations) {
    const email = invitationEmail(inv, c.config.senderName, opts.openers?.[inv.invite_id]);
    queue(c, now, inv, "invitation", inv.creator.email, email);
    log(c, now, "invitation_generated", inv.invite_id, `Invitation generated for ${inv.creator.name} at ${inr(inv.offeredFee)} (standard fee).`);
  }
  return c;
}

export function getInvitation(c: Campaign, inviteId: string): Invitation | undefined {
  return c.invitations.find((i) => i.invite_id.toLowerCase() === inviteId.toLowerCase());
}

/** Does the brief (deliverables text) already cover this kind of request? */
export function briefCovers(deliverables: string, type: SpecialRequestType): boolean {
  const d = deliverables.toLowerCase();
  if (type === "EXCLUSIVITY") return /exclusiv/.test(d) && !/no exclusiv|non-exclusiv/.test(d);
  if (type === "PAID_AD_USAGE") return /(paid[\s-]?(ads?|media|usage)|whitelist|ad usage|usage rights)/.test(d) && !/no paid/.test(d);
  return /(usage rights|content reuse|reuse rights|licens)/.test(d);
}

function finish(c: Campaign, inv: Invitation, now: Date, status: "CONFIRMED" | "DECLINED" | "NO_RESPONSE" | "ESCALATED", reason: string) {
  inv.status = status;
  inv.finalReason = reason;
  const type: EventType =
    status === "CONFIRMED" ? "deal_confirmed" : status === "DECLINED" ? "deal_declined" : status === "NO_RESPONSE" ? "marked_no_response" : "escalation_created";
  if (status !== "ESCALATED") log(c, now, type, inv.invite_id, `${inv.invite_id} → ${status}: ${reason}`);
}

function confirmAt(c: Campaign, inv: Invitation, now: Date, fee: number, why: string) {
  // Belt and braces: the cap is enforced again at the point of agreement.
  if (fee > inv.creator.max_fee) throw new Error(`Engine invariant violated: ${fee} > max_fee for ${inv.invite_id}`);
  inv.agreedFee = fee;
  inv.offeredFee = Math.max(inv.offeredFee, fee);
  log(c, now, "acceptance_received", inv.invite_id, `Creator agreed to ${inr(fee)}.`);
  finish(c, inv, now, "CONFIRMED", why);
  queue(c, now, inv, "confirmation", inv.creator.email, confirmationEmail(inv, c.config.senderName));
}

export interface ReplyOutcome {
  inviteId: string;
  action:
    | "confirmed"
    | "counteroffered"
    | "fee_agreed_pending_confirmation"
    | "declined"
    | "politely_declined"
    | "clarification_requested"
    | "escalated"
    | "opted_out"
    | "ignored";
  status: Invitation["status"];
  detail: string;
}

/** Apply a classified creator reply to an invitation. */
export function applyReply(c: Campaign, inviteId: string, text: string, cls: Classification, opts: { now?: Date; from?: string; appUrl?: string; transport?: "simulated" | "manual" | "inbound" } = {}): ReplyOutcome {
  const now = opts.now ?? new Date();
  const inv = getInvitation(c, inviteId);
  if (!inv) throw new Error(`Unknown invitation ${inviteId}`);

  c.messages.push({
    id: uid("msg"),
    inviteId: inv.invite_id,
    direction: "inbound",
    kind: "creator_reply",
    from: opts.from || inv.creator.email,
    to: c.config.senderEmail,
    subject: `Re: [${inv.invite_id}] ${inv.campaign}`,
    body: text,
    at: now.toISOString(),
    delivery: "received",
    transport: opts.transport ?? "simulated",
    classification: cls,
  });
  inv.lastInboundAt = now.toISOString();
  log(c, now, "reply_received", inv.invite_id, `Reply received from ${inv.creator.name}${opts.transport === "inbound" ? " (real inbound email)" : opts.transport === "manual" ? " (entered manually)" : " (simulated)"}.`);
  log(c, now, "reply_classified", inv.invite_id, `Classified as ${cls.intent} by ${cls.source === "llm" ? `AI (${cls.model})` : "rule engine"}: ${cls.summary}`, {
    intent: cls.intent,
    fee: cls.fee,
    specialRequests: cls.specialRequests,
    source: cls.source,
  });
  if (cls.fee !== null) log(c, now, "fee_extracted", inv.invite_id, `Fee mentioned: ${inr(cls.fee)}.`, { fee: cls.fee });

  const out = (action: ReplyOutcome["action"], detail: string): ReplyOutcome => {
    c.updatedAt = now.toISOString();
    checkCompletion(c, now);
    return { inviteId: inv.invite_id, action, status: inv.status, detail };
  };

  // Rule F: opt-out always wins, even after a final status. No email is sent.
  if (cls.intent === "UNSUBSCRIBE") {
    const wasFinal = isFinal(inv.status);
    inv.optedOut = true;
    log(c, now, "opted_out", inv.invite_id, `${inv.creator.name} opted out. They will not be emailed again.`);
    if (!wasFinal) finish(c, inv, now, "DECLINED", "Creator asked not to be contacted again (opted out).");
    return out("opted_out", "Opt-out recorded; no further emails will be sent to this creator.");
  }

  if (isFinal(inv.status)) {
    log(c, now, "reply_ignored", inv.invite_id, `Reply arrived after the invitation was already ${inv.status}; no automatic action taken.`);
    return out("ignored", `Invitation is already ${inv.status}.`);
  }

  // Rule D: rights/exclusivity not covered by the brief -> manager decides.
  const uncovered = cls.specialRequests.filter((r) => !briefCovers(inv.deliverables, r));
  if (uncovered.length) {
    const labels = uncovered.map((r) => REQUEST_LABEL[r]).join(", ");
    inv.escalation = {
      reasons: uncovered,
      creatorRequest: text,
      explanation: `The creator asked for ${labels.toLowerCase()}, which the brief for ${inv.campaign} does not mention. Glowleaf's rules say the system must neither agree to nor refuse terms outside the brief, so the decision belongs to the brand manager.`,
      createdAt: now.toISOString(),
      feeContext: `Fee on the table: ${inr(inv.offeredFee)}${cls.fee !== null ? `; creator mentioned ${inr(cls.fee)}` : ""}. Approved range ${inr(inv.creator.standard_fee)}–${inr(inv.creator.max_fee)}.`,
    };
    finish(c, inv, now, "ESCALATED", `Creator requested ${labels.toLowerCase()}, outside the brief.`);
    queue(c, now, inv, "escalation", inv.manager_email, escalationEmail(inv, text, uncovered, opts.appUrl || ""));
    log(c, now, "escalation_created", inv.invite_id, `Escalated to ${inv.manager_email}: ${labels}.`);
    queue(c, now, inv, "holding", inv.creator.email, holdingEmail(inv, c.config.senderName));
    return out("escalated", `Escalated to the brand manager (${labels}).`);
  }

  const max = inv.creator.max_fee;
  const fee = cls.fee;
  // Special requests the brief already covers are within terms: judge the rest of the reply.
  if (cls.intent === "SPECIAL_REQUEST") cls = { ...cls, intent: cls.underlyingIntent ?? "UNCLEAR" };

  // Rules A/B: fee-bearing acceptance or counteroffer.
  if ((cls.intent === "ACCEPT" || cls.intent === "COUNTER") && fee !== null) {
    if (fee <= max) {
      // A deal needs a clear yes to a specific fee. A firm statement ("happy to do it for 12k")
      // or naming exactly the fee already on the table is that yes. A request ("can you do 12k?",
      // "my fee is 12k") is agreed to by Glowleaf, but the creator must still confirm it.
      if (cls.intent === "ACCEPT" || fee === inv.offeredFee) {
        confirmAt(
          c,
          inv,
          now,
          fee,
          fee <= inv.creator.standard_fee
            ? `Creator accepted ${inr(fee)}.`
            : `Creator agreed to ${inr(fee)}, within the approved maximum of ${inr(max)}.`,
        );
        return out("confirmed", `Confirmed at ${inr(fee)}.`);
      }
      inv.offeredFee = fee;
      queue(c, now, inv, "offer_update", inv.creator.email, feeAgreedEmail(inv, c.config.senderName));
      log(c, now, "offer_updated", inv.invite_id, `Creator asked for ${inr(fee)}, within the approved maximum. Agreed to it and asked the creator to confirm.`);
      c.updatedAt = now.toISOString();
      return out("fee_agreed_pending_confirmation", `Agreed to ${inr(fee)}; waiting for the creator to confirm.`);
    }
    // fee > max
    if (!inv.counterOffered) {
      inv.counterOffered = true;
      inv.offeredFee = max;
      queue(c, now, inv, "counteroffer", inv.creator.email, counterofferEmail(inv, c.config.senderName));
      log(c, now, "counteroffer_sent", inv.invite_id, `Creator asked for ${inr(fee)}, above the approved maximum. Counteroffered ${inr(max)} (one-time).`);
      c.updatedAt = now.toISOString();
      return out("counteroffered", `Counteroffered the maximum ${inr(max)}.`);
    }
    finish(c, inv, now, "DECLINED", `Creator insisted on ${inr(fee)} after the final offer of ${inr(max)}.`);
    queue(c, now, inv, "decline", inv.creator.email, politeDeclineEmail(inv, c.config.senderName));
    return out("politely_declined", `Politely declined: ${inr(fee)} exceeds the maximum ${inr(max)}.`);
  }

  // Clear yes with no amount: they accept what is on the table.
  if (cls.intent === "ACCEPT") {
    confirmAt(c, inv, now, inv.offeredFee, `Creator accepted the offered ${inr(inv.offeredFee)}.`);
    return out("confirmed", `Confirmed at ${inr(inv.offeredFee)}.`);
  }

  if (cls.intent === "REJECT") {
    if (inv.counterOffered) {
      finish(c, inv, now, "DECLINED", `Creator turned down the final offer of ${inr(inv.offeredFee)}.`);
      queue(c, now, inv, "decline", inv.creator.email, politeDeclineEmail(inv, c.config.senderName));
      return out("politely_declined", "Creator rejected the maximum offer; politely closed.");
    }
    finish(c, inv, now, "DECLINED", "Creator declined the invitation.");
    queue(c, now, inv, "acknowledgement", inv.creator.email, acknowledgeDeclineEmail(inv, c.config.senderName));
    return out("declined", "Creator declined.");
  }

  // Rule C: QUESTION / UNCLEAR / COUNTER-without-amount / covered special request -> clarify once.
  if (!inv.clarificationAsked) {
    inv.clarificationAsked = true;
    queue(c, now, inv, "clarification", inv.creator.email, clarificationEmail(inv, c.config.senderName, cls.question));
    log(c, now, "clarification_requested", inv.invite_id, "Reply was not a clear yes or no. Asked for clarification (one-time).");
    c.updatedAt = now.toISOString();
    return out("clarification_requested", "Asked the creator to clarify.");
  }
  finish(c, inv, now, "DECLINED", "Reply was still unclear after one clarification; treated as a no.");
  return out("declined", "Still unclear after clarification; marked DECLINED.");
}

export interface TickOutcome {
  reminders: string[];
  noResponse: string[];
}

/**
 * Time-based processing (Rule E). One reminder after reminderAfterMinutes of silence;
 * NO_RESPONSE after a further noResponseAfterMinutes. `force` simulates the timer
 * expiring for the given invitation ids (used by the demo and tests).
 */
export function tick(c: Campaign, opts: { now?: Date; force?: string[] } = {}): TickOutcome {
  const now = opts.now ?? new Date();
  const res: TickOutcome = { reminders: [], noResponse: [] };
  const force = new Set((opts.force ?? []).map((s) => s.toLowerCase()));
  for (const inv of c.invitations) {
    if (inv.status !== "AWAITING_REPLY" || inv.optedOut) continue;
    const forced = force.has(inv.invite_id.toLowerCase());
    // Silence is measured from our last email to the creator, but a reply after it resets nothing:
    // the creator owes us a reply only when our email is the latest in the thread.
    const lastOut = inv.lastOutboundAt ? Date.parse(inv.lastOutboundAt) : Date.parse(c.createdAt);
    const lastIn = inv.lastInboundAt ? Date.parse(inv.lastInboundAt) : 0;
    if (lastIn > lastOut) continue;
    const silentMin = (now.getTime() - lastOut) / 60000;
    if (!inv.reminderSent) {
      if (forced || silentMin >= c.config.reminderAfterMinutes) {
        inv.reminderSent = true;
        queue(c, now, inv, "reminder", inv.creator.email, reminderEmail(inv, c.config.senderName));
        log(c, now, "reminder_sent", inv.invite_id, `No reply from ${inv.creator.name}. Sent the one allowed reminder.`);
        res.reminders.push(inv.invite_id);
      }
    } else if (forced || silentMin >= c.config.noResponseAfterMinutes) {
      finish(c, inv, now, "NO_RESPONSE", "No reply after one reminder; will not be contacted again.");
      res.noResponse.push(inv.invite_id);
    }
  }
  if (res.reminders.length || res.noResponse.length) c.updatedAt = now.toISOString();
  checkCompletion(c, now);
  return res;
}

/** Rule I: when every invitation is final, queue one summary email per manager. */
export function checkCompletion(c: Campaign, now: Date) {
  if (c.summary || !c.invitations.every((i) => isFinal(i.status))) return;
  const lines = summaryLines(c.invitations);
  const managers = Array.from(new Set(c.invitations.map((i) => i.manager_email.toLowerCase())));
  for (const m of managers) {
    const mine = c.invitations.filter((i) => i.manager_email.toLowerCase() === m);
    queue(c, now, null, "summary", mine[0].manager_email, { subject: SUMMARY_SUBJECT, body: summaryLines(mine).join("\n") });
  }
  c.summary = { text: lines.join("\n"), lines, sentAt: now.toISOString() };
  c.status = "COMPLETED";
  c.completedAt = now.toISOString();
  log(c, now, "summary_sent", null, `All ${c.invitations.length} invitations resolved. Summary sent to ${managers.join(", ")}.`);
}

/** Manager's decision on an escalation (Human Approval Centre). Status stays ESCALATED. */
export function decideEscalation(
  c: Campaign,
  inviteId: string,
  decision: { outcome: "approved" | "rejected"; note: string; notifyCreator: boolean },
  now = new Date(),
) {
  const inv = getInvitation(c, inviteId);
  if (!inv) throw new Error(`Unknown invitation ${inviteId}`);
  if (inv.status !== "ESCALATED" || !inv.escalation) throw new Error(`${inv.invite_id} is not escalated`);
  if (inv.escalation.decision) throw new Error(`${inv.invite_id} already has a decision`);
  const notify = decision.notifyCreator && !inv.optedOut;
  inv.escalation.decision = { outcome: decision.outcome, note: decision.note, decidedAt: now.toISOString(), creatorNotified: notify };
  log(c, now, "manager_decision", inv.invite_id, `Brand manager ${decision.outcome} the request${notify ? " and the creator was notified" : ""}.`);
  if (notify) queue(c, now, inv, "manager_decision", inv.creator.email, managerDecisionEmail(inv, c.config.senderName, decision.outcome, decision.note));
  c.updatedAt = now.toISOString();
}
