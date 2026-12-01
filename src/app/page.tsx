import { ArrowRight, ArrowUpRight, Bell, Bot, FileSpreadsheet, Handshake, Play, ShieldAlert, ShieldCheck, Sparkles } from "lucide-react";
import Link from "next/link";
import { Logo } from "@/components/AppShell";
import { Playground } from "@/components/Playground";

const AVATARS = [
  { i: "RK", c: "#ff8a3d" },
  { i: "AM", c: "#9fd8a8" },
  { i: "SS", c: "#b9a5ff" },
];

const COLLAGE = [
  { name: "Riya K.", niche: "Skincare", status: "CONFIRMED", note: "Agreed ₹10,000", bg: "#ff8a3d", tone: "bg-lime" },
  { name: "Arjun M.", niche: "Grooming", status: "CONFIRMED", note: "Asked ₹15k, cap ₹16k", bg: "#9fd8a8", tone: "bg-lime" },
  { name: "Kabir R.", niche: "Lifestyle", status: "ESCALATED", note: "Wants 3-month exclusivity", bg: "#ffc53d", tone: "bg-violet text-white" },
  { name: "Sana S.", niche: "Beauty", status: "COUNTERED", note: "Asked ₹18k → offered max ₹11k", bg: "#5bb8e8", tone: "bg-white" },
  { name: "Tara J.", niche: "Wellness", status: "OPTED OUT", note: "Never emailed again", bg: "#f7a1c4", tone: "bg-ink text-white" },
];

const STEPS = [
  { icon: FileSpreadsheet, title: "Upload the roster", text: "Drop the Excel template. Every sheet, column, email and fee is checked first; a broken file sends nothing." },
  { icon: Sparkles, title: "Invite at standard fee", text: "Each creator gets a personalised email tagged [INV-001], offering the standard fee on file, never the max." },
  { icon: Bot, title: "AI reads every reply", text: "Claude turns free-text replies into structured JSON: intent, fee named, questions, special requests." },
  { icon: Handshake, title: "Rules negotiate", text: "Plain code agrees fees up to the approved max, counters once at the max, and politely says no above it." },
  { icon: ShieldAlert, title: "Escalate what's yours", text: "Exclusivity or ad-usage rights go to you as ESCALATION [INV-004]. The AI never decides them." },
  { icon: Bell, title: "One summary, done", text: "One reminder, then NO_RESPONSE. When every invite is final you get one ‘Creator outreach summary’." },
];

export default function Landing() {
  return (
    <div className="bg-ink text-white">
      <header className="mx-auto flex max-w-7xl items-center justify-between px-4 py-5 sm:px-6">
        <Logo />
        <nav className="hidden gap-6 text-sm text-white/60 md:flex">
          <a href="#how" className="hover:text-white">How it works</a>
          <a href="#try" className="hover:text-white">Try it</a>
          <a href="#rules" className="hover:text-white">Rules</a>
          <Link href="/docs" className="hover:text-white">API</Link>
        </nav>
        <Link href="/app" className="rounded-full bg-white px-4 py-2 text-sm font-semibold text-ink transition hover:bg-lime">
          Open app
        </Link>
      </header>

      <section className="relative overflow-hidden">
        <div className="grain absolute inset-0" />
        <div className="relative mx-auto max-w-7xl px-4 pt-8 sm:px-6 lg:pt-14">
          <span className="inline-flex items-center gap-2 rounded-full border border-white/15 px-3 py-1 text-xs text-white/70">
            <span className="h-1.5 w-1.5 rounded-full bg-lime" /> Creator outreach for Glowleaf Skincare
          </span>
          <div className="mt-6 grid items-end gap-8 lg:grid-cols-[1.7fr_1fr]">
            <h1 className="font-display text-[2.7rem] font-semibold leading-[1.02] tracking-tight sm:text-7xl">
              Close{" "}
              <span className="inline-flex translate-y-[-0.12em] items-center rounded-full border-2 border-lime px-4 py-1 align-middle sm:px-6">
                <Handshake className="h-7 w-7 text-lime sm:h-10 sm:w-10" />
              </span>{" "}
              creator deals{" "}
              <span className="inline-flex translate-y-[-0.08em] -space-x-3 align-middle">
                {AVATARS.map((a) => (
                  <span key={a.i} className="grid h-11 w-11 place-items-center rounded-full font-display text-base font-bold text-ink ring-4 ring-ink sm:h-16 sm:w-16 sm:text-xl" style={{ background: a.c }}>
                    {a.i}
                  </span>
                ))}
              </span>{" "}
              in <span className="text-lime">hours</span>, not nine days.
            </h1>
            <a href="#try" className="group relative block overflow-hidden rounded-[2rem] bg-lime p-6 text-ink transition hover:scale-[1.02]">
              <svg className="absolute -right-10 -top-10 h-56 w-56 text-ink/80" viewBox="0 0 200 200" fill="none" aria-hidden>
                <circle cx="120" cy="80" r="70" stroke="currentColor" strokeWidth="1.5" />
                <circle cx="150" cy="170" r="60" stroke="currentColor" strokeWidth="1.5" />
              </svg>
              <div className="relative flex items-start justify-between">
                <span className="grid h-14 w-14 place-items-center rounded-full bg-ink text-lime">
                  <Play className="h-6 w-6 fill-lime" />
                </span>
                <ArrowUpRight className="h-10 w-10 transition group-hover:-translate-y-1 group-hover:translate-x-1" />
              </div>
              <p className="relative mt-10 font-display text-4xl font-semibold leading-tight">
                See how
                <br />
                it&rsquo;s done
              </p>
            </a>
          </div>
          <div className="mt-8 grid gap-6 lg:grid-cols-[1.7fr_1fr]">
            <p className="max-w-xl text-lg text-white/70">
              Upload the campaign roster. Glowleaf invites every creator, reads each reply with AI, negotiates strictly inside your approved fees and hands you one clear
              outcome per invitation.
            </p>
            <div className="flex flex-wrap items-start gap-3">
              <Link href="/app?demo=1" className="group inline-flex items-center gap-2 rounded-full bg-white px-6 py-3.5 font-semibold text-ink transition hover:bg-lime">
                Launch the live demo <ArrowRight className="h-4 w-4 transition group-hover:translate-x-1" />
              </Link>
              <Link href="/app" className="inline-flex items-center gap-2 rounded-full border border-white/20 px-6 py-3.5 font-semibold transition hover:border-white">
                Upload a roster
              </Link>
            </div>
          </div>
        </div>

        <div className="relative mx-auto mt-12 max-w-7xl px-4 sm:px-6">
          <div className="rounded-t-[2.5rem] bg-paper p-4 sm:p-6">
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 lg:grid-cols-6">
              {COLLAGE.map((c, idx) => (
                <div key={c.name} className={`relative overflow-hidden rounded-[1.8rem] p-4 text-ink ${idx % 2 ? "lg:mt-8" : ""} ${idx > 3 ? "hidden sm:block" : ""}`} style={{ background: c.bg, minHeight: 230 }}>
                  <svg viewBox="0 0 200 200" className="absolute inset-x-0 bottom-0 h-[78%] w-full text-ink/15" preserveAspectRatio="xMidYMax meet" aria-hidden>
                    <circle cx="100" cy="78" r="40" fill="currentColor" />
                    <path d="M22 200c4-52 38-80 78-80s74 28 78 80z" fill="currentColor" />
                  </svg>
                  <div className="relative flex flex-wrap items-center justify-between gap-1">
                    <span className="rounded-full bg-white/80 px-2.5 py-0.5 text-[11px] font-semibold">{c.niche}</span>
                    <span className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold ${c.tone}`}>{c.status}</span>
                  </div>
                  <div className="absolute inset-x-4 bottom-4">
                    <p className="font-display text-lg font-semibold">{c.name}</p>
                    <p className="text-sm text-ink/70">{c.note}</p>
                  </div>
                </div>
              ))}
              <div className="hidden min-h-[230px] flex-col justify-between rounded-[1.8rem] bg-violet p-5 text-white lg:mt-8 lg:flex">
                <Sparkles className="h-10 w-10 fill-lime text-lime" />
                <div>
                  <p className="font-display text-3xl font-semibold">4 outcomes</p>
                  <p className="text-sm text-white/70">Nobody left in limbo</p>
                </div>
              </div>
            </div>
            <div className="mt-6 grid gap-4 text-ink sm:grid-cols-3">
              <div>
                <p className="font-display text-4xl font-semibold">&lt; 2h</p>
                <p className="text-sm text-muted">target from upload to summary email</p>
              </div>
              <div>
                <p className="font-display text-4xl font-semibold">0</p>
                <p className="text-sm text-muted">ways for a reply to push a fee past the approved max</p>
              </div>
              <div>
                <p className="font-display text-4xl font-semibold text-violet">1</p>
                <p className="text-sm text-muted">summary email, one line per invitation</p>
              </div>
            </div>
            <p className="mt-3 text-right text-[10px] text-muted">Illustrative creators. Live numbers are in the app.</p>
          </div>
        </div>
      </section>

      <section id="how" className="bg-paper pb-20 pt-10 text-ink">
        <div className="mx-auto max-w-7xl px-4 sm:px-6">
          <h2 className="max-w-2xl font-display text-4xl font-extrabold sm:text-5xl">From spreadsheet to signed deals, without chasing anyone.</h2>
          <div className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {STEPS.map((s, i) => (
              <div key={s.title} className="group rounded-3xl border border-line bg-white p-6 transition hover:-translate-y-1 hover:border-ink hover:shadow-xl">
                <div className="flex items-center justify-between">
                  <span className="grid h-11 w-11 place-items-center rounded-2xl bg-ink text-lime transition group-hover:bg-lime group-hover:text-ink">
                    <s.icon className="h-5 w-5" />
                  </span>
                  <span className="font-mono text-xs text-muted">0{i + 1}</span>
                </div>
                <h3 className="mt-4 font-display text-xl font-bold">{s.title}</h3>
                <p className="mt-1 text-sm text-muted">{s.text}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section id="try" className="relative py-20">
        <div className="grain absolute inset-0 opacity-60" />
        <div className="relative mx-auto max-w-7xl px-4 sm:px-6">
          <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
            <div>
              <span className="rounded-full bg-violet px-2.5 py-1 text-[11px] font-bold uppercase tracking-wider">See how it works</span>
              <h2 className="mt-4 max-w-2xl font-display text-4xl font-extrabold sm:text-5xl">
                Be the creator. <span className="text-lime">Try to break the budget.</span>
              </h2>
              <p className="mt-2 max-w-xl text-white/60">
                This is the real engine behind a one-invite campaign. Push for more money, ask for exclusivity, go vague. Emails here are simulated.
              </p>
            </div>
            <Link href="/app?demo=1" className="inline-flex items-center gap-2 rounded-full border border-white/20 px-5 py-2.5 text-sm font-semibold hover:border-lime hover:text-lime">
              Run a full 10-creator campaign <ArrowRight className="h-4 w-4" />
            </Link>
          </div>
          <Playground />
        </div>
      </section>

      <section id="rules" className="bg-paper py-20 text-ink">
        <div className="mx-auto max-w-7xl px-4 sm:px-6">
          <div className="grid gap-10 lg:grid-cols-[1fr_1.2fr]">
            <div>
              <h2 className="font-display text-4xl font-extrabold sm:text-5xl">AI reads. Code decides.</h2>
              <p className="mt-4 text-muted">
                The language model only turns email text into structured facts. Fee limits, counteroffers, reminders, escalations and opt-outs are enforced by ordinary,
                tested application code, so no reply can talk the system past an approved maximum.
              </p>
              <div className="mt-6 flex items-center gap-3 rounded-3xl bg-ink p-5 text-white">
                <ShieldCheck className="h-8 w-8 shrink-0 text-lime" />
                <p className="text-sm text-white/80">26 business-rule scenarios run on every build and live in the in-app Test lab.</p>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              {[
                ["CONFIRMED", "Creator clearly said yes to a specific fee at or below max.", "bg-lime"],
                ["DECLINED", "Said no, insisted above max, stayed unclear, or opted out.", "bg-ink text-white"],
                ["NO_RESPONSE", "Silent after one reminder. Never chased again.", "bg-white border border-line"],
                ["ESCALATED", "Asked for exclusivity or ad rights. Your decision.", "bg-violet text-white"],
              ].map(([t, d, c]) => (
                <div key={t} className={`rounded-3xl p-5 ${c}`}>
                  <p className="font-mono text-sm font-bold">{t}</p>
                  <p className="mt-2 text-sm opacity-80">{d}</p>
                </div>
              ))}
              <pre className="col-span-2 overflow-x-auto rounded-3xl bg-ink p-5 font-mono text-sm leading-7 text-white">
                <span className="text-white/40">Subject: Creator outreach summary{"\n"}</span>
                <span className="text-lime">INV-001 | CONFIRMED | 12000{"\n"}</span>
                INV-002 | DECLINED | -{"\n"}
                <span className="text-white/60">INV-003 | NO_RESPONSE | -{"\n"}</span>
                <span className="text-[#b9a9ff]">INV-004 | ESCALATED | -</span>
              </pre>
            </div>
          </div>
        </div>
      </section>

      <footer className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4 px-4 py-10 text-sm text-white/50 sm:px-6">
        <Logo />
        <p>Built for the MESA School of Business AI mid-term · Glowleaf Skincare case</p>
        <div className="flex gap-4">
          <Link href="/app" className="hover:text-white">App</Link>
          <Link href="/app/tests" className="hover:text-white">Test lab</Link>
          <Link href="/docs" className="hover:text-white">API docs</Link>
        </div>
      </footer>
    </div>
  );
}
