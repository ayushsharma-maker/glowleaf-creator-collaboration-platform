"use client";

import { CheckCircle2, ShieldAlert, XCircle } from "lucide-react";
import { useState } from "react";
import { NeedCampaign } from "@/components/AppShell";
import { useCampaigns } from "@/components/store";
import { Avatar, inr } from "@/components/ui";
import { REQUEST_LABEL } from "@/lib/templates";
import type { Invitation } from "@/lib/types";

export default function ApprovalsPage() {
  const { active } = useCampaigns();
  if (!active) return <NeedCampaign />;
  const esc = active.invitations.filter((i) => i.status === "ESCALATED" && i.escalation);
  const pending = esc.filter((i) => !i.escalation!.decision);
  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-4xl font-extrabold">Human approval centre</h1>
        <p className="max-w-2xl text-sm text-muted">
          Exclusivity and content-usage rights are never decided by the AI. Each request outside the brief is escalated here and emailed to the manager as{" "}
          <span className="font-mono">ESCALATION [INV-xxx]</span>.
        </p>
      </div>
      <div className="flex gap-3 text-sm">
        <span className="rounded-full bg-violet px-3 py-1 font-semibold text-white">{pending.length} awaiting decision</span>
        <span className="rounded-full border border-line bg-white px-3 py-1">{esc.length - pending.length} decided</span>
      </div>
      {esc.length === 0 && (
        <div className="rounded-3xl border border-dashed border-line bg-white p-12 text-center text-sm text-muted">
          No escalations in this campaign. Try a reply like “Yes, but I want exclusivity for 3 months.”
        </div>
      )}
      <div className="grid gap-4 lg:grid-cols-2">
        {esc.map((i) => (
          <EscalationCard key={i.invite_id} inv={i} />
        ))}
      </div>
    </div>
  );
}

function EscalationCard({ inv }: { inv: Invitation }) {
  const { decide, busy, active } = useCampaigns();
  const [note, setNote] = useState("");
  const [notify, setNotify] = useState(true);
  const e = inv.escalation!;
  const email = active?.messages.find((m) => m.kind === "escalation" && m.inviteId === inv.invite_id);
  return (
    <div className="animate-rise overflow-hidden rounded-3xl border border-line bg-white">
      <div className="flex items-center gap-3 bg-ink p-4 text-white">
        <Avatar name={inv.creator.name} size={44} />
        <div className="min-w-0 flex-1">
          <p className="font-semibold">{inv.creator.name}</p>
          <p className="text-xs text-white/60">
            {inv.invite_id} · {inv.campaign}
          </p>
        </div>
        <span className="flex flex-wrap gap-1">
          {e.reasons.map((r) => (
            <span key={r} className="rounded-full bg-violet px-2 py-0.5 text-[11px] font-semibold">
              {REQUEST_LABEL[r]}
            </span>
          ))}
        </span>
      </div>
      <div className="space-y-4 p-5">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-wider text-muted">Creator&rsquo;s original request</p>
          <blockquote className="mt-1 rounded-2xl border-l-4 border-violet bg-violet-soft/60 p-3 text-sm">{e.creatorRequest}</blockquote>
        </div>
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-wider text-muted">Why the AI escalated</p>
          <p className="mt-1 flex gap-2 text-sm">
            <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-violet" /> {e.explanation}
          </p>
          <p className="mt-2 text-xs text-muted">{e.feeContext}</p>
          <p className="mt-1 text-xs text-muted">
            Deliverables: {inv.deliverables} · Deadline {inv.post_deadline} · Range {inr(inv.creator.standard_fee)}–{inr(inv.creator.max_fee)}
          </p>
          {email && (
            <p className="mt-1 text-xs text-muted">
              Email <span className="font-mono">{email.subject}</span> to {email.to}: {email.delivery === "sent" ? `sent via ${email.transport}` : email.delivery}
            </p>
          )}
        </div>
        {e.decision ? (
          <div className={`rounded-2xl p-3 text-sm ${e.decision.outcome === "approved" ? "bg-lime/50" : "bg-paper"}`}>
            <p className="font-semibold">
              Manager {e.decision.outcome} on {new Date(e.decision.decidedAt).toLocaleString()}
            </p>
            {e.decision.note && <p className="mt-1">“{e.decision.note}”</p>}
            <p className="mt-1 text-xs text-muted">{e.decision.creatorNotified ? "Creator was notified." : "Creator was not notified."} Final status stays ESCALATED in the summary.</p>
          </div>
        ) : (
          <div className="space-y-2 rounded-2xl bg-paper p-3">
            <textarea
              value={note}
              onChange={(ev) => setNote(ev.target.value)}
              rows={2}
              placeholder="Optional note to the creator (e.g. terms you can offer)"
              className="w-full rounded-xl border border-line bg-white p-2 text-sm outline-none focus:border-violet"
            />
            <label className="flex items-center gap-2 text-xs text-muted">
              <input type="checkbox" checked={notify} onChange={(ev) => setNotify(ev.target.checked)} disabled={inv.optedOut} /> Email the creator my decision
            </label>
            <div className="flex gap-2">
              <button
                disabled={Boolean(busy)}
                onClick={() => decide(inv.invite_id, "approved", note, notify)}
                className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-lime px-3 py-2 text-sm font-semibold disabled:opacity-40"
              >
                <CheckCircle2 className="h-4 w-4" /> Approve request
              </button>
              <button
                disabled={Boolean(busy)}
                onClick={() => decide(inv.invite_id, "rejected", note, notify)}
                className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-ink px-3 py-2 text-sm font-semibold text-white disabled:opacity-40"
              >
                <XCircle className="h-4 w-4" /> Decline request
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
