"use client";

import clsx from "clsx";
import { CheckCircle2, FlaskConical, Loader2, XCircle } from "lucide-react";
import { useState } from "react";
import { Card, ClassificationChip, SectionTitle } from "@/components/ui";
import type { Classification } from "@/lib/types";

interface Result {
  id: number;
  name: string;
  passed: boolean;
  detail: string;
}

const EXAMPLES = [
  "Sounds good, happy to do it for 10k.",
  "Can you do 15,000 instead?",
  "My fee is 18k, I cannot go below that.",
  "Yes, but I want exclusivity for 3 months.",
  "Can you also give us the rights to use the reel in paid ads?",
  "Sorry, I don't think this works for me.",
  "Please remove me from your mailing list.",
];

export default function TestsPage() {
  const [res, setRes] = useState<{ passed: number; total: number; ms: number; results: Result[] } | null>(null);
  const [loading, setLoading] = useState(false);
  const [text, setText] = useState(EXAMPLES[0]);
  const [cls, setCls] = useState<Classification | null>(null);
  const [reading, setReading] = useState(false);

  async function run() {
    setLoading(true);
    try {
      setRes(await fetch("/api/selftest").then((r) => r.json()));
    } finally {
      setLoading(false);
    }
  }
  async function classify(t = text) {
    setReading(true);
    setCls(null);
    try {
      const r = await fetch("/api/classify", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ text: t, offeredFee: 10000 }) }).then((r) => r.json());
      setCls(r.classification ?? null);
    } finally {
      setReading(false);
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-4xl font-extrabold">Test lab</h1>
        <p className="max-w-2xl text-sm text-muted">
          Runs the business-rule suite on the server, using only the deterministic engine (no AI, no email). The same scenarios run in CI with <span className="font-mono">npm test</span>.
        </p>
      </div>
      <Card>
        <SectionTitle
          title="Business-rule scenarios"
          sub={res ? `${res.passed}/${res.total} passed in ${res.ms} ms` : "26 scenarios covering every rule in the brief"}
          right={
            <button onClick={run} disabled={loading} className="inline-flex items-center gap-2 rounded-full bg-ink px-4 py-2 text-sm font-semibold text-lime disabled:opacity-50">
              {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <FlaskConical className="h-4 w-4" />} Run all tests
            </button>
          }
        />
        {res && (
          <ul className="divide-y divide-line">
            {res.results.map((r) => (
              <li key={r.id} className="animate-rise flex gap-3 py-2.5">
                {r.passed ? <CheckCircle2 className="h-5 w-5 shrink-0 text-lime-2" /> : <XCircle className="h-5 w-5 shrink-0 text-red-600" />}
                <div className="min-w-0">
                  <p className="text-sm font-semibold">
                    {r.id}. {r.name}
                  </p>
                  <p className={clsx("break-words text-xs", r.passed ? "text-muted" : "text-red-600")}>{r.detail}</p>
                </div>
              </li>
            ))}
          </ul>
        )}
      </Card>
      <Card>
        <SectionTitle title="Try the reply reader" sub="Sends text to /api/classify. Uses Claude when ANTHROPIC_API_KEY is set, otherwise the rule-based reader. Offered fee: ₹10,000." />
        <div className="mb-2 flex flex-wrap gap-1.5">
          {EXAMPLES.map((e) => (
            <button
              key={e}
              onClick={() => {
                setText(e);
                classify(e);
              }}
              className="rounded-full border border-line bg-paper px-2.5 py-1 text-xs hover:border-ink"
            >
              {e}
            </button>
          ))}
        </div>
        <form
          className="flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            classify();
          }}
        >
          <input value={text} onChange={(e) => setText(e.target.value)} className="flex-1 rounded-xl border border-line bg-paper px-3 py-2 text-sm outline-none focus:border-violet" />
          <button disabled={reading} className="rounded-xl bg-ink px-4 py-2 text-sm font-semibold text-lime disabled:opacity-50">
            {reading ? "Reading…" : "Read"}
          </button>
        </form>
        {cls && <ClassificationChip c={cls} />}
        {cls && <pre className="mt-2 overflow-x-auto rounded-xl bg-paper p-3 text-xs">{JSON.stringify(cls, null, 2)}</pre>}
      </Card>
    </div>
  );
}
