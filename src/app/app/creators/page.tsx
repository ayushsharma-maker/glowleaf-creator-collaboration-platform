"use client";

import clsx from "clsx";
import { ArrowRight, BadgeCheck, Mail, MessageSquareText, Search, Sparkles } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { NeedCampaign } from "@/components/AppShell";
import { useCampaigns } from "@/components/store";
import { Avatar, CreatorTile, inr, MessageCard, StatusPill, TILE_COLORS } from "@/components/ui";

const STATUS_FILTERS = [
  { label: "All", value: "" },
  { label: "In progress", value: "AWAITING_REPLY" },
  { label: "Confirmed", value: "CONFIRMED" },
  { label: "Declined", value: "DECLINED" },
  { label: "No response", value: "NO_RESPONSE" },
  { label: "Escalated", value: "ESCALATED" },
];

const NICHE_TONES = ["bg-[#ffe9ec] text-[#e0475b]", "bg-[#e7f0ff] text-[#4a74d8]", "bg-[#e6f7ea] text-[#3a9a55]", "bg-[#f6e8ff] text-[#a24ad8]"];

export default function CreatorsPage() {
  const { active } = useCampaigns();
  const [open, setOpen] = useState<string | null>(null);
  const [q, setQ] = useState("");
  const [status, setStatus] = useState("");
  if (!active) return <NeedCampaign />;
  const term = q.trim().toLowerCase();
  const visible = active.creators
    .map((c, idx) => ({ c, idx, invs: active.invitations.filter((i) => i.creator_id === c.creator_id) }))
    .filter(({ c, invs }) => !term || [c.name, c.email, c.niche, c.creator_id, ...invs.map((i) => i.invite_id)].some((v) => v.toLowerCase().includes(term)))
    .filter(({ invs }) => !status || invs.some((i) => i.status === status));
  const confirmed = active.invitations.filter((i) => i.status === "CONFIRMED").length;
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-4xl font-bold sm:text-5xl">Creators</h1>
          <p className="text-sm text-muted">
            {active.creators.length} on the roster · {active.invitations.length} invited to {active.name}
          </p>
        </div>
      </div>
      <div className="flex flex-col gap-3 rounded-3xl border border-line bg-white p-3 sm:flex-row sm:items-center">
        <label className="flex flex-1 items-center gap-2 rounded-2xl bg-paper px-3 py-2">
          <Search className="h-4 w-4 text-muted" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search name, email, niche or INV id" className="w-full bg-transparent text-sm outline-none" />
        </label>
        <div className="flex flex-wrap gap-1.5">
          {STATUS_FILTERS.map((f) => (
            <button
              key={f.label}
              onClick={() => setStatus(f.value)}
              className={clsx("rounded-full px-3 py-1 text-xs font-semibold", status === f.value ? "bg-ink text-lime" : "bg-paper text-muted hover:text-ink")}
            >
              {f.label} ({f.value ? active.invitations.filter((i) => i.status === f.value).length : active.creators.length})
            </button>
          ))}
        </div>
      </div>
      {visible.length === 0 && <p className="rounded-3xl border border-dashed border-line bg-white p-8 text-center text-sm text-muted">No creators match these filters.</p>}
      <div className="grid gap-4 sm:grid-cols-2 md:grid-cols-3 xl:grid-cols-4">
        {visible.map(({ c, idx, invs }) => {
          const inv = invs[0];
          const msgs = inv ? active.messages.filter((m) => m.inviteId === inv.invite_id) : [];
          return (
            <div key={c.creator_id} className="animate-rise flex flex-col rounded-[2rem] border border-line bg-white p-3 transition hover:-translate-y-1 hover:shadow-xl">
              <CreatorTile name={c.name} color={TILE_COLORS[idx % TILE_COLORS.length]} className="aspect-[5/4] w-full">
                {inv && (
                  <span className="absolute bottom-3 right-3">
                    <StatusPill status={inv.status} />
                  </span>
                )}
              </CreatorTile>
              <div className="flex flex-1 flex-col px-2 pb-1 pt-3">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="flex items-center gap-1 truncate text-lg font-semibold">
                      {c.name} <BadgeCheck className="h-4 w-4 shrink-0 fill-ink text-white" />
                    </p>
                    <p className="flex items-center gap-1 truncate text-xs text-muted">
                      <Mail className="h-3 w-3" /> {c.email}
                    </p>
                  </div>
                  <div className="text-right">
                    <p className="font-semibold leading-none">{inr(c.max_fee)}</p>
                    <p className="text-[10px] text-muted">approved max</p>
                  </div>
                </div>
                <div className="mt-3 flex items-center justify-between border-t border-line pt-3">
                  <span className={clsx("rounded-full px-2.5 py-0.5 text-xs font-medium", NICHE_TONES[idx % NICHE_TONES.length])}>{c.niche}</span>
                  <span className="font-mono text-[11px] text-muted">{c.creator_id}</span>
                </div>
                <div className="mt-3 flex items-end justify-between">
                  <span className="text-xs text-muted">{inv?.status === "CONFIRMED" ? "Agreed fee" : "Standard fee"}</span>
                  <span className="text-2xl font-bold">{inr(inv?.status === "CONFIRMED" ? inv.agreedFee : c.standard_fee)}</span>
                </div>
                {inv?.finalReason && <p className="mt-2 text-xs text-muted">{inv.finalReason}</p>}
                {inv ? (
                  <div className="mt-auto flex gap-2 pt-3">
                    <button
                      onClick={() => setOpen(open === inv.invite_id ? null : inv.invite_id)}
                      className="grid h-10 w-10 shrink-0 place-items-center rounded-xl border border-line hover:border-ink"
                      title="Negotiation history"
                    >
                      <MessageSquareText className="h-4 w-4" />
                    </button>
                    <Link href={`/app/inbox?invite=${inv.invite_id}`} className="flex flex-1 items-center justify-center rounded-xl bg-lime text-sm font-semibold transition hover:bg-lime-2">
                      Open thread · {msgs.length}
                    </Link>
                  </div>
                ) : (
                  <p className="mt-auto pt-3 text-xs text-muted">Not invited to this campaign.</p>
                )}
                {inv && open === inv.invite_id && (
                  <div className="mt-3 space-y-2">
                    {msgs.map((m) => (
                      <MessageCard key={m.id} m={m} />
                    ))}
                  </div>
                )}
              </div>
            </div>
          );
        })}
        <Link href="/app/insights" className="group relative flex min-h-[320px] flex-col items-center justify-center overflow-hidden rounded-[2rem] bg-violet p-6 text-center text-white">
          <span className="grid h-12 w-12 place-items-center rounded-full bg-white/15 transition group-hover:translate-x-1">
            <ArrowRight className="h-5 w-5" />
          </span>
          <p className="mt-6 font-display text-4xl font-bold">Summary</p>
          <p className="text-white/70">
            {confirmed} of {active.invitations.length} confirmed
          </p>
          <Sparkles className="absolute bottom-8 left-8 h-14 w-14 fill-lime text-lime" />
          <div className="absolute bottom-6 right-6 flex -space-x-3">
            {active.creators.slice(0, 3).map((c) => (
              <Avatar key={c.creator_id} name={c.name} size={44} className="rounded-full ring-4 ring-violet" />
            ))}
          </div>
        </Link>
      </div>
    </div>
  );
}
