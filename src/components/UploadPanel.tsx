"use client";

import clsx from "clsx";
import { AlertOctagon, CheckCircle2, Download, FileUp, PlayCircle } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import type { ValidationIssue } from "@/lib/types";
import { GmailConnect } from "./GmailConnect";
import { useCampaigns } from "./store";

export function UploadPanel({ onDone }: { onDone?: () => void }) {
  const { upload, loadSample, busy, health, accessKey, setAccessKey } = useCampaigns();
  const [mode, setMode] = useState<"demo" | "live">("demo");
  // Coming back from Google's consent screen: reopen the Live email panel.
  useEffect(() => {
    if (new URLSearchParams(window.location.search).has("gmail")) setMode("live");
  }, []);
  const [drag, setDrag] = useState(false);
  const [errors, setErrors] = useState<ValidationIssue[] | null>(null);
  const [warnings, setWarnings] = useState<ValidationIssue[]>([]);
  const [fileName, setFileName] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const input = useRef<HTMLInputElement>(null);

  async function handle(file: File) {
    if (busy) return; // ignore a second drop / double click while a send is running
    setFileName(file.name);
    setErrors(null);
    setWarnings([]);
    setMessage(null);
    const r = await upload(file, mode);
    if (!r.ok && r.errors) setErrors(r.errors);
    if (!r.ok && r.message) setMessage(r.message);
    if (r.warnings) setWarnings(r.warnings);
    if (r.ok) onDone?.();
  }

  return (
    <div className="grid gap-5 lg:grid-cols-[1.4fr_1fr]">
      <div className="rounded-3xl border border-line bg-white p-5">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-2xl font-bold">Upload campaign roster</h2>
            <p className="text-sm text-muted">Excel workbook with the <b>Creators</b> and <b>Invitations</b> sheets from the Glowleaf template.</p>
          </div>
          <div className="flex rounded-full border border-line bg-paper p-1 text-sm">
            {(["demo", "live"] as const).map((m) => (
              <button
                key={m}
                onClick={() => setMode(m)}
                className={clsx("rounded-full px-3 py-1 font-semibold capitalize transition", mode === m ? "bg-ink text-lime" : "text-muted hover:text-ink")}
              >
                {m === "demo" ? "Demo (simulated)" : "Live email"}
              </button>
            ))}
          </div>
        </div>
        {mode === "live" && (
          <p className={clsx("mb-3 rounded-2xl px-3 py-2 text-xs", health?.email.real ? "bg-lime/40" : "bg-violet-soft text-violet")}>
            {health?.email.real
              ? health.email.redirect
                ? `Real emails will be sent via ${health.email.provider === "gmail" ? "your connected Gmail" : health.email.provider} from ${health.email.sender ?? "the connected account"}, but every one is redirected to the TEST INBOX set in EMAIL_REDIRECT_TO. Creators will not receive anything.`
                : `Real emails will be sent via ${health.email.provider === "gmail" ? "your connected Gmail" : health.email.provider} from ${health.email.sender ?? "the connected account"} directly to every creator in the workbook once it passes validation.`
              : "No email provider is configured on this deployment, so live-mode emails are recorded as SIMULATED (never sent). Set EMAIL_PROVIDER + credentials to send for real."}
          </p>
        )}
        {mode === "live" && health?.live.realEmail && health.email.provider !== "gmail" && (
          <div className="mb-3">
            {health.live.accessKeyConfigured ? (
              <input
                type="password"
                value={accessKey}
                onChange={(e) => setAccessKey(e.target.value)}
                placeholder="Live access key (LIVE_ACCESS_KEY), required to send real email"
                className="w-full rounded-xl border border-line bg-paper px-3 py-2 text-sm outline-none focus:border-violet"
                autoComplete="off"
              />
            ) : (
              <p className="rounded-2xl bg-red-50 px-3 py-2 text-xs text-red-700">Live email is switched off: set LIVE_ACCESS_KEY on the server to enable it. Demo mode works without it.</p>
            )}
          </div>
        )}
        {mode === "live" && health?.email.provider === "gmail" && <GmailConnect />}
        <label
          onDragOver={(e) => {
            e.preventDefault();
            setDrag(true);
          }}
          onDragLeave={() => setDrag(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDrag(false);
            const f = e.dataTransfer.files?.[0];
            if (f) handle(f);
          }}
          aria-disabled={Boolean(busy)}
          className={clsx(
            busy && "pointer-events-none opacity-60",
            "flex cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed px-6 py-10 text-center transition",
            drag ? "border-violet bg-violet-soft" : "border-line bg-paper hover:border-ink",
          )}
        >
          <FileUp className="mb-2 h-8 w-8 text-violet" />
          <p className="font-semibold">{fileName ? fileName : "Drop the .xlsx here or click to browse"}</p>
          <p className="text-xs text-muted">Every row is validated before a single email goes out.</p>
          <input
            ref={input}
            type="file"
            accept=".xlsx,.xls,.csv"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) handle(f);
              e.target.value = "";
            }}
          />
        </label>
        <div className="mt-4 flex flex-wrap gap-2 text-sm">
          <a href="/api/sample-workbook?variant=template" className="inline-flex items-center gap-1.5 rounded-full border border-line px-3 py-1.5 hover:border-ink">
            <Download className="h-4 w-4" /> Template (1 row)
          </a>
          <a href="/api/sample-workbook?variant=sample" className="inline-flex items-center gap-1.5 rounded-full border border-line px-3 py-1.5 hover:border-ink">
            <Download className="h-4 w-4" /> Sample roster (10 creators)
          </a>
          <a href="/api/sample-workbook?variant=invalid" className="inline-flex items-center gap-1.5 rounded-full border border-line px-3 py-1.5 hover:border-ink">
            <Download className="h-4 w-4" /> Broken workbook (to test validation)
          </a>
        </div>

        {errors && (
          <div className="animate-rise mt-4 rounded-2xl border border-red-200 bg-red-50 p-4">
            <p className="mb-2 flex items-center gap-2 font-semibold text-red-700">
              <AlertOctagon className="h-4 w-4" /> Workbook rejected: {errors.length} problem{errors.length === 1 ? "" : "s"}. No emails were sent.
            </p>
            <ul className="space-y-1 text-sm text-red-800">
              {errors.map((e, i) => (
                <li key={i} className="flex gap-2">
                  <span className="shrink-0 rounded bg-red-100 px-1.5 font-mono text-[11px]">
                    {e.sheet}
                    {e.row ? ` · row ${e.row}` : ""}
                    {e.field ? ` · ${e.field}` : ""}
                  </span>
                  {e.message}
                </li>
              ))}
            </ul>
          </div>
        )}
        {message && (
          <div className="animate-rise mt-4 flex gap-2 rounded-2xl border border-red-200 bg-red-50 p-4 text-sm text-red-800">
            <AlertOctagon className="mt-0.5 h-4 w-4 shrink-0" /> {message}
          </div>
        )}
        {warnings.length > 0 && (
          <ul className="mt-3 space-y-1 rounded-2xl bg-amber-50 p-3 text-sm text-amber-800">
            {warnings.map((w, i) => (
              <li key={i}>⚠ {w.message}</li>
            ))}
          </ul>
        )}
      </div>

      <div className="relative overflow-hidden rounded-3xl bg-ink p-6 text-white">
        <div className="grain absolute inset-0" />
        <div className="relative">
          <span className="rounded-full bg-violet px-2.5 py-1 text-[11px] font-bold uppercase tracking-wider">Interactive demo</span>
          <h3 className="mt-4 font-display text-3xl font-extrabold leading-tight">
            See a full campaign close in <span className="text-lime">minutes</span>.
          </h3>
          <p className="mt-2 text-sm text-white/70">
            Loads 10 sample creators and sends simulated invitations. Then play the guided script or write your own creator replies. Every decision is made by the real
            negotiation engine.
          </p>
          <button
            disabled={Boolean(busy)}
            onClick={async () => {
              const c = await loadSample();
              if (c) onDone?.();
            }}
            className="mt-6 inline-flex items-center gap-2 rounded-full bg-lime px-5 py-3 font-semibold text-ink transition hover:scale-[1.02] disabled:opacity-50"
          >
            <PlayCircle className="h-5 w-5" /> Load sample campaign
          </button>
          <ul className="mt-6 space-y-1.5 text-sm text-white/70">
            {["Validates the workbook first", "Opens every deal at the standard fee", "Never agrees above the approved max", "Escalates exclusivity & ad rights"].map((t) => (
              <li key={t} className="flex items-center gap-2">
                <CheckCircle2 className="h-4 w-4 text-lime" /> {t}
              </li>
            ))}
          </ul>
        </div>
      </div>
    </div>
  );
}
