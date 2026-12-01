"use client";

import clsx from "clsx";
import { Bot, Loader2, RotateCcw, Send } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import type { Campaign, Classification } from "@/lib/types";
import { StatusPill } from "./ui";

const PERSONAS = [
  { creator_id: "P1", name: "Riya Kapoor", email: "riya.kapoor@example.com", niche: "Skincare", standard_fee: 10000, max_fee: 14000 },
  { creator_id: "P2", name: "Kabir Rao", email: "kabir.rao@example.com", niche: "Lifestyle", standard_fee: 15000, max_fee: 20000 },
];

const SUGGESTIONS = [
  "Sounds good, happy to do it!",
  "Can you do 13,000 instead?",
  "My fee is 18k, I cannot go below that.",
  "Yes, but I want exclusivity for 3 months.",
  "Can you also give us the rights to use the reel in paid ads?",
  "Hmm, let me see.",
  "Please remove me from your mailing list.",
];

export function Playground() {
  const [persona, setPersona] = useState(0);
  const [c, setC] = useState<Campaign | null>(null);
  const [text, setText] = useState("");
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [last, setLast] = useState<{ cls: Classification; detail: string } | null>(null);
  const feed = useRef<HTMLDivElement>(null);

  async function start(p = persona) {
    setLoading(true);
    setErr(null);
    setLast(null);
    try {
      const res = await fetch("/api/campaigns", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          mode: "demo",
          workbook: {
            Creators: [PERSONAS[p]],
            Invitations: [
              { invite_id: "INV-101", creator_id: PERSONAS[p].creator_id, campaign: "Glow Serum Launch", deliverables: "1 Reel and 2 Stories", post_deadline: "2026-12-15", manager_email: "manager@example.com" },
            ],
          },
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Could not start");
      setC(data.campaign);
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    start(0);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    feed.current?.scrollTo({ top: feed.current.scrollHeight, behavior: "smooth" });
  }, [c?.messages.length]);

  async function send(t: string) {
    if (!c || !t.trim()) return;
    setLoading(true);
    setErr(null);
    try {
      const res = await fetch(`/api/campaigns/${c.id}/replies`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ inviteId: "INV-101", text: t, snapshot: c }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed");
      setC(data.campaign);
      setLast({ cls: data.classification, detail: data.outcome.detail });
      setText("");
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setLoading(false);
    }
  }

  const inv = c?.invitations[0];
  const msgs = c?.messages ?? [];

  return (
    <div className="grid gap-4 lg:grid-cols-[1.2fr_1fr]">
      <div className="flex h-[560px] flex-col overflow-hidden rounded-3xl border border-white/10 bg-ink-2">
        <div className="flex flex-wrap items-center gap-2 border-b border-white/10 p-3">
          {PERSONAS.map((p, i) => (
            <button
              key={p.creator_id}
              onClick={() => {
                setPersona(i);
                start(i);
              }}
              className={clsx("rounded-full px-3 py-1 text-xs font-semibold transition", persona === i ? "bg-lime text-ink" : "bg-white/5 text-white/70 hover:bg-white/10")}
            >
              {p.name} · ₹{p.standard_fee / 1000}k std / ₹{p.max_fee / 1000}k max
            </button>
          ))}
          <button onClick={() => start()} className="ml-auto inline-flex items-center gap-1 text-xs text-white/50 hover:text-white">
            <RotateCcw className="h-3.5 w-3.5" /> Reset
          </button>
        </div>
        <div ref={feed} className="scroll-thin flex-1 space-y-3 overflow-y-auto p-4">
          {msgs.map((m) => (
            <div key={m.id} className={clsx("animate-rise max-w-[88%] rounded-2xl p-3 text-sm", m.direction === "inbound" ? "ml-auto bg-violet text-white" : m.kind === "escalation" ? "border border-violet/60 bg-violet/10 text-white" : "bg-white/5 text-white/90")}>
              <div className="mb-1 flex items-center gap-2 text-[10px] uppercase tracking-wider opacity-60">
                <span>{m.direction === "inbound" ? "Creator" : m.kind === "escalation" ? "→ Brand manager" : "Glowleaf AI"}</span>
                <span className="font-mono normal-case">{m.subject}</span>
              </div>
              <p className="whitespace-pre-wrap leading-relaxed">{m.direction === "inbound" ? m.body : m.body.split("\n\nWarm regards")[0]}</p>
              {m.direction === "outbound" && <p className="mt-1 text-[10px] uppercase tracking-wider text-white/30">simulated email · not sent</p>}
            </div>
          ))}
          {loading && (
            <p className="flex items-center gap-2 text-xs text-white/50">
              <Loader2 className="h-3.5 w-3.5 animate-spin" /> working…
            </p>
          )}
        </div>
        <div className="border-t border-white/10 p-3">
          <div className="scroll-thin mb-2 flex gap-1.5 overflow-x-auto pb-1">
            {SUGGESTIONS.map((s) => (
              <button key={s} onClick={() => send(s)} disabled={loading} className="shrink-0 rounded-full border border-white/10 px-2.5 py-1 text-[11px] text-white/70 hover:border-lime hover:text-lime disabled:opacity-40">
                {s}
              </button>
            ))}
          </div>
          <form
            className="flex gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              send(text);
            }}
          >
            <input
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder="Reply as the creator, in your own words…"
              className="min-w-0 flex-1 rounded-xl border border-white/10 bg-white/5 px-3 py-2 text-sm text-white outline-none placeholder:text-white/30 focus:border-lime"
            />
            <button disabled={loading || !text.trim()} className="grid h-10 w-10 place-items-center rounded-xl bg-lime text-ink disabled:opacity-40" aria-label="Send">
              <Send className="h-4 w-4" />
            </button>
          </form>
          {err && <p className="mt-2 text-xs text-red-400">{err}</p>}
        </div>
      </div>

      <div className="space-y-4">
        <div className="rounded-3xl border border-white/10 bg-ink-2 p-5">
          <p className="text-[11px] uppercase tracking-wider text-white/40">Invitation state (from the engine)</p>
          {inv ? (
            <div className="mt-2 space-y-2 text-sm">
              <div className="flex items-center justify-between">
                <span className="font-mono text-lime">{inv.invite_id}</span>
                <StatusPill status={inv.status} />
              </div>
              <Row k="Fee on the table" v={`₹${inv.offeredFee.toLocaleString("en-IN")}`} />
              <Row k="Agreed fee" v={inv.agreedFee ? `₹${inv.agreedFee.toLocaleString("en-IN")}` : "—"} />
              <Row k="Counteroffer used" v={inv.counterOffered ? "yes (1/1)" : "no"} />
              <Row k="Clarification used" v={inv.clarificationAsked ? "yes (1/1)" : "no"} />
              <Row k="Opted out" v={inv.optedOut ? "yes, never email again" : "no"} />
            </div>
          ) : (
            <p className="mt-2 text-sm text-white/40">Starting…</p>
          )}
        </div>
        <div className="rounded-3xl border border-white/10 bg-ink-2 p-5">
          <p className="flex items-center gap-2 text-[11px] uppercase tracking-wider text-white/40">
            <Bot className="h-3.5 w-3.5 text-lime" /> What the AI read · what the rules decided
          </p>
          {last ? (
            <div className="animate-rise mt-2 space-y-2 text-sm" key={JSON.stringify(last)}>
              <p className="font-display text-2xl font-bold text-lime">{last.cls.intent}</p>
              <p className="text-white/70">{last.cls.summary}</p>
              <pre className="overflow-x-auto rounded-xl bg-black/40 p-3 font-mono text-[11px] text-white/70">
                {JSON.stringify({ intent: last.cls.intent, fee: last.cls.fee, specialRequests: last.cls.specialRequests, source: last.cls.source }, null, 2)}
              </pre>
              <p className="rounded-xl bg-lime/10 p-2 text-lime">Engine → {last.detail}</p>
            </div>
          ) : (
            <p className="mt-2 text-sm text-white/40">Send a reply to see the structured reading and the rule that fired.</p>
          )}
        </div>
      </div>
    </div>
  );
}

function Row({ k, v }: { k: string; v: string }) {
  return (
    <div className="flex justify-between border-b border-white/5 pb-1.5 text-white/80">
      <span className="text-white/50">{k}</span>
      <span>{v}</span>
    </div>
  );
}
