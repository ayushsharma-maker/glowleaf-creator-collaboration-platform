import "server-only";
import type { Campaign } from "./types";

/**
 * Campaign storage.
 * - If KV_REST_API_URL/KV_REST_API_TOKEN (Vercel KV / Upstash) or UPSTASH_REDIS_REST_URL/TOKEN
 *   are set, campaigns persist in Redis (required for real inbound email on Vercel).
 * - Otherwise an in-process memory store is used. On serverless hosts this can be lost
 *   between requests, so the web UI also sends its latest copy of the campaign
 *   ("snapshot") with every request and the server falls back to it.
 */

const g = globalThis as unknown as { __glowleafStore?: Map<string, Campaign> };
const mem = (g.__glowleafStore ??= new Map<string, Campaign>());

const url = process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL;
const token = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN;

export function storeKind(): "redis" | "memory" {
  return url && token ? "redis" : "memory";
}

async function redis(cmd: (string | number)[]): Promise<unknown> {
  const res = await fetch(url!, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify(cmd),
    cache: "no-store",
  });
  if (!res.ok) throw new Error(`Redis HTTP ${res.status}`);
  const json = (await res.json()) as { result?: unknown; error?: string };
  if (json.error) throw new Error(json.error);
  return json.result;
}

const TTL = 60 * 60 * 24 * 30;

export async function saveCampaign(c: Campaign) {
  mem.set(c.id, c);
  if (storeKind() === "redis") {
    try {
      await redis(["SET", `glowleaf:campaign:${c.id}`, JSON.stringify(c), "EX", TTL]);
      await redis(["ZADD", "glowleaf:campaigns", Date.parse(c.createdAt), c.id]);
      for (const i of c.invitations) {
        const key = `glowleaf:invites:${i.invite_id.toLowerCase()}`;
        await redis(["SADD", key, c.id]);
        await redis(["EXPIRE", key, TTL]);
      }
    } catch (e) {
      console.error("[store] redis save failed", e);
    }
  }
}

export async function loadCampaign(id: string): Promise<Campaign | null> {
  if (storeKind() === "redis") {
    try {
      const raw = (await redis(["GET", `glowleaf:campaign:${id}`])) as string | null;
      if (raw) return JSON.parse(raw) as Campaign;
    } catch (e) {
      console.error("[store] redis load failed", e);
    }
  }
  return mem.get(id) ?? null;
}

export async function listCampaigns(): Promise<Campaign[]> {
  if (storeKind() === "redis") {
    try {
      const ids = (await redis(["ZREVRANGE", "glowleaf:campaigns", 0, 49])) as string[];
      const out: Campaign[] = [];
      for (const id of ids) {
        const c = await loadCampaign(id);
        if (c) out.push(c);
      }
      return out;
    } catch (e) {
      console.error("[store] redis list failed", e);
    }
  }
  return Array.from(mem.values()).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

/**
 * Every campaign containing this invite id, newest first. Invite ids repeat across campaigns
 * (each roster usually starts at INV-001), so callers must also match the sender.
 */
export async function findCampaignsByInvite(inviteId: string): Promise<Campaign[]> {
  const key = inviteId.toLowerCase();
  const found = new Map<string, Campaign>();
  if (storeKind() === "redis") {
    try {
      const ids = ((await redis(["SMEMBERS", `glowleaf:invites:${key}`])) as string[]) ?? [];
      for (const id of ids) {
        const c = await loadCampaign(id);
        if (c) found.set(c.id, c);
      }
    } catch (e) {
      console.error("[store] redis lookup failed", e);
    }
  }
  for (const c of mem.values()) if (!found.has(c.id) && c.invitations.some((i) => i.invite_id.toLowerCase() === key)) found.set(c.id, c);
  return Array.from(found.values()).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

/* ---- live-send registry: which invitations have already been emailed ---- */
const g2 = globalThis as unknown as { __glowleafSent?: Set<string> };
const sentKeys = (g2.__glowleafSent ??= new Set<string>());

/**
 * Atomically claim invitation keys before sending. Returns the keys that were already claimed
 * (duplicates); when there are any, nothing is claimed. The in-memory check-and-add runs with
 * no await in between, so two simultaneous uploads in one instance cannot both pass; with Redis,
 * SADD's return value decides.
 */
export async function claimInvites(keys: string[]): Promise<string[]> {
  const dupes = keys.filter((k) => sentKeys.has(k));
  if (dupes.length) return dupes;
  keys.forEach((k) => sentKeys.add(k));
  if (storeKind() === "redis") {
    const added: string[] = [];
    const remoteDupes: string[] = [];
    try {
      for (const k of keys) {
        const r = Number(await redis(["SADD", "glowleaf:sent-invites", k]));
        if (r === 1) added.push(k);
        else remoteDupes.push(k);
      }
      if (remoteDupes.length) {
        for (const k of added) await redis(["SREM", "glowleaf:sent-invites", k]);
        keys.forEach((k) => sentKeys.delete(k));
        return remoteDupes;
      }
    } catch (e) {
      console.error("[store] redis claim failed", e);
    }
  }
  return [];
}

/* ---- connected Gmail account (sealed/encrypted string, see gmail.ts) ---- */
const g3 = globalThis as unknown as { __glowleafGmail?: string | null };

export async function saveGmailSeal(sealed: string | null) {
  g3.__glowleafGmail = sealed;
  if (storeKind() === "redis") {
    try {
      if (sealed) await redis(["SET", "glowleaf:gmail", sealed]);
      else await redis(["DEL", "glowleaf:gmail"]);
    } catch (e) {
      console.error("[store] redis gmail save failed", e);
    }
  }
}

export async function loadGmailSeal(): Promise<string | null> {
  if (storeKind() === "redis") {
    try {
      const v = (await redis(["GET", "glowleaf:gmail"])) as string | null;
      if (v) return v;
    } catch (e) {
      console.error("[store] redis gmail load failed", e);
    }
  }
  return g3.__glowleafGmail ?? null;
}
