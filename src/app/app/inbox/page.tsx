"use client";

import clsx from "clsx";
import { Inbox, ShieldAlert } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { NeedCampaign } from "@/components/AppShell";
import { useCampaigns } from "@/components/store";
import { Avatar, MessageCard, ReplyComposer, StatusPill } from "@/components/ui";

const MANAGER = "__manager__";

export default function InboxPage() {
  const { active, reply, advance, busy } = useCampaigns();
  const [sel, setSel] = useState<string | null>(null);
  const bottom = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const q = new URLSearchParams(window.location.search).get("invite");
    if (q) setSel(q);
  }, []);

  const threads = useMemo(() => {
    if (!active) return [];
    return active.invitations.map((i) => {
      const msgs = active.messages.filter((m) => m.inviteId === i.invite_id && m.kind !== "escalation");
      return { inv: i, msgs, last: msgs[msgs.length - 1] };
    });
  }, [active]);

  const current = sel ?? threads[0]?.inv.invite_id ?? null;
  useEffect(() => {
    bottom.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [current, active?.messages.length]);

  if (!active) return <NeedCampaign />;
  const managerMsgs = active.messages.filter((m) => m.kind === "escalation" || m.kind === "summary");
  const t = threads.find((x) => x.inv.invite_id === current);
  const isManager = current === MANAGER;
  const sent = active.messages.filter((m) => m.direction === "outbound");
  const simulated = sent.filter((m) => m.delivery === "simulated").length;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-4xl font-extrabold">Inbox</h1>
          <p className="text-sm text-muted">
            {sent.length} outbound emails · {sent.filter((m) => m.delivery === "sent").length} really sent · {simulated} simulated (never left this app)
          </p>
        </div>
      </div>
      <div className="grid gap-4 lg:grid-cols-[320px_1fr]">
        <aside className="scroll-thin max-h-[75vh] overflow-y-auto rounded-3xl border border-line bg-white p-2">
          <button
            onClick={() => setSel(MANAGER)}
            className={clsx("mb-1 flex w-full items-center gap-3 rounded-2xl p-3 text-left transition", isManager ? "bg-ink text-white" : "hover:bg-paper")}
          >
            <span className="grid h-10 w-10 place-items-center rounded-2xl bg-violet text-white">
              <ShieldAlert className="h-5 w-5" />
            </span>
            <div className="min-w-0 flex-1">
              <p className="font-semibold">Brand manager</p>
              <p className={clsx("truncate text-xs", isManager ? "text-white/60" : "text-muted")}>Escalations & summary · {managerMsgs.length}</p>
            </div>
          </button>
          {threads.map(({ inv, msgs, last }) => (
            <button
              key={inv.invite_id}
              onClick={() => setSel(inv.invite_id)}
              className={clsx("flex w-full items-center gap-3 rounded-2xl p-3 text-left transition", current === inv.invite_id ? "bg-ink text-white" : "hover:bg-paper")}
            >
              <Avatar name={inv.creator.name} size={40} />
              <div className="min-w-0 flex-1">
                <div className="flex items-center justify-between gap-2">
                  <p className="truncate font-semibold">{inv.creator.name}</p>
                  <span className={clsx("font-mono text-[10px]", current === inv.invite_id ? "text-lime" : "text-violet")}>{inv.invite_id}</span>
                </div>
                <p className={clsx("truncate text-xs", current === inv.invite_id ? "text-white/60" : "text-muted")}>{last ? last.subject : "—"}</p>
                <div className="mt-1 flex items-center gap-2">
                  <StatusPill status={inv.status} className="scale-90 origin-left" />
                  <span className={clsx("text-[10px]", current === inv.invite_id ? "text-white/40" : "text-muted")}>{msgs.length} msgs</span>
                </div>
              </div>
            </button>
          ))}
        </aside>

        <section className="flex max-h-[75vh] min-h-[50vh] flex-col rounded-3xl border border-line bg-paper">
          {isManager ? (
            <div className="scroll-thin flex-1 space-y-3 overflow-y-auto p-4">
              {managerMsgs.length === 0 ? (
                <Empty text="No escalations or summary yet." />
              ) : (
                managerMsgs.map((m) => <MessageCard key={m.id} m={m} />)
              )}
              <div ref={bottom} />
            </div>
          ) : t ? (
            <>
              <div className="flex flex-wrap items-center gap-3 border-b border-line bg-white px-4 py-3 rounded-t-3xl">
                <Avatar name={t.inv.creator.name} size={36} />
                <div>
                  <p className="font-semibold">{t.inv.creator.name}</p>
                  <p className="text-xs text-muted">
                    {t.inv.creator.email} · thread [{t.inv.invite_id}]
                  </p>
                </div>
                <StatusPill status={t.inv.status} className="ml-auto" />
              </div>
              <div className="scroll-thin flex-1 space-y-3 overflow-y-auto p-4">
                {t.msgs.map((m) => (
                  <MessageCard key={m.id} m={m} />
                ))}
                <div ref={bottom} />
              </div>
              <div className="border-t border-line p-3">
                {t.inv.optedOut ? (
                  <p className="text-center text-sm text-muted">Opted out. No further emails will be sent to this creator.</p>
                ) : (
                  <ReplyComposer inv={t.inv} busy={Boolean(busy)} onSend={(x) => reply(t.inv.invite_id, x)} onSilence={() => advance([t.inv.invite_id])} />
                )}
              </div>
            </>
          ) : (
            <Empty text="Select a thread." />
          )}
        </section>
      </div>
    </div>
  );
}

function Empty({ text }: { text: string }) {
  return (
    <div className="grid h-full place-items-center p-10 text-center text-sm text-muted">
      <div>
        <Inbox className="mx-auto mb-2 h-8 w-8 text-line" />
        {text}
      </div>
    </div>
  );
}
