"use client";

import clsx from "clsx";
import {
  AlertTriangle,
  ArrowDownLeft,
  ArrowUpRight,
  Bell,
  Bot,
  CheckCircle2,
  CircleDashed,
  Clock,
  FileSpreadsheet,
  Handshake,
  Mail,
  MailX,
  MessageSquareText,
  Send,
  ShieldAlert,
  Sparkles,
  UserX,
  XCircle,
} from "lucide-react";
import { useState } from "react";
import type { CampaignEvent, EmailMessage, Invitation, InvitationStatus } from "@/lib/types";
import { REPLY_PRESETS } from "@/lib/sample";
import { renderEmailHtml } from "@/lib/email-html";

export const inr = (n: number | null | undefined) => (n === null || n === undefined ? "—" : `₹${n.toLocaleString("en-IN")}`);

export function timeAgo(iso: string) {
  const d = new Date(iso);
  return d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" });
}

const STATUS_STYLE: Record<InvitationStatus, { label: string; cls: string; dot: string }> = {
  AWAITING_REPLY: { label: "In progress", cls: "bg-white text-ink border-line", dot: "bg-violet animate-pulse-dot" },
  CONFIRMED: { label: "Confirmed", cls: "bg-lime text-ink border-lime-2", dot: "bg-ink" },
  DECLINED: { label: "Declined", cls: "bg-ink text-white border-ink", dot: "bg-white/70" },
  NO_RESPONSE: { label: "No response", cls: "bg-[#ecebe5] text-muted border-line", dot: "bg-muted" },
  ESCALATED: { label: "Escalated", cls: "bg-violet text-white border-violet", dot: "bg-white" },
};

export function StatusPill({ status, className }: { status: InvitationStatus; className?: string }) {
  const s = STATUS_STYLE[status];
  return (
    <span className={clsx("inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold uppercase tracking-wide", s.cls, className)}>
      <span className={clsx("h-1.5 w-1.5 rounded-full", s.dot)} />
      {status === "AWAITING_REPLY" ? s.label : status}
    </span>
  );
}

export const TILE_COLORS = ["#ff8a3d", "#9fd8a8", "#ffc53d", "#5bb8e8", "#f7a1c4", "#b9a5ff", "#c8f53a", "#4fbf9f"];

export function tileColor(name: string) {
  return TILE_COLORS[Array.from(name).reduce((a, ch) => a + ch.charCodeAt(0), 0) % TILE_COLORS.length];
}

export function Avatar({ name, size = 40, className }: { name: string; size?: number; className?: string }) {
  const initials = name
    .split(/\s+/)
    .map((p) => p[0])
    .slice(0, 2)
    .join("")
    .toUpperCase();
  return (
    <div
      className={clsx("grid shrink-0 place-items-center rounded-2xl font-display font-bold text-ink", className)}
      style={{ width: size, height: size, fontSize: size * 0.36, background: tileColor(name) }}
      aria-hidden
    >
      {initials}
    </div>
  );
}

/** Large portrait-style placeholder tile (no real photos of creators are used). */
export function CreatorTile({ name, className, children, color }: { name: string; className?: string; children?: React.ReactNode; color?: string }) {
  const initials = name
    .split(/\s+/)
    .map((p) => p[0])
    .slice(0, 2)
    .join("")
    .toUpperCase();
  return (
    <div className={clsx("relative overflow-hidden rounded-[1.6rem]", className)} style={{ background: color ?? tileColor(name) }} aria-hidden>
      <svg viewBox="0 0 200 200" className="absolute inset-x-0 bottom-0 h-[82%] w-full text-ink/15" preserveAspectRatio="xMidYMax meet">
        <circle cx="100" cy="78" r="40" fill="currentColor" />
        <path d="M22 200c4-52 38-80 78-80s74 28 78 80z" fill="currentColor" />
      </svg>
      <span className="absolute left-4 top-3 font-display text-3xl font-extrabold text-ink/80">{initials}</span>
      {children}
    </div>
  );
}

export function DeliveryBadge({ m }: { m: EmailMessage }) {
  if (m.direction === "inbound")
    return (
      <span className={clsx("rounded-full px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider", m.transport === "inbound" ? "bg-lime text-ink" : "bg-violet-soft text-violet")}>
        {m.transport === "inbound" ? "Real inbound" : m.transport === "manual" ? "Entered manually" : "Simulated reply"}
      </span>
    );
  const map = {
    sent: ["bg-lime text-ink", `Sent · ${m.transport}${m.deliveredTo && m.deliveredTo.toLowerCase() !== m.to.toLowerCase() ? " · test inbox" : ""}`],
    simulated: ["bg-[#ecebe5] text-muted", "Simulated · not sent"],
    failed: ["bg-red-100 text-red-700", "Failed"],
    queued: ["bg-[#ecebe5] text-muted", "Queued"],
    received: ["bg-lime text-ink", "Received"],
  } as const;
  const [cls, label] = map[m.delivery];
  return <span className={clsx("rounded-full px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider", cls)} title={m.error}>{label}</span>;
}

const EVENT_ICON: Partial<Record<CampaignEvent["type"], React.ComponentType<{ className?: string }>>> = {
  campaign_created: FileSpreadsheet,
  invitation_generated: Sparkles,
  email_sent: Send,
  email_simulated: Mail,
  email_failed: MailX,
  reply_received: ArrowDownLeft,
  reply_classified: Bot,
  fee_extracted: MessageSquareText,
  counteroffer_sent: ArrowUpRight,
  clarification_requested: CircleDashed,
  acceptance_received: Handshake,
  deal_confirmed: CheckCircle2,
  deal_declined: XCircle,
  escalation_created: ShieldAlert,
  reminder_sent: Bell,
  marked_no_response: Clock,
  opted_out: UserX,
  reply_ignored: AlertTriangle,
  manager_decision: ShieldAlert,
  summary_sent: CheckCircle2,
};

const EVENT_TONE: Partial<Record<CampaignEvent["type"], string>> = {
  deal_confirmed: "bg-lime text-ink",
  summary_sent: "bg-lime text-ink",
  escalation_created: "bg-violet text-white",
  manager_decision: "bg-violet text-white",
  reply_classified: "bg-ink text-lime",
  deal_declined: "bg-ink text-white",
  email_failed: "bg-red-100 text-red-700",
};

export function Timeline({ events, limit, dark }: { events: CampaignEvent[]; limit?: number; dark?: boolean }) {
  const list = [...events].reverse().slice(0, limit ?? events.length);
  if (!list.length) return <p className="text-sm text-muted">No activity yet.</p>;
  return (
    <ol className="relative space-y-3">
      {list.map((e) => {
        const Icon = EVENT_ICON[e.type] ?? CircleDashed;
        return (
          <li key={e.id} className="animate-rise flex gap-3">
            <span className={clsx("mt-0.5 grid h-7 w-7 shrink-0 place-items-center rounded-full", EVENT_TONE[e.type] ?? (dark ? "bg-white/10 text-white" : "bg-[#ecebe5] text-ink"))}>
              <Icon className="h-3.5 w-3.5" />
            </span>
            <div className="min-w-0 flex-1">
              <p className={clsx("text-sm leading-snug", dark ? "text-white/90" : "text-ink")}>
                {e.inviteId && <span className={clsx("mr-1.5 font-mono text-[11px] font-semibold", dark ? "text-lime" : "text-violet")}>{e.inviteId}</span>}
                {e.message}
              </p>
              <p className={clsx("text-[11px]", dark ? "text-white/40" : "text-muted")}>
                {timeAgo(e.at)} · {e.type.replace(/_/g, " ")}
              </p>
            </div>
          </li>
        );
      })}
    </ol>
  );
}

export function MessageCard({ m }: { m: EmailMessage }) {
  const inbound = m.direction === "inbound";
  const [preview, setPreview] = useState(false);
  return (
    <div className={clsx("animate-rise rounded-2xl border p-4", inbound ? "ml-0 mr-6 border-violet/25 bg-violet-soft/60" : m.kind === "escalation" || m.kind === "summary" ? "ml-6 border-ink bg-ink text-white" : "ml-6 border-line bg-white")}>
      <div className="mb-2 flex flex-wrap items-center gap-2">
        <DeliveryBadge m={m} />
        <span className={clsx("text-[11px] uppercase tracking-wider", m.kind === "escalation" || m.kind === "summary" ? "text-white/50" : "text-muted")}>{m.kind.replace(/_/g, " ")}</span>
        <span className={clsx("ml-auto text-[11px]", m.kind === "escalation" || m.kind === "summary" ? "text-white/50" : "text-muted")}>{timeAgo(m.at)}</span>
      </div>
      <p className="font-mono text-[12px] font-semibold">{m.subject}</p>
      <p className={clsx("mb-2 text-[11px]", m.kind === "escalation" || m.kind === "summary" ? "text-white/50" : "text-muted")}>
        {inbound ? `from ${m.from}` : `to ${m.to}`}
      </p>
      <pre className="whitespace-pre-wrap font-sans text-[13px] leading-relaxed">{m.body}</pre>
      {m.classification && <ClassificationChip c={m.classification} />}
      {!inbound && (
        <button onClick={() => setPreview((p) => !p)} className="mt-2 text-[11px] font-semibold underline opacity-70 hover:opacity-100">
          {preview ? "Hide email design" : "Preview email design"}
        </button>
      )}
      {preview && (
        <iframe
          title={`Email preview: ${m.subject}`}
          sandbox=""
          srcDoc={renderEmailHtml(m.kind, m.subject, m.body)}
          className="mt-2 h-[560px] w-full rounded-xl border border-line bg-white"
        />
      )}
      {m.delivery === "sent" && (
        <p className="mt-2 text-[11px] opacity-60">
          Accepted by {m.transport}
          {m.providerId ? ` · id ${m.providerId}` : ""}
          {m.deliveredTo && m.deliveredTo.toLowerCase() !== m.to.toLowerCase() ? ` · redirected to test inbox ${m.deliveredTo}` : ""}
        </p>
      )}
      {m.error && (
        <p className="mt-2 rounded-xl bg-red-100 px-3 py-2 text-xs font-medium text-red-700">
          Not delivered{m.attempts ? ` (attempt ${m.attempts})` : ""}: {m.error}
        </p>
      )}
    </div>
  );
}

export function ClassificationChip({ c }: { c: NonNullable<EmailMessage["classification"]> }) {
  return (
    <div className="mt-3 rounded-xl bg-ink p-3 text-[12px] text-white">
      <div className="mb-1 flex items-center gap-2">
        <Bot className="h-3.5 w-3.5 text-lime" />
        <span className="font-semibold text-lime">{c.intent}</span>
        <span className="text-white/50">· {c.source === "llm" ? `AI (${c.model})` : "rule-based reader"} · {Math.round(c.confidence * 100)}%</span>
      </div>
      <p className="text-white/80">{c.summary}</p>
      <p className="mt-1 font-mono text-[11px] text-white/50">
        fee: {c.fee === null ? "none" : c.fee} · special: {c.specialRequests.length ? c.specialRequests.join(", ") : "none"}
      </p>
    </div>
  );
}

export function fillPreset(text: string, inv: Invitation) {
  const within = Math.round((inv.creator.standard_fee + inv.creator.max_fee) / 2 / 500) * 500;
  const above = Math.round((inv.creator.max_fee * 1.3) / 1000) * 1000;
  return text.replace("{within}", within.toLocaleString("en-IN")).replace("{above}", `${above / 1000}k`);
}

export function ReplyComposer({
  inv,
  onSend,
  onSilence,
  busy,
  compact,
}: {
  inv: Invitation;
  onSend: (text: string) => void;
  onSilence: () => void;
  busy: boolean;
  compact?: boolean;
}) {
  const [text, setText] = useState("");
  const blocked = inv.status !== "AWAITING_REPLY";
  return (
    <div className={clsx("rounded-2xl border border-dashed border-violet/40 bg-white p-3", compact && "p-2")}>
      <div className="mb-2 flex items-center gap-2 text-[11px] font-semibold uppercase tracking-wider text-violet">
        <MessageSquareText className="h-3.5 w-3.5" /> Simulate {inv.creator.name.split(" ")[0]}&rsquo;s reply
        {blocked && <span className="font-normal normal-case tracking-normal text-muted">· invitation is {inv.status}; replies are logged but not negotiated</span>}
      </div>
      <div className="mb-2 flex flex-wrap gap-1.5">
        {REPLY_PRESETS.map((p) => (
          <button
            key={p.label}
            type="button"
            onClick={() => setText(fillPreset(p.text, inv))}
            className="rounded-full border border-line bg-paper px-2.5 py-1 text-[11px] font-medium transition hover:border-ink hover:bg-white"
          >
            {p.label}
          </button>
        ))}
      </div>
      <form
        className="flex flex-col gap-2 sm:flex-row"
        onSubmit={(e) => {
          e.preventDefault();
          if (!text.trim()) return;
          onSend(text);
          setText("");
        }}
      >
        <input
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder="Type any reply in the creator's own words…"
          className="min-w-0 flex-1 rounded-xl border border-line bg-paper px-3 py-2 text-sm outline-none focus:border-violet"
        />
        <div className="flex gap-2">
          <button disabled={busy || !text.trim()} className="rounded-xl bg-ink px-4 py-2 text-sm font-semibold text-lime transition hover:bg-ink-3 disabled:opacity-40">
            Send reply
          </button>
          <button
            type="button"
            disabled={busy || blocked}
            onClick={onSilence}
            title="Simulate the reminder / no-response timer running out"
            className="inline-flex items-center gap-1 rounded-xl border border-line px-3 py-2 text-sm font-medium transition hover:border-ink disabled:opacity-40"
          >
            <Clock className="h-4 w-4" /> No reply
          </button>
        </div>
      </form>
    </div>
  );
}

export function Card({ children, className }: { children: React.ReactNode; className?: string }) {
  return <section className={clsx("rounded-3xl border border-line bg-card p-5", className)}>{children}</section>;
}

export function SectionTitle({ title, sub, right }: { title: string; sub?: string; right?: React.ReactNode }) {
  return (
    <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
      <div>
        <h2 className="font-display text-xl font-bold">{title}</h2>
        {sub && <p className="text-sm text-muted">{sub}</p>}
      </div>
      {right}
    </div>
  );
}
