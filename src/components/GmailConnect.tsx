"use client";

import { CheckCircle2, Loader2, Mail, Unplug } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { useCampaigns } from "./store";

interface Status {
  configured: boolean;
  connected: boolean | null;
  email: string | null;
}

/** Connect / disconnect the Gmail account that live campaigns send from. */
export function GmailConnect() {
  const { accessKey } = useCampaigns();
  const [status, setStatus] = useState<Status | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const load = useCallback(async () => {
    const r = await fetch("/api/auth/google/status", { headers: accessKey ? { "x-access-key": accessKey } : {} });
    setStatus(await r.json());
  }, [accessKey]);

  useEffect(() => {
    load();
    const q = new URLSearchParams(window.location.search);
    const g = q.get("gmail");
    if (g) {
      setMsg(g === "connected" ? { ok: true, text: "Gmail connected. Live campaigns will now send real email from this account." } : { ok: false, text: q.get("reason") || "Gmail connection failed." });
      window.history.replaceState(null, "", window.location.pathname);
    }
  }, [load]);

  async function connect() {
    setBusy(true);
    setMsg(null);
    try {
      const r = await fetch("/api/auth/google/start", { method: "POST", headers: { "x-access-key": accessKey, "content-type": "application/json" }, body: "{}" });
      const d = await r.json();
      if (!r.ok) throw new Error(d.error || "Could not start Google sign-in");
      window.location.href = d.url;
    } catch (e) {
      setMsg({ ok: false, text: (e as Error).message });
      setBusy(false);
    }
  }

  async function disconnect() {
    setBusy(true);
    try {
      const r = await fetch("/api/auth/google/disconnect", { method: "POST", headers: { "x-access-key": accessKey, "content-type": "application/json" }, body: "{}" });
      const d = await r.json();
      if (!r.ok) throw new Error(d.error || "Could not disconnect");
      setMsg({ ok: true, text: `Disconnected ${d.disconnected ?? "Gmail"} and revoked the app's access.` });
      await load();
    } catch (e) {
      setMsg({ ok: false, text: (e as Error).message });
    } finally {
      setBusy(false);
    }
  }

  if (!status) return null;
  return (
    <div className="mb-3 rounded-2xl border border-line bg-paper p-3 text-sm">
      <div className="flex flex-wrap items-center gap-2">
        <Mail className="h-4 w-4 text-violet" />
        <b>Gmail sender</b>
        {status.connected ? (
          <span className="inline-flex items-center gap-1 rounded-full bg-lime px-2 py-0.5 text-xs font-semibold">
            <CheckCircle2 className="h-3.5 w-3.5" /> Connected: {status.email}
          </span>
        ) : status.connected === false ? (
          <span className="rounded-full bg-red-100 px-2 py-0.5 text-xs font-semibold text-red-700">Not connected</span>
        ) : (
          <span className="text-xs text-muted">Enter the live access key to see the connection.</span>
        )}
        <div className="ml-auto flex gap-2">
          {status.connected ? (
            <button onClick={disconnect} disabled={busy || !accessKey} className="inline-flex items-center gap-1 rounded-full border border-line bg-white px-3 py-1 text-xs font-semibold hover:border-ink disabled:opacity-40">
              <Unplug className="h-3.5 w-3.5" /> Disconnect
            </button>
          ) : (
            <button onClick={connect} disabled={busy || !accessKey} className="inline-flex items-center gap-1.5 rounded-full bg-ink px-3 py-1 text-xs font-semibold text-lime disabled:opacity-40">
              {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Mail className="h-3.5 w-3.5" />} Connect Gmail
            </button>
          )}
        </div>
      </div>
      <p className="mt-1.5 text-xs text-muted">
        Emails are sent from your Gmail through Google&rsquo;s API with send-only permission; GlowLeaf cannot read your mailbox. They appear in your Gmail <i>Sent</i> folder.
      </p>
      {msg && <p className={`mt-2 rounded-xl px-3 py-2 text-xs font-medium ${msg.ok ? "bg-lime/40 text-ink" : "bg-red-100 text-red-700"}`}>{msg.text}</p>}
    </div>
  );
}
