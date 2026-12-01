"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import type { Campaign, Classification, ValidationIssue } from "@/lib/types";

export interface Health {
  ai: { enabled: boolean; model: string | null };
  email: { provider: "gmail" | "resend" | "smtp" | "simulated"; real: boolean; redirect: boolean; sender: string | null };
  store: "redis" | "memory";
  live: { realEmail: boolean; accessKeyRequired: boolean; accessKeyConfigured: boolean; inboundSecretConfigured: boolean };
  timers: { reminderAfterMinutes: number; noResponseAfterMinutes: number };
}

export interface ReplyResult {
  outcome: { action: string; status: string; detail: string };
  classification: Classification;
}

interface Ctx {
  ready: boolean;
  health: Health | null;
  campaigns: Campaign[];
  active: Campaign | null;
  busy: string | null;
  error: string | null;
  accessKey: string;
  setAccessKey: (k: string) => void;
  setError: (e: string | null) => void;
  setActive: (id: string) => void;
  remove: (id: string) => void;
  upload: (file: File, mode: "demo" | "live") => Promise<{ ok: boolean; errors?: ValidationIssue[]; warnings?: ValidationIssue[]; message?: string; emailsFailed?: number }>;
  retry: () => Promise<{ retried: number; stillFailing: number } | null>;
  loadSample: () => Promise<Campaign | null>;
  reply: (inviteId: string, text: string) => Promise<ReplyResult | null>;
  advance: (inviteIds?: string[]) => Promise<void>;
  decide: (inviteId: string, decision: "approved" | "rejected", note: string, notifyCreator: boolean) => Promise<boolean>;
}

const CampaignCtx = createContext<Ctx | null>(null);
const KEY = "glowleaf:campaigns:v1";

async function call<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, init);
  const data = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) {
    const err = new Error(data.error || `Request failed (${res.status})`) as Error & { data?: unknown };
    err.data = data;
    throw err;
  }
  return data;
}

export function CampaignProvider({ children }: { children: React.ReactNode }) {
  const [ready, setReady] = useState(false);
  const [health, setHealth] = useState<Health | null>(null);
  const [map, setMap] = useState<Record<string, Campaign>>({});
  const mapRef = useRef(map);
  useEffect(() => {
    mapRef.current = map;
  }, [map]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [accessKey, setAccessKeyState] = useState("");
  const keyRef = useRef("");
  const setAccessKey = useCallback((k: string) => {
    keyRef.current = k;
    setAccessKeyState(k);
    try {
      sessionStorage.setItem("glowleaf:key", k);
    } catch {
      /* ignore */
    }
  }, []);

  useEffect(() => {
    try {
      const raw = localStorage.getItem(KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as { map: Record<string, Campaign>; activeId: string | null };
        setMap(parsed.map || {});
        setActiveId(parsed.activeId);
      }
    } catch {
      /* storage unavailable: start empty */
    }
    try {
      const k = sessionStorage.getItem("glowleaf:key");
      if (k) {
        keyRef.current = k;
        setAccessKeyState(k);
      }
    } catch {
      /* ignore */
    }
    setReady(true);
    call<Health>("/api/health").then(setHealth).catch(() => setHealth(null));
  }, []);

  useEffect(() => {
    if (!ready) return;
    try {
      localStorage.setItem(KEY, JSON.stringify({ map, activeId }));
    } catch {
      /* quota or private mode: state still lives in memory */
    }
  }, [map, activeId, ready]);

  const active = activeId ? map[activeId] ?? null : null;
  const activeRef = useRef(active);
  useEffect(() => {
    activeRef.current = active;
  }, [active]);

  const put = useCallback((c: Campaign) => {
    setMap((m) => ({ ...m, [c.id]: c }));
    if (activeRef.current?.id === c.id) activeRef.current = c;
  }, []);


  const post = useCallback(async <T,>(url: string, body: Record<string, unknown>): Promise<T> => {
    const headers: Record<string, string> = { "content-type": "application/json" };
    if (keyRef.current) headers["x-access-key"] = keyRef.current;
    return call<T>(url, { method: "POST", headers, body: JSON.stringify(body) });
  }, []);

  const run = useCallback(async <T,>(label: string, fn: () => Promise<T>): Promise<T | null> => {
    setBusy(label);
    setError(null);
    try {
      return await fn();
    } catch (e) {
      setError((e as Error).message);
      return null;
    } finally {
      setBusy(null);
    }
  }, []);

  const upload: Ctx["upload"] = useCallback(
    async (file, mode) => {
      setBusy("Validating workbook");
      setError(null);
      try {
        const fd = new FormData();
        fd.append("file", file);
        fd.append("mode", mode);
        if (keyRef.current) fd.append("accessKey", keyRef.current);
        if (mode === "live") {
          // Invitations this browser already sent live: the server refuses to send them again.
          const known = Object.values(mapRef.current)
            .filter((c) => c.mode === "live")
            .flatMap((c) => c.invitations.map((i) => `${i.creator.email}|${i.campaign}|${i.invite_id}`.toLowerCase()));
          fd.append("knownKeys", JSON.stringify(known));
        }
        const res = await fetch("/api/campaigns", { method: "POST", body: fd });
        const data = await res.json();
        if (!res.ok) {
          if (data.errors) return { ok: false, errors: data.errors as ValidationIssue[], warnings: data.warnings };
          return { ok: false, message: data.error || `Upload failed (${res.status})` };
        }
        put(data.campaign);
        setActiveId(data.campaign.id);
        return { ok: true, warnings: data.warnings, emailsFailed: data.emailsFailed };
      } catch (e) {
        setError((e as Error).message);
        return { ok: false };
      } finally {
        setBusy(null);
      }
    },
    [put],
  );

  const loadSample = useCallback(async () => {
    return run("Creating sample campaign", async () => {
      const blob = await fetch("/api/sample-workbook?variant=sample").then((r) => r.blob());
      const fd = new FormData();
      fd.append("file", new File([blob], "glowleaf-sample.xlsx"));
      fd.append("mode", "demo");
      const data = await call<{ campaign: Campaign }>("/api/campaigns", { method: "POST", body: fd });
      put(data.campaign);
      setActiveId(data.campaign.id);
      return data.campaign;
    });
  }, [put, run]);

  const reply = useCallback(
    async (inviteId: string, text: string) => {
      const c = activeRef.current;
      if (!c) return null;
      return run(`Reading ${inviteId} reply`, async () => {
        const data = await post<ReplyResult & { campaign: Campaign }>(`/api/campaigns/${c.id}/replies`, { inviteId, text, snapshot: c });
        put(data.campaign);
        return { outcome: data.outcome, classification: data.classification };
      });
    },
    [post, put, run],
  );

  const advance = useCallback(
    async (inviteIds?: string[]) => {
      const c = activeRef.current;
      if (!c) return;
      await run(inviteIds ? "Advancing the clock" : "Checking timers", async () => {
        const data = await post<{ campaign: Campaign }>(`/api/campaigns/${c.id}/process`, { force: inviteIds, snapshot: c });
        put(data.campaign);
      });
    },
    [post, put, run],
  );

  const retry = useCallback(async () => {
    const c = activeRef.current;
    if (!c) return null;
    return run("Retrying failed emails", async () => {
      const data = await post<{ campaign: Campaign; result: { retried: number; stillFailing: number } }>(`/api/campaigns/${c.id}/retry`, { snapshot: c });
      put(data.campaign);
      return data.result;
    });
  }, [post, put, run]);

  const decide = useCallback(
    async (inviteId: string, decision: "approved" | "rejected", note: string, notifyCreator: boolean) => {
      const c = activeRef.current;
      if (!c) return false;
      const r = await run("Recording decision", async () => {
        const data = await post<{ campaign: Campaign }>(`/api/campaigns/${c.id}/escalations/${inviteId}`, { decision, note, notifyCreator, snapshot: c });
        put(data.campaign);
        return true;
      });
      return Boolean(r);
    },
    [post, put, run],
  );

  // Live campaigns: check reminder / no-response timers every minute while the app is open.
  useEffect(() => {
    if (!active || active.mode !== "live" || active.status !== "PROCESSING") return;
    const t = setInterval(() => {
      const c = activeRef.current;
      if (!c) return;
      post<{ campaign: Campaign }>(`/api/campaigns/${c.id}/process`, { snapshot: c })
        .then((d) => put(d.campaign))
        .catch(() => {});
    }, 60_000);
    return () => clearInterval(t);
  }, [active?.id, active?.mode, active?.status, post, put]); // eslint-disable-line react-hooks/exhaustive-deps

  const campaigns = useMemo(() => Object.values(map).sort((a, b) => b.createdAt.localeCompare(a.createdAt)), [map]);

  const value: Ctx = {
    ready,
    health,
    campaigns,
    active,
    busy,
    error,
    accessKey,
    setAccessKey,
    setError,
    setActive: setActiveId,
    remove: (id) => {
      setMap((m) => {
        const n = { ...m };
        delete n[id];
        return n;
      });
      if (activeId === id) setActiveId(null);
    },
    upload,
    retry,
    loadSample,
    reply,
    advance,
    decide,
  };
  return <CampaignCtx.Provider value={value}>{children}</CampaignCtx.Provider>;
}

export function useCampaigns() {
  const c = useContext(CampaignCtx);
  if (!c) throw new Error("useCampaigns must be used inside CampaignProvider");
  return c;
}
