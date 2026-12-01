"use client";

import clsx from "clsx";
import { Leaf, Loader2, X } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useCampaigns } from "./store";

const NAV = [
  { href: "/app", label: "Overview" },
  { href: "/app/campaigns", label: "Campaigns" },
  { href: "/app/creators", label: "Creators" },
  { href: "/app/inbox", label: "Inbox" },
  { href: "/app/approvals", label: "Approvals" },
  { href: "/app/insights", label: "Insights" },
  { href: "/app/tests", label: "Tests" },
];

export function Logo({ light = true }: { light?: boolean }) {
  return (
    <Link href="/" className={clsx("flex items-center gap-2 font-display text-lg font-extrabold", light ? "text-white" : "text-ink")}>
      <span className="grid h-8 w-8 place-items-center rounded-xl bg-lime text-ink">
        <Leaf className="h-4.5 w-4.5" strokeWidth={2.5} />
      </span>
      glowleaf
    </Link>
  );
}

export function AppShell({ children }: { children: React.ReactNode }) {
  const path = usePathname();
  const { health, active, busy, error, setError, campaigns, setActive } = useCampaigns();
  const pendingApprovals = active?.invitations.filter((i) => i.status === "ESCALATED" && !i.escalation?.decision).length ?? 0;
  return (
    <div className="min-h-screen">
      <header className="sticky top-0 z-30 bg-ink text-white">
        <div className="mx-auto flex max-w-7xl items-center gap-4 px-4 py-3 sm:px-6">
          <Logo />
          <nav className="scroll-thin -mx-1 flex flex-1 gap-1 overflow-x-auto px-1">
            {NAV.map((n) => {
              const on = n.href === "/app" ? path === "/app" : path.startsWith(n.href);
              return (
                <Link
                  key={n.href}
                  href={n.href}
                  className={clsx(
                    "relative whitespace-nowrap rounded-full px-3.5 py-1.5 text-sm font-medium transition",
                    on ? "bg-lime text-ink" : "text-white/70 hover:bg-white/10 hover:text-white",
                  )}
                >
                  {n.label}
                  {n.label === "Approvals" && pendingApprovals > 0 && (
                    <span className="ml-1.5 rounded-full bg-violet px-1.5 text-[10px] font-bold text-white">{pendingApprovals}</span>
                  )}
                </Link>
              );
            })}
          </nav>
          <div className="hidden items-center gap-2 lg:flex">
            <span className={clsx("rounded-full px-2.5 py-1 text-[11px] font-semibold", health?.ai.enabled ? "bg-lime text-ink" : "bg-white/10 text-white/70")} title={health?.ai.model ?? "No ANTHROPIC_API_KEY: replies are read by the rule-based reader"}>
              AI: {health ? (health.ai.enabled ? "Claude" : "Rules fallback") : "…"}
            </span>
            <span className={clsx("rounded-full px-2.5 py-1 text-[11px] font-semibold", health?.email.real ? "bg-lime text-ink" : "bg-white/10 text-white/70")}>
              Email: {health ? (health.email.real ? health.email.provider : "Simulated") : "…"}
            </span>
          </div>
        </div>
        {active && (
          <div className="border-t border-white/10">
            <div className="mx-auto flex max-w-7xl flex-wrap items-center gap-x-3 gap-y-1.5 px-4 py-2 text-xs sm:px-6">
              <span className="hidden text-white/50 sm:inline">Campaign</span>
              <select
                value={active.id}
                onChange={(e) => setActive(e.target.value)}
                className="min-w-0 max-w-[16rem] flex-1 truncate rounded-lg sm:flex-none border border-white/15 bg-ink-2 px-2 py-1 text-white outline-none"
              >
                {campaigns.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name} · {c.invitations.length} invites · {c.mode}
                  </option>
                ))}
              </select>
              <span className={clsx("rounded-full px-2 py-0.5 font-semibold", active.mode === "demo" ? "bg-violet text-white" : "bg-lime text-ink")}>
                {active.mode === "demo" ? "DEMO · simulated email" : "LIVE"}
              </span>
              <span className="text-white/50">{active.status === "COMPLETED" ? "Completed" : "Processing"}</span>
            </div>
          </div>
        )}
      </header>
      {(busy || error) && (
        <div className="fixed bottom-4 left-1/2 z-40 -translate-x-1/2">
          {busy && (
            <div className="flex items-center gap-2 rounded-full bg-ink px-4 py-2 text-sm text-white shadow-xl">
              <Loader2 className="h-4 w-4 animate-spin text-lime" /> {busy}…
            </div>
          )}
          {error && !busy && (
            <div className="flex max-w-[90vw] items-center gap-3 rounded-2xl bg-red-600 px-4 py-2 text-sm text-white shadow-xl">
              {error}
              <button onClick={() => setError(null)} aria-label="Dismiss">
                <X className="h-4 w-4" />
              </button>
            </div>
          )}
        </div>
      )}
      <main className="mx-auto max-w-7xl px-4 py-6 sm:px-6 sm:py-8">{children}</main>
    </div>
  );
}

export function NeedCampaign() {
  const { loadSample, busy } = useCampaigns();
  return (
    <div className="grid place-items-center rounded-3xl border border-dashed border-line bg-white px-6 py-16 text-center">
      <p className="font-display text-2xl font-bold">No campaign yet</p>
      <p className="mt-1 max-w-md text-sm text-muted">Load the sample Glow Serum Launch campaign (10 creators, simulated email) or upload your own roster workbook.</p>
      <div className="mt-5 flex flex-wrap justify-center gap-2">
        <button onClick={() => loadSample()} disabled={Boolean(busy)} className="rounded-full bg-lime px-5 py-2.5 text-sm font-semibold text-ink disabled:opacity-50">
          Load sample campaign
        </button>
        <Link href="/app" className="rounded-full bg-ink px-5 py-2.5 text-sm font-semibold text-lime">
          Upload a roster
        </Link>
      </div>
    </div>
  );
}
