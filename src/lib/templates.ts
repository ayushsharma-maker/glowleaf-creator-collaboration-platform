import type { Invitation, SpecialRequestType } from "./types";

export const inr = (n: number) => `₹${n.toLocaleString("en-IN")}`;

export const creatorSubject = (inviteId: string, topic: string) => `[${inviteId}] ${topic}`;
export const escalationSubject = (inviteId: string) => `ESCALATION [${inviteId}]`;
export const SUMMARY_SUBJECT = "Creator outreach summary";

const firstName = (name: string) => name.trim().split(/\s+/)[0] || name;

const sign = (sender: string) => `\n\nWarm regards,\n${sender}\nGlowleaf Skincare`;

const brief = (inv: Invitation) =>
  `Campaign: ${inv.campaign}\nDeliverables: ${inv.deliverables}\nPosting deadline: ${inv.post_deadline}`;

export const REQUEST_LABEL: Record<SpecialRequestType, string> = {
  EXCLUSIVITY: "Exclusivity",
  PAID_AD_USAGE: "Paid-ad usage rights",
  CONTENT_REUSE: "Content reuse / licensing rights",
};

export function invitationEmail(inv: Invitation, sender: string, opener?: string) {
  const c = inv.creator;
  const hook =
    opener ||
    `We have loved your ${c.niche.toLowerCase()} content and think your audience would genuinely connect with ${inv.campaign}.`;
  return {
    subject: creatorSubject(inv.invite_id, `Collaboration invite: ${inv.campaign}`),
    body: `Hi ${firstName(c.name)},

${hook}

We would like to invite you to collaborate with Glowleaf:

${brief(inv)}
Fee: ${inr(inv.offeredFee)}

If this works for you, just reply "yes" to this email and we will lock it in. If you have any questions, reply here and we will get back to you quickly.${sign(sender)}`,
  };
}

export function reminderEmail(inv: Invitation, sender: string) {
  return {
    subject: creatorSubject(inv.invite_id, `Reminder: ${inv.campaign} collaboration`),
    body: `Hi ${firstName(inv.creator.name)},

A quick reminder about our invitation for ${inv.campaign} (${inv.deliverables}, posting by ${inv.post_deadline}) at ${inr(inv.offeredFee)}.

Could you let us know whether you would like to take part? A simple yes or no is perfect.${sign(sender)}`,
  };
}

export function counterofferEmail(inv: Invitation, sender: string) {
  return {
    subject: creatorSubject(inv.invite_id, `Our best offer for ${inv.campaign}`),
    body: `Hi ${firstName(inv.creator.name)},

Thank you for coming back to us. We would really like to work with you, and the best we are able to offer for this collaboration is ${inr(inv.offeredFee)}.

${brief(inv)}

If ${inr(inv.offeredFee)} works for you, please reply to confirm and we will lock it in.${sign(sender)}`,
  };
}

export function feeAgreedEmail(inv: Invitation, sender: string) {
  return {
    subject: creatorSubject(inv.invite_id, `We can do ${inr(inv.offeredFee)} for ${inv.campaign}`),
    body: `Hi ${firstName(inv.creator.name)},

Thanks for coming back to us. We can do ${inr(inv.offeredFee)} for this collaboration.

${brief(inv)}

Please reply "yes" to confirm ${inr(inv.offeredFee)} and we will lock it in.${sign(sender)}`,
  };
}

export function clarificationEmail(inv: Invitation, sender: string, question: string | null) {
  const answer = question
    ? `Thanks for your question. Here are the details of the brief:\n\n${brief(inv)}\nFee: ${inr(inv.offeredFee)}\n\n`
    : `Thanks for your reply. We just want to make sure we understood you correctly.\n\n`;
  return {
    subject: creatorSubject(inv.invite_id, `Quick check on ${inv.campaign}`),
    body: `Hi ${firstName(inv.creator.name)},

${answer}Could you confirm whether you would like to do this collaboration for ${inr(inv.offeredFee)}? If you have a different fee in mind, please tell us the exact amount.${sign(sender)}`,
  };
}

export function confirmationEmail(inv: Invitation, sender: string) {
  return {
    subject: creatorSubject(inv.invite_id, `Confirmed: ${inv.campaign} at ${inr(inv.agreedFee!)}`),
    body: `Hi ${firstName(inv.creator.name)},

Wonderful, you are confirmed for ${inv.campaign} at ${inr(inv.agreedFee!)}.

${brief(inv)}

Our brand manager will follow up with the product and posting details. Thank you!${sign(sender)}`,
  };
}

export function politeDeclineEmail(inv: Invitation, sender: string) {
  return {
    subject: creatorSubject(inv.invite_id, `${inv.campaign} collaboration`),
    body: `Hi ${firstName(inv.creator.name)},

Thank you for considering this. Unfortunately ${inr(inv.offeredFee)} is the most we are able to offer for this campaign, so we will not be able to go ahead this time. We would love to work together on a future campaign.${sign(sender)}`,
  };
}

export function acknowledgeDeclineEmail(inv: Invitation, sender: string) {
  return {
    subject: creatorSubject(inv.invite_id, `${inv.campaign} collaboration`),
    body: `Hi ${firstName(inv.creator.name)},

Thanks for letting us know, we completely understand. We hope to collaborate on a future campaign.${sign(sender)}`,
  };
}

export function holdingEmail(inv: Invitation, sender: string) {
  return {
    subject: creatorSubject(inv.invite_id, `Your request for ${inv.campaign}`),
    body: `Hi ${firstName(inv.creator.name)},

Thank you for your reply. Your request goes beyond the current brief, so we have passed it to our brand manager, who will get back to you directly. We have not agreed to or declined anything yet.${sign(sender)}`,
  };
}

export function escalationEmail(inv: Invitation, creatorRequest: string, reasons: SpecialRequestType[], appUrl: string) {
  const labels = reasons.map((r) => REQUEST_LABEL[r]).join(", ");
  return {
    subject: escalationSubject(inv.invite_id),
    body: `Hi,

Invitation ${inv.invite_id} needs your decision.

Creator: ${inv.creator.name} (${inv.creator.email}), ${inv.creator.niche}
${brief(inv)}
Fee on the table: ${inr(inv.offeredFee)} (approved range ${inr(inv.creator.standard_fee)} to ${inr(inv.creator.max_fee)})

What the creator asked for: ${labels}
Why this was escalated: the brief does not cover ${labels.toLowerCase()}, so the system has neither agreed to nor declined it. The creator has been told the request is with you.

Creator's message:
"""
${creatorRequest.trim()}
"""

Review and record your decision: ${appUrl}/app/approvals

Glowleaf creator outreach`,
  };
}

export function managerDecisionEmail(inv: Invitation, sender: string, outcome: "approved" | "rejected", note: string) {
  const line =
    outcome === "approved"
      ? "Our brand manager has reviewed your request and is happy to discuss it further."
      : "Our brand manager has reviewed your request and is not able to include it in this campaign.";
  return {
    subject: creatorSubject(inv.invite_id, `Update on your request for ${inv.campaign}`),
    body: `Hi ${firstName(inv.creator.name)},

${line}${note.trim() ? `\n\n${note.trim()}` : ""}${sign(sender)}`,
  };
}

/** Exactly one line per invitation: INV-001 | CONFIRMED | 12000 */
export function summaryLines(invs: Invitation[]): string[] {
  return invs.map(
    (i) => `${i.invite_id} | ${i.status} | ${i.status === "CONFIRMED" && i.agreedFee !== null ? String(i.agreedFee) : "-"}`,
  );
}

export function summaryCsv(invs: Invitation[]): string {
  const rows = [["invite_id", "status", "agreed_fee"]];
  for (const i of invs) rows.push([i.invite_id, i.status, i.status === "CONFIRMED" && i.agreedFee !== null ? String(i.agreedFee) : "-"]);
  return rows.map((r) => r.join(",")).join("\n") + "\n";
}
