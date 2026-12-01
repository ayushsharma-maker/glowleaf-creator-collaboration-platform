import Link from "next/link";
import { Logo } from "@/components/AppShell";
import { API_DOCS } from "@/lib/apiDocs";

export const metadata = { title: "Glowleaf · API docs" };

function inline(text: string) {
  const parts = text.split(/(`[^`]+`|\*\*[^*]+\*\*)/g);
  return parts.map((p, i) =>
    p.startsWith("`") ? (
      <code key={i} className="rounded bg-paper px-1 py-0.5 font-mono text-[0.85em] text-violet">
        {p.slice(1, -1)}
      </code>
    ) : p.startsWith("**") ? (
      <b key={i}>{p.slice(2, -2)}</b>
    ) : (
      p
    ),
  );
}

function render(md: string) {
  const out: React.ReactNode[] = [];
  const blocks = md.split(/(```[\s\S]*?```)/g);
  blocks.forEach((b, bi) => {
    if (b.startsWith("```")) {
      out.push(
        <pre key={bi} className="my-4 overflow-x-auto rounded-2xl bg-ink p-4 font-mono text-[12.5px] leading-relaxed text-white">
          {b.replace(/^```\w*\n?/, "").replace(/```$/, "")}
        </pre>,
      );
      return;
    }
    let list: string[] = [];
    const flush = (k: string) => {
      if (list.length) {
        out.push(
          <ul key={k} className="my-3 list-disc space-y-1 pl-5">
            {list.map((l, i) => (
              <li key={i}>{inline(l)}</li>
            ))}
          </ul>,
        );
        list = [];
      }
    };
    b.split("\n").forEach((line, li) => {
      const k = `${bi}-${li}`;
      if (line.startsWith("- ")) return list.push(line.slice(2));
      flush(k + "l");
      if (line.startsWith("# ")) out.push(<h1 key={k} className="font-display text-5xl font-extrabold">{line.slice(2)}</h1>);
      else if (line.startsWith("## "))
        out.push(
          <h2 key={k} id={line.slice(3).toLowerCase().replace(/[^a-z0-9]+/g, "-")} className="mt-10 border-t border-line pt-6 font-display text-2xl font-bold">
            {inline(line.slice(3))}
          </h2>,
        );
      else if (line.trim()) out.push(<p key={k} className="my-2 leading-relaxed text-ink/80">{inline(line)}</p>);
    });
    flush(`${bi}-end`);
  });
  return out;
}

export default function DocsPage() {
  return (
    <div className="min-h-screen bg-paper">
      <header className="bg-ink">
        <div className="mx-auto flex max-w-4xl items-center justify-between px-4 py-4">
          <Logo />
          <Link href="/app" className="rounded-full bg-lime px-4 py-1.5 text-sm font-semibold text-ink">
            Open app
          </Link>
        </div>
      </header>
      <main className="mx-auto max-w-4xl px-4 py-10">{render(API_DOCS)}</main>
    </div>
  );
}
