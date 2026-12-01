"use client";

import clsx from "clsx";
import { Copy, Download } from "lucide-react";
import { useMemo, useState } from "react";
import { NeedCampaign } from "@/components/AppShell";
import { useCampaigns } from "@/components/store";
import { Card, DeliveryBadge, inr, SectionTitle, Timeline } from "@/components/ui";
import { summaryCsv, summaryLines, SUMMARY_SUBJECT } from "@/lib/templates";
import type { EventType } from "@/lib/types";

function download(name: string, text: string, type: string) {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  URL.revokeObjectURL(url);
}

const FILTERS: { label: string; types: EventType[] | null }[] = [
  { label: "All", types: null },
  { label: "AI reading", types: ["reply_received", "reply_classified", "fee_extracted"] },
  { label: "Negotiation", types: ["counteroffer_sent", "clarification_requested", "acceptance_received", "deal_confirmed", "deal_declined"] },
  { label: "Email", types: ["email_sent", "email_simulated", "email_failed", "reminder_sent"] },
  { label: "Escalations", types: ["escalation_created", "manager_decision"] },
];

export default function InsightsPage() {
  const { active } = useCampaigns();
  const [filter, setFilter] = useState(0);
  const [copied, setCopied] = useState<"" | "ok" | "fail">("");
  const events = useMemo(() => {
    if (!active) return [];
    const f = FILTERS[filter].types;
    return f ? active.events.filter((e) => f.includes(e.type)) : active.events;
  }, [active, filter]);
  if (!active) return <NeedCampaign />;

  const lines = summaryLines(active.invitations);
  const summaryEmails = active.messages.filter((m) => m.kind === "summary");
  const confirmed = active.invitations.filter((i) => i.status === "CONFIRMED");
  const agreed = confirmed.reduce((a, i) => a + (i.agreedFee ?? 0), 0);
  const atMax = confirmed.reduce((a, i) => a + i.creator.max_fee, 0);
  const atStd = confirmed.reduce((a, i) => a + i.creator.standard_fee, 0);
  const over = confirmed.filter((i) => (i.agreedFee ?? 0) > i.creator.max_fee).length;
  const ai = active.messages.filter((m) => m.classification);
  const llm = ai.filter((m) => m.classification!.source === "llm").length;

  return (
    <div className="space-y-6">
      <h1 className="font-display text-4xl font-extrabold">Insights</h1>

      <div className="grid gap-4 md:grid-cols-4">
        <Stat label="Agreed creator fees" value={inr(agreed)} dark />
        <Stat label="Saved vs paying every confirmed creator their max" value={inr(atMax - agreed)} />
        <Stat label="Paid above standard fee" value={inr(agreed - atStd)} />
        <Stat label="Deals above approved max" value={String(over)} lime />
      </div>

      <Card>
        <SectionTitle
          title="Final campaign summary"
          sub={active.status === "COMPLETED" ? "Every invitation is resolved. This is exactly what the manager received." : "Preview: lines still AWAITING_REPLY are not final. The email is sent automatically when all are resolved."}
          right={
            <div className="flex flex-wrap gap-2">
              <button
                onClick={async () => {
                  try {
                    await navigator.clipboard.writeText(lines.join("\n"));
                    setCopied("ok");
                  } catch {
                    setCopied("fail");
                  }
                  setTimeout(() => setCopied(""), 2000);
                }}
                className="inline-flex items-center gap-1.5 rounded-full border border-line px-3 py-1.5 text-sm hover:border-ink"
              >
                <Copy className="h-4 w-4" /> {copied === "ok" ? "Copied" : copied === "fail" ? "Copy blocked: use TXT" : "Copy"}
              </button>
              <button onClick={() => download(`creator-outreach-summary.txt`, lines.join("\n") + "\n", "text/plain")} className="inline-flex items-center gap-1.5 rounded-full bg-ink px-3 py-1.5 text-sm font-semibold text-lime">
                <Download className="h-4 w-4" /> TXT
              </button>
              <button onClick={() => download(`creator-outreach-summary.csv`, summaryCsv(active.invitations), "text/csv")} className="inline-flex items-center gap-1.5 rounded-full bg-ink px-3 py-1.5 text-sm font-semibold text-lime">
                <Download className="h-4 w-4" /> CSV
              </button>
            </div>
          }
        />
        <div className="overflow-hidden rounded-2xl bg-ink text-white">
          <div className="flex flex-wrap items-center gap-2 border-b border-white/10 px-4 py-2 text-xs text-white/60">
            <span>Subject:</span>
            <span className="font-mono text-white">{SUMMARY_SUBJECT}</span>
            <span className="ml-auto">to {Array.from(new Set(active.invitations.map((i) => i.manager_email))).join(", ")}</span>
          </div>
          <pre className="overflow-x-auto p-4 font-mono text-sm leading-7">
            {lines.map((l) => (
              <div key={l} className={clsx(l.includes("CONFIRMED") && "text-lime", l.includes("ESCALATED") && "text-[#b9a9ff]", l.includes("AWAITING") && "text-white/40")}>
                {l}
              </div>
            ))}
          </pre>
        </div>
        <div className="mt-3 flex flex-wrap gap-3 text-sm">
          {summaryEmails.length === 0 ? (
            <span className="text-muted">Summary email not sent yet ({active.invitations.filter((i) => i.status === "AWAITING_REPLY").length} invitation(s) still in progress).</span>
          ) : (
            summaryEmails.map((m) => (
              <span key={m.id} className="flex items-center gap-2">
                <DeliveryBadge m={m} /> to {m.to} at {new Date(m.at).toLocaleTimeString()}
              </span>
            ))
          )}
        </div>
      </Card>

      <div className="grid gap-6 lg:grid-cols-[1fr_1.3fr]">
        <Card>
          <SectionTitle title="Fees by creator" sub="Agreed fee within the approved band (standard → max)" />
          <div className="space-y-3">
            {active.invitations.map((i) => {
              const span = Math.max(1, i.creator.max_fee - i.creator.standard_fee);
              const pos = i.agreedFee !== null ? Math.min(100, Math.max(0, ((i.agreedFee - i.creator.standard_fee) / span) * 100)) : null;
              return (
                <div key={i.invite_id}>
                  <div className="flex justify-between text-xs">
                    <span>
                      <span className="font-mono text-violet">{i.invite_id}</span> {i.creator.name}
                    </span>
                    <span className="font-semibold">{i.status === "CONFIRMED" ? inr(i.agreedFee) : i.status}</span>
                  </div>
                  <div className="relative mt-1 h-2 rounded-full bg-paper">
                    {pos !== null && <span className="absolute top-1/2 h-3.5 w-3.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-ink bg-lime" style={{ left: `${pos}%` }} />}
                  </div>
                  <div className="flex justify-between text-[10px] text-muted">
                    <span>{inr(i.creator.standard_fee)}</span>
                    <span>{inr(i.creator.max_fee)}</span>
                  </div>
                </div>
              );
            })}
          </div>
          <p className="mt-4 text-xs text-muted">
            Replies read: {ai.length} ({llm} by Claude, {ai.length - llm} by the rule-based reader).
          </p>
        </Card>
        <Card>
          <SectionTitle title="AI activity centre" sub={`${active.events.length} events`} />
          <div className="mb-3 flex flex-wrap gap-1.5">
            {FILTERS.map((f, idx) => (
              <button key={f.label} onClick={() => setFilter(idx)} className={clsx("rounded-full px-3 py-1 text-xs font-semibold", filter === idx ? "bg-ink text-lime" : "bg-paper text-muted hover:text-ink")}>
                {f.label}
              </button>
            ))}
          </div>
          <div className="scroll-thin max-h-[620px] overflow-y-auto pr-1">
            <Timeline events={events} />
          </div>
        </Card>
      </div>
    </div>
  );
}

function Stat({ label, value, dark, lime }: { label: string; value: string; dark?: boolean; lime?: boolean }) {
  return (
    <div className={clsx("rounded-3xl border p-4", dark ? "border-ink bg-ink text-white" : lime ? "border-lime-2 bg-lime" : "border-line bg-white")}>
      <p className={clsx("text-xs", dark ? "text-white/60" : "text-muted", lime && "text-ink/70")}>{label}</p>
      <p className={clsx("font-display text-3xl font-extrabold", dark && "text-lime")}>{value}</p>
    </div>
  );
}
