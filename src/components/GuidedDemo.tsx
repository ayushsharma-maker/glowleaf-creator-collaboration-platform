"use client";

import clsx from "clsx";
import { ChevronRight, Pause, Play, RotateCcw } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { DEMO_SCRIPT } from "@/lib/sample";
import { ClassificationChip, StatusPill } from "./ui";
import { useCampaigns, type ReplyResult } from "./store";

export function isSampleCampaign(ids: string[]) {
  return DEMO_SCRIPT.every((s) => ids.includes(s.inviteId));
}

export function GuidedDemo() {
  const { active, reply, advance, busy, loadSample } = useCampaigns();
  const [step, setStep] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [last, setLast] = useState<{ idx: number; result: ReplyResult | null; note?: string } | null>(null);
  const playingRef = useRef(false);
  useEffect(() => {
    playingRef.current = playing;
  }, [playing]);

  // Resume where the campaign is: count steps already reflected by the conversation.
  const key = active?.id;
  useEffect(() => {
    setStep(0);
    setLast(null);
    setPlaying(false);
  }, [key]);

  async function runStep(i: number) {
    if (!active) return;
    const s = DEMO_SCRIPT[i];
    const inv = active.invitations.find((x) => x.invite_id === s.inviteId);
    if (!inv || inv.status !== "AWAITING_REPLY") {
      setLast({ idx: i, result: null, note: `${s.inviteId} is already ${inv?.status ?? "missing"}, step skipped.` });
    } else if (s.reply === null) {
      await advance([s.inviteId]);
      setLast({ idx: i, result: null });
    } else {
      const r = await reply(s.inviteId, s.reply);
      setLast({ idx: i, result: r });
    }
    setStep(i + 1);
  }

  useEffect(() => {
    if (!playing || busy) return;
    if (step >= DEMO_SCRIPT.length) {
      setPlaying(false);
      return;
    }
    const t = setTimeout(() => {
      if (playingRef.current) runStep(step);
    }, 1400);
    return () => clearTimeout(t);
  }, [playing, step, busy]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!active) return null;
  const done = step >= DEMO_SCRIPT.length;
  const current = DEMO_SCRIPT[Math.min(step, DEMO_SCRIPT.length - 1)];
  const shown = last ? DEMO_SCRIPT[last.idx] : null;
  const shownInv = shown ? active.invitations.find((x) => x.invite_id === shown.inviteId) : null;

  return (
    <div className="relative overflow-hidden rounded-3xl bg-ink p-5 text-white">
      <div className="grain absolute inset-0 opacity-70" />
      <div className="relative">
        <div className="flex flex-wrap items-center gap-3">
          <span className="rounded-full bg-lime px-2.5 py-1 text-[11px] font-bold uppercase tracking-wider text-ink">See how it works</span>
          <span className="text-sm text-white/60">
            Guided script · step {Math.min(step + (done ? 0 : 1), DEMO_SCRIPT.length)} of {DEMO_SCRIPT.length}
          </span>
          <div className="ml-auto flex gap-2">
            <button
              onClick={() => setPlaying((p) => !p)}
              disabled={done}
              className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-3 py-1.5 text-sm font-medium hover:bg-white/20 disabled:opacity-40"
            >
              {playing ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />} {playing ? "Pause" : "Auto-play"}
            </button>
            <button
              onClick={() => runStep(step)}
              disabled={done || Boolean(busy) || playing}
              className="inline-flex items-center gap-1.5 rounded-full bg-lime px-3 py-1.5 text-sm font-semibold text-ink disabled:opacity-40"
            >
              Next step <ChevronRight className="h-4 w-4" />
            </button>
            {done && (
              <button onClick={() => loadSample()} className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-3 py-1.5 text-sm hover:bg-white/20">
                <RotateCcw className="h-4 w-4" /> Restart
              </button>
            )}
          </div>
        </div>

        <div className="mt-4 grid gap-4 md:grid-cols-2">
          <div className="rounded-2xl bg-white/5 p-4">
            <p className="text-[11px] uppercase tracking-wider text-white/40">{done ? "Finished" : "Up next"}</p>
            {done ? (
              <p className="mt-1 font-display text-xl font-bold text-lime">All invitations resolved. Check Insights for the summary email.</p>
            ) : (
              <>
                <p className="mt-1 font-mono text-xs text-lime">{current.inviteId}</p>
                <p className="mt-1 font-display text-xl font-bold leading-snug">{current.reply === null ? "⏱ Creator stays silent…" : `“${current.reply}”`}</p>
                <p className="mt-2 text-sm text-white/60">{current.narration}</p>
              </>
            )}
          </div>
          <div className="rounded-2xl bg-white/5 p-4">
            <p className="text-[11px] uppercase tracking-wider text-white/40">What just happened</p>
            {!last ? (
              <p className="mt-2 text-sm text-white/60">Press “Next step” or “Auto-play”. Each step sends a creator reply to the real API.</p>
            ) : (
              <div className="animate-rise mt-1" key={last.idx}>
                <div className="flex items-center gap-2">
                  <span className="font-mono text-xs text-lime">{shown?.inviteId}</span>
                  {shownInv && <StatusPill status={shownInv.status} />}
                </div>
                <p className={clsx("mt-2 text-sm", last.note ? "text-amber-300" : "text-white/80")}>
                  {last.note ?? (last.result ? last.result.outcome.detail : shownInv?.reminderSent && shownInv.status === "AWAITING_REPLY" ? "Reminder sent (the only one allowed)." : shownInv?.finalReason)}
                </p>
                {last.result && <ClassificationChip c={last.result.classification} />}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
