import Link from "next/link";
import { Logo } from "@/components/AppShell";

export default function NotFound() {
  return (
    <div className="grain flex min-h-screen flex-col bg-ink text-white">
      <header className="mx-auto w-full max-w-7xl px-4 py-5 sm:px-6">
        <Logo />
      </header>
      <main className="mx-auto flex max-w-xl flex-1 flex-col items-center justify-center px-4 text-center">
        <p className="font-display text-7xl font-bold text-lime">404</p>
        <h1 className="mt-2 font-display text-3xl font-semibold">This page doesn&rsquo;t exist.</h1>
        <p className="mt-2 text-white/60">The link may be mistyped. Everything in the app starts from the overview.</p>
        <div className="mt-6 flex flex-wrap justify-center gap-3">
          <Link href="/app" className="rounded-full bg-lime px-5 py-2.5 text-sm font-semibold text-ink">Open the app</Link>
          <Link href="/" className="rounded-full border border-white/20 px-5 py-2.5 text-sm font-semibold">Home</Link>
        </div>
      </main>
    </div>
  );
}
