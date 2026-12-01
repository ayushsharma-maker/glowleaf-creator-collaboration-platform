"use client";

import clsx from "clsx";
import { Trash2 } from "lucide-react";
import { useState } from "react";
import { useCampaigns } from "@/components/store";
import { UploadPanel } from "@/components/UploadPanel";
import { Card, inr, SectionTitle } from "@/components/ui";

export default function CampaignsPage() {
  const { campaigns, active, setActive, remove } = useCampaigns();
  const [confirm, setConfirm] = useState<string | null>(null);
  return (
    <div className="space-y-6">
      <h1 className="font-display text-4xl font-extrabold">Campaigns</h1>
      <Card>
        <SectionTitle title="Your campaigns" sub="Kept in this browser. Select one to make it active across the app." />
        {campaigns.length === 0 ? (
          <p className="text-sm text-muted">No campaigns yet. Upload a roster below.</p>
        ) : (
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {campaigns.map((c) => {
              const confirmed = c.invitations.filter((i) => i.status === "CONFIRMED");
              const resolved = c.invitations.filter((i) => i.status !== "AWAITING_REPLY").length;
              return (
                <div
                  key={c.id}
                  className={clsx("rounded-3xl border p-4 transition", active?.id === c.id ? "border-ink bg-ink text-white" : "border-line bg-paper hover:border-ink")}
                >
                  <div className="flex items-start justify-between gap-2">
                    <button onClick={() => setActive(c.id)} className="text-left">
                      <p className="font-display text-lg font-bold leading-tight">{c.name}</p>
                      <p className={clsx("text-xs", active?.id === c.id ? "text-white/60" : "text-muted")}>
                        {new Date(c.createdAt).toLocaleString()} · {c.mode === "demo" ? "Demo" : "Live"}
                      </p>
                    </button>
                    {confirm === c.id ? (
                      <span className="flex gap-1 text-xs">
                        <button onClick={() => remove(c.id)} className="rounded-full bg-red-600 px-2 py-0.5 text-white">Remove</button>
                        <button onClick={() => setConfirm(null)} className="rounded-full border px-2 py-0.5">Keep</button>
                      </span>
                    ) : (
                      <button onClick={() => setConfirm(c.id)} aria-label="Remove from this browser" className="opacity-60 hover:opacity-100">
                        <Trash2 className="h-4 w-4" />
                      </button>
                    )}
                  </div>
                  <div className="mt-3 flex gap-4 text-sm">
                    <span>
                      <b>{resolved}</b>/{c.invitations.length} resolved
                    </span>
                    <span>
                      <b>{confirmed.length}</b> confirmed · {inr(confirmed.reduce((a, i) => a + (i.agreedFee ?? 0), 0))}
                    </span>
                  </div>
                  <span className={clsx("mt-3 inline-block rounded-full px-2 py-0.5 text-[11px] font-bold", c.status === "COMPLETED" ? "bg-lime text-ink" : "bg-violet text-white")}>
                    {c.status}
                  </span>
                </div>
              );
            })}
          </div>
        )}
      </Card>
      <UploadPanel />
    </div>
  );
}
