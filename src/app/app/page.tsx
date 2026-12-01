"use client";

import clsx from "clsx";
import { AlertOctagon, ChevronDown, Clock, Info, Plus } from "lucide-react";
import Link from "next/link";
import { Fragment, useEffect, useRef, useState } from "react";
import { GuidedDemo, isSampleCampaign } from "@/components/GuidedDemo";
import { useCampaigns } from "@/components/store";
import { UploadPanel } from "@/components/UploadPanel";
import { Avatar, Card, inr, ReplyComposer, SectionTitle, StatusPill, Timeline } from "@/components/ui";
import { FINAL_STATUSES } from "@/lib/types";

export default function OverviewPage() {
  const { ready, active, loadSample, reply, advance, busy, health, retry } = useCampaigns();
  const [showUpload, setShowUpload] = useState(false);
  const [open, setOpen] = useState<string | null>(null);
  const autoLoaded = useRef(false);

  useEffect(() => {
    if (!ready || autoLoaded.current) return;
    autoLoaded.current = true;
    if (new URLSearchParams(window.location.search).get("demo") === "1") {
      window.history.replaceState(null, "", "/app");
      loadSample();
    }
  }, [ready, loadSample]);

  if (!ready) return null;
  if (!active || showUpload) {
    return (
      <div className="space-y-6">
        <Hero />
        <UploadPanel onDone={() => setShowUpload(false)} />
        {active && (
          <button onClick={() => setShowUpload(false)} className="text-sm text-muted underline">
            Back to {active.name}
          </button>
        )}
      </div>
    );
  }

  const invs = active.invitations;
  const count = (s: string) => invs.filter((i) => i.status === s).length;
  const resolved = invs.filter((i) => (FINAL_STATUSES as string[]).includes(i.status)).length;
  const agreed = invs.reduce((a, i) => a + (i.status === "CONFIRMED" ? i.agreedFee ?? 0 : 0), 0);
  const pct = Math.round((resolved / invs.length) * 100);
  // eslint-disable-next-line react-hooks/purity -- elapsed time is display-only
  const elapsedMin = Math.max(0, Math.round(((active.completedAt ? Date.parse(active.completedAt) : Date.now()) - Date.parse(active.createdAt)) / 60000));
  const sample = active.mode === "demo" && isSampleCampaign(invs.map((i) => i.invite_id));

  const kpis = [
    { label: "Invitations", value: invs.length, tone: "bg-white" },
    { label: "Confirmed", value: count("CONFIRMED"), tone: "bg-lime" },
    { label: "Declined", value: count("DECLINED"), tone: "bg-white" },
    { label: "No response", value: count("NO_RESPONSE"), tone: "bg-white" },
    { label: "Escalated", value: count("ESCALATED"), tone: "bg-violet text-white" },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-sm text-muted">Campaign</p>
          <h1 className="font-display text-4xl font-extrabold sm:text-5xl">{active.name}</h1>
        </div>
        <button onClick={() => setShowUpload(true)} className="inline-flex items-center gap-1.5 rounded-full bg-ink px-4 py-2 text-sm font-semibold text-lime">
          <Plus className="h-4 w-4" /> New campaign
        </button>
      </div>

      <p className="flex flex-wrap items-center gap-2 rounded-2xl border border-violet/20 bg-violet-soft/60 px-4 py-2.5 text-sm text-ink">
        <Info className="h-4 w-4 shrink-0 text-violet" />
        <span>
          {active.mode === "demo" || !health?.email.real ? (
            <>
              <b>Simulated email:</b> nothing in this campaign leaves the app. Creator replies are typed here or played by the guided demo.
            </>
          ) : (
            <>
              <b>Real email:</b> sent via {health.email.provider === "gmail" ? "your connected Gmail" : `${health.email.provider} from ${health.email.sender}`}
              {health.email.redirect ? ", redirected to the test inbox (creators receive nothing)" : " directly to creators"}. An email counts as sent only after the provider accepts it.
            </>
          )}{" "}
          {health ? (
            health.ai.enabled ? (
              <>Replies are read by <b>Claude ({health.ai.model})</b>; fees and outcomes are decided by fixed rules.</>
            ) : (
              <>Replies are read by the <b>built-in rule-based reader</b> (no Anthropic API key set); fees and outcomes are decided by fixed rules.</>
            )
          ) : null}
        </span>
      </p>

      {(() => {
        const failed = active.messages.filter((m) => m.direction === "outbound" && m.delivery === "failed");
        if (!failed.length) return null;
        return (
          <div className="animate-rise rounded-2xl border border-red-200 bg-red-50 p-4 text-sm text-red-800">
            <div className="flex flex-wrap items-center gap-3">
              <AlertOctagon className="h-5 w-5 shrink-0" />
              <b>
                {failed.length} email{failed.length === 1 ? "" : "s"} failed to send.
              </b>
              <span>These were not delivered and are not counted as sent.</span>
              <button
                onClick={() => retry()}
                disabled={Boolean(busy)}
                className="ml-auto rounded-full bg-red-600 px-4 py-1.5 text-xs font-semibold text-white disabled:opacity-50"
              >
                Retry failed emails
              </button>
            </div>
            <ul className="mt-2 space-y-1 text-xs">
              {failed.slice(0, 5).map((m) => (
                <li key={m.id}>
                  <span className="font-mono">{m.subject}</span> → {m.to}: {m.error}
                </li>
              ))}
              {failed.length > 5 && <li>…and {failed.length - 5} more (see Inbox).</li>}
            </ul>
          </div>
        );
      })()}

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
        {kpis.map((k) => (
          <div key={k.label} className={clsx("rounded-3xl border border-line p-4", k.tone)}>
            <p className="text-xs font-medium opacity-70">{k.label}</p>
            <p className="font-display text-4xl font-extrabold">{k.value}</p>
          </div>
        ))}
        <div className="col-span-2 rounded-3xl bg-ink p-4 text-white sm:col-span-1">
          <p className="text-xs font-medium text-white/60">Total agreed fees</p>
          <p className="font-display text-3xl font-extrabold text-lime">{inr(agreed)}</p>
        </div>
      </div>

      <Card>
        <div className="flex flex-wrap items-center gap-3">
          <span className={clsx("rounded-full px-3 py-1 text-xs font-bold uppercase tracking-wider", active.status === "COMPLETED" ? "bg-lime" : "bg-violet text-white")}>
            {active.status === "COMPLETED" ? "Completed · summary sent" : "Processing"}
          </span>
          <span className="text-sm text-muted">
            {resolved} of {invs.length} resolved · {elapsedMin} min since upload{active.status === "COMPLETED" ? "" : " · target: under 120 min"}
          </span>
          {active.status !== "COMPLETED" && (
            <button
              onClick={() => advance()}
              disabled={Boolean(busy)}
              className="ml-auto inline-flex items-center gap-1.5 rounded-full border border-line px-3 py-1.5 text-sm hover:border-ink disabled:opacity-40"
              title={`Reminder after ${active.config.reminderAfterMinutes} min of silence; NO_RESPONSE ${active.config.noResponseAfterMinutes} min after the reminder`}
            >
              <Clock className="h-4 w-4" /> Check timers now
            </button>
          )}
        </div>
        <div className="mt-3 h-3 overflow-hidden rounded-full bg-paper">
          <div className="h-full rounded-full bg-gradient-to-r from-lime to-violet transition-all duration-700" style={{ width: `${pct}%` }} />
        </div>
        {active.warnings.length > 0 && <p className="mt-2 text-xs text-amber-700">⚠ {active.warnings.join(" · ")}</p>}
      </Card>

      {sample && <GuidedDemo />}

      <div className="grid gap-6 lg:grid-cols-[1.6fr_1fr]">
        <Card className="p-0">
          <div className="p-5 pb-2">
            <SectionTitle title="Invitations" sub={active.mode === "demo" ? "Click a row to simulate the creator's reply." : "Click a row to record a reply manually (real replies arrive via /api/inbound)."} />
          </div>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[640px] text-sm">
              <thead>
                <tr className="border-y border-line bg-paper text-left text-[11px] uppercase tracking-wider text-muted">
                  <th className="px-5 py-2">Invite</th>
                  <th className="px-3 py-2">Creator</th>
                  <th className="px-3 py-2">Offer / range</th>
                  <th className="px-3 py-2">Agreed</th>
                  <th className="px-3 py-2">Status</th>
                  <th className="px-3 py-2" />
                </tr>
              </thead>
              <tbody>
                {invs.map((i) => (
                  <Fragment key={i.invite_id}>
                    <tr onClick={() => setOpen(open === i.invite_id ? null : i.invite_id)} className="cursor-pointer border-b border-line transition hover:bg-paper/70">
                      <td className="px-5 py-3 font-mono text-xs font-semibold">{i.invite_id}</td>
                      <td className="px-3 py-3">
                        <div className="flex items-center gap-2.5">
                          <Avatar name={i.creator.name} size={32} />
                          <div>
                            <p className="font-semibold leading-tight">{i.creator.name}</p>
                            <p className="text-xs text-muted">{i.creator.niche}</p>
                          </div>
                        </div>
                      </td>
                      <td className="px-3 py-3 text-xs">
                        <p className="font-semibold">{inr(i.offeredFee)}</p>
                        <p className="text-muted">
                          {inr(i.creator.standard_fee)}–{inr(i.creator.max_fee)}
                        </p>
                      </td>
                      <td className="px-3 py-3 font-semibold">{i.status === "CONFIRMED" ? inr(i.agreedFee) : "—"}</td>
                      <td className="px-3 py-3">
                        <StatusPill status={i.status} />
                        <div className="mt-1 flex gap-1 text-[10px] text-muted">
                          {i.counterOffered && <span>countered</span>}
                          {i.clarificationAsked && <span>clarified</span>}
                          {i.reminderSent && <span>reminded</span>}
                          {i.optedOut && <span className="font-semibold text-red-600">opted out</span>}
                          {active.messages.some((m) => m.inviteId === i.invite_id && m.delivery === "failed") && (
                            <span className="font-semibold text-red-600">email failed</span>
                          )}
                        </div>
                      </td>
                      <td className="px-3 py-3">
                        <ChevronDown className={clsx("h-4 w-4 transition", open === i.invite_id && "rotate-180")} />
                      </td>
                    </tr>
                    {open === i.invite_id && (
                      <tr className="border-b border-line bg-paper/60">
                        <td colSpan={6} className="px-5 py-3">
                          {i.finalReason && <p className="mb-2 text-xs text-muted">Outcome: {i.finalReason}</p>}
                          {i.optedOut ? (
                            <p className="text-sm text-muted">This creator opted out. The system will never email them again.</p>
                          ) : (
                            <ReplyComposer inv={i} busy={Boolean(busy)} onSend={(t) => reply(i.invite_id, t)} onSilence={() => advance([i.invite_id])} />
                          )}
                          <Link href={`/app/inbox?invite=${i.invite_id}`} className="mt-2 inline-block text-xs font-semibold text-violet">
                            Open full thread →
                          </Link>
                        </td>
                      </tr>
                    )}
                  </Fragment>
                ))}
              </tbody>
            </table>
          </div>
        </Card>

        <Card>
          <SectionTitle title="AI activity" sub="Live timeline of every decision" right={<Link href="/app/insights" className="text-xs font-semibold text-violet">All activity →</Link>} />
          <div className="scroll-thin max-h-[560px] overflow-y-auto pr-1">
            <Timeline events={active.events} limit={40} />
          </div>
        </Card>
      </div>
    </div>
  );
}

function Hero() {
  return (
    <div className="relative overflow-hidden rounded-3xl bg-ink px-6 py-8 text-white sm:px-10">
      <div className="grain absolute inset-0" />
      <div className="relative max-w-3xl">
        <p className="text-sm text-white/50">Glowleaf Creator Desk</p>
        <h1 className="mt-1 font-display text-4xl font-extrabold leading-[1.05] sm:text-5xl">
          Upload the roster. <span className="text-lime">Get every deal accounted for.</span>
        </h1>
        <p className="mt-3 text-white/70">
          Invitations go out at each creator&rsquo;s standard fee, replies are read by AI, fees are negotiated by fixed rules within the approved maximum, and you get one
          summary line per invitation.
        </p>
      </div>
    </div>
  );
}
