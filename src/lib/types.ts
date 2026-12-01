// Core domain types shared by the engine, API routes and UI.

export type FinalStatus = "CONFIRMED" | "DECLINED" | "NO_RESPONSE" | "ESCALATED";
export type InvitationStatus = "AWAITING_REPLY" | FinalStatus;

export const FINAL_STATUSES: FinalStatus[] = ["CONFIRMED", "DECLINED", "NO_RESPONSE", "ESCALATED"];

export function isFinal(status: InvitationStatus): status is FinalStatus {
  return (FINAL_STATUSES as string[]).includes(status);
}

export interface Creator {
  creator_id: string;
  name: string;
  email: string;
  niche: string;
  standard_fee: number;
  max_fee: number;
}

export interface InvitationRow {
  invite_id: string;
  creator_id: string;
  campaign: string;
  deliverables: string;
  post_deadline: string;
  manager_email: string;
}

export type ReplyIntent =
  | "ACCEPT"
  | "COUNTER"
  | "REJECT"
  | "QUESTION"
  | "SPECIAL_REQUEST"
  | "UNSUBSCRIBE"
  | "UNCLEAR";

export type SpecialRequestType = "EXCLUSIVITY" | "PAID_AD_USAGE" | "CONTENT_REUSE";

export interface Classification {
  intent: ReplyIntent;
  /** What the reply means if the special requests are set aside (e.g. ACCEPT for "yes, but I want exclusivity"). */
  underlyingIntent?: ReplyIntent;
  /** Fee the creator named in this reply, in INR. null when none was stated. */
  fee: number | null;
  specialRequests: SpecialRequestType[];
  question: string | null;
  summary: string;
  confidence: number;
  source: "llm" | "rules";
  model?: string;
}

export type MessageKind =
  | "invitation"
  | "reminder"
  | "counteroffer"
  | "offer_update"
  | "clarification"
  | "confirmation"
  | "decline"
  | "acknowledgement"
  | "holding"
  | "escalation"
  | "summary"
  | "manager_decision"
  | "creator_reply";

export type Transport = "simulated" | "manual" | "gmail" | "resend" | "smtp" | "inbound";

export interface EmailMessage {
  id: string;
  inviteId: string | null; // null for the summary email
  direction: "outbound" | "inbound";
  kind: MessageKind;
  from: string;
  to: string;
  subject: string;
  body: string;
  at: string; // ISO
  /** queued -> sent | simulated | failed. Inbound messages are "received". */
  delivery: "queued" | "sent" | "simulated" | "failed" | "received";
  transport?: Transport;
  providerId?: string;
  error?: string;
  /** Address the provider actually delivered to (differs from `to` when EMAIL_REDIRECT_TO is set). */
  deliveredTo?: string;
  attempts?: number;
  classification?: Classification;
}

export type EventType =
  | "campaign_created"
  | "invitation_generated"
  | "email_sent"
  | "email_simulated"
  | "email_failed"
  | "reply_received"
  | "reply_classified"
  | "fee_extracted"
  | "counteroffer_sent"
  | "offer_updated"
  | "clarification_requested"
  | "acceptance_received"
  | "deal_confirmed"
  | "deal_declined"
  | "escalation_created"
  | "reminder_sent"
  | "marked_no_response"
  | "opted_out"
  | "reply_ignored"
  | "manager_decision"
  | "summary_sent";

export interface CampaignEvent {
  id: string;
  at: string;
  type: EventType;
  inviteId: string | null;
  message: string;
  data?: Record<string, unknown>;
}

export interface Escalation {
  reasons: SpecialRequestType[];
  creatorRequest: string;
  explanation: string;
  createdAt: string;
  feeContext: string;
  decision?: {
    outcome: "approved" | "rejected";
    note: string;
    decidedAt: string;
    creatorNotified: boolean;
  };
}

export interface Invitation extends InvitationRow {
  creator: Creator;
  status: InvitationStatus;
  /** The fee currently on the table from Glowleaf. Starts at standard_fee. */
  offeredFee: number;
  agreedFee: number | null;
  counterOffered: boolean;
  clarificationAsked: boolean;
  reminderSent: boolean;
  optedOut: boolean;
  lastOutboundAt: string | null;
  lastInboundAt: string | null;
  finalReason: string | null;
  escalation: Escalation | null;
}

export interface CampaignConfig {
  reminderAfterMinutes: number;
  noResponseAfterMinutes: number;
  senderName: string;
  senderEmail: string;
}

export interface Campaign {
  id: string;
  name: string;
  mode: "demo" | "live";
  createdAt: string;
  updatedAt: string;
  status: "PROCESSING" | "COMPLETED";
  completedAt: string | null;
  config: CampaignConfig;
  creators: Creator[];
  invitations: Invitation[];
  messages: EmailMessage[];
  events: CampaignEvent[];
  summary: { text: string; lines: string[]; sentAt: string } | null;
  warnings: string[];
}

export interface ValidationIssue {
  sheet: "Creators" | "Invitations" | "Workbook";
  row: number | null; // Excel row number (1-based, header = 1)
  field: string | null;
  message: string;
}

export interface WorkbookResult {
  ok: boolean;
  errors: ValidationIssue[];
  warnings: ValidationIssue[];
  creators: Creator[];
  invitations: InvitationRow[];
}
