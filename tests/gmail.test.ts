import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { POST as createCampaign } from "@/app/api/campaigns/route";
import { GET as callback } from "@/app/api/auth/google/callback/route";
import { POST as start } from "@/app/api/auth/google/start/route";
import { buildMime, openConnection, sealConnection } from "@/lib/gmail";

// Simulate the browser's httpOnly Gmail cookie (Next's cookies() needs a real request otherwise).
let cookieSeal: string | null = null;
vi.mock("next/headers", () => ({
  cookies: async () => ({ get: (name: string) => (name === "glowleaf_gmail" && cookieSeal ? { name, value: cookieSeal } : undefined) }),
}));
const connect = (email: string, refreshToken: string) => {
  cookieSeal = sealConnection({ refreshToken, email, connectedAt: "now" });
};
import type { Campaign } from "@/lib/types";

const BASE = "https://app.test";
const post = (url: string, body: unknown, headers: Record<string, string> = { "x-access-key": "live-key" }) =>
  new Request(BASE + url, { method: "POST", headers: { "content-type": "application/json", ...headers }, body: JSON.stringify(body) });
let n = 0;
const roster = (count = 2) => {
  const campaign = `Gmail Launch ${++n}`;
  return {
    mode: "live",
    workbook: {
      Creators: Array.from({ length: count }, (_, i) => ({ creator_id: `C${i}`, name: `Creator ${i}`, email: `c${i}@example.com`, niche: "Skincare", standard_fee: 10000, max_fee: 14000 })),
      Invitations: Array.from({ length: count }, (_, i) => ({ invite_id: `INV-00${i + 1}`, creator_id: `C${i}`, campaign, deliverables: "1 Reel", post_deadline: "2026-12-15", manager_email: "manager@example.com" })),
    },
  };
};
const idToken = (email: string) => `x.${Buffer.from(JSON.stringify({ email, email_verified: true })).toString("base64url")}.y`;

type Call = { url: string; body: string; headers: Record<string, string> };
let calls: Call[] = [];
function mockGoogle(handler: (c: Call) => Response) {
  calls = [];
  vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
    const c = { url: String(url), body: String(init?.body ?? ""), headers: (init?.headers ?? {}) as Record<string, string> };
    calls.push(c);
    return handler(c);
  });
}
const tokenOk = () => new Response(JSON.stringify({ access_token: "ya29.test", expires_in: 3600 }), { status: 200 });

beforeEach(() => {
  vi.stubEnv("GOOGLE_CLIENT_ID", "client.apps.googleusercontent.com");
  vi.stubEnv("GOOGLE_CLIENT_SECRET", "test-secret");
  vi.stubEnv("LIVE_ACCESS_KEY", "live-key");
  vi.stubEnv("EMAIL_PROVIDER", "");
  vi.stubEnv("RESEND_API_KEY", "");
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  cookieSeal = null;
});

describe("Gmail OAuth", () => {
  it("start needs no password and builds a send-only, offline consent URL", async () => {
    const res = await start(post("/api/auth/google/start", {}, {}));
    expect(res.status).toBe(200);
    const { url } = await res.json();
    const u = new URL(url);
    expect(u.origin + u.pathname).toBe("https://accounts.google.com/o/oauth2/v2/auth");
    expect(u.searchParams.get("scope")).toContain("https://www.googleapis.com/auth/gmail.send");
    expect(u.searchParams.get("scope")).not.toMatch(/gmail\.(readonly|modify)|mail\.google\.com/);
    expect(u.searchParams.get("access_type")).toBe("offline");
    expect(u.searchParams.get("redirect_uri")).toBe("https://app.test/api/auth/google/callback");
    expect(res.headers.get("set-cookie")).toContain(`glowleaf_oauth_state=${u.searchParams.get("state")}`);
  });

  it("callback rejects a state mismatch", async () => {
    const res = await callback(new NextRequest(`${BASE}/api/auth/google/callback?code=abc&state=evil`, { headers: { cookie: "glowleaf_oauth_state=good" } }));
    expect(res.headers.get("location")).toContain("gmail=error");
    expect(res.headers.get("set-cookie") ?? "").not.toContain("glowleaf_gmail=");
  });

  it("callback exchanges the code and stores an encrypted httpOnly cookie", async () => {
    mockGoogle(() => new Response(JSON.stringify({ refresh_token: "1//refresh", id_token: idToken("ayush@gmail.example"), scope: "openid email https://www.googleapis.com/auth/gmail.send" }), { status: 200 }));
    const res = await callback(new NextRequest(`${BASE}/api/auth/google/callback?code=abc&state=good`, { headers: { cookie: "glowleaf_oauth_state=good" } }));
    expect(res.headers.get("location")).toContain("gmail=connected");
    const setCookie = res.headers.get("set-cookie") ?? "";
    expect(setCookie).toMatch(/glowleaf_gmail=/);
    expect(setCookie.toLowerCase()).toContain("httponly");
    expect(setCookie).not.toContain("1//refresh"); // encrypted, never in clear text
    const sealed = decodeURIComponent(setCookie.match(/glowleaf_gmail=([^;]+)/)![1]);
    expect(openConnection(sealed)?.email).toBe("ayush@gmail.example");
    expect(calls[0].body).toContain("grant_type=authorization_code");
  });

  it("refuses a connection where the send permission was not granted", async () => {
    mockGoogle(() => new Response(JSON.stringify({ refresh_token: "1//r", id_token: idToken("a@gmail.example"), scope: "openid email" }), { status: 200 }));
    const res = await callback(new NextRequest(`${BASE}/api/auth/google/callback?code=abc&state=s`, { headers: { cookie: "glowleaf_oauth_state=s" } }));
    expect(new URL(res.headers.get("location")!).searchParams.get("reason")).toMatch(/Permission to send email was not granted/);
  });

  it("sealed tokens cannot be read or forged without the server secret", () => {
    const sealed = sealConnection({ refreshToken: "1//r", email: "a@gmail.example", connectedAt: "x" });
    expect(openConnection(sealed)?.refreshToken).toBe("1//r");
    expect(openConnection(sealed.slice(0, -4) + "AAAA")).toBeNull();
    vi.stubEnv("GOOGLE_CLIENT_SECRET", "other");
    expect(openConnection(sealed)).toBeNull();
  });
});

describe("Gmail sending", () => {
  it("sends every live email through the Gmail API from the connected address", async () => {
    connect("ayush@gmail.example", "1//refresh");
    mockGoogle((c) => (c.url.includes("oauth2") ? tokenOk() : new Response(JSON.stringify({ id: `gm_${calls.length}`, threadId: "t" }), { status: 200 })));
    const res = await createCampaign(post("/api/campaigns", roster(2)));
    const { campaign } = (await res.json()) as { campaign: Campaign };
    const sends = calls.filter((c) => c.url.includes("gmail.googleapis.com"));
    expect(sends).toHaveLength(2);
    expect(sends[0].url).toBe("https://gmail.googleapis.com/gmail/v1/users/me/messages/send");
    expect(sends[0].headers.Authorization).toBe("Bearer ya29.test");
    const raw = Buffer.from(JSON.parse(sends[0].body).raw, "base64url").toString("utf8");
    expect(raw).toContain("To: c0@example.com");
    expect(raw).toContain("From: Glowleaf Partnerships <ayush@gmail.example>");
    expect(raw).toMatch(/Subject: \[INV-001\]|Subject: =\?UTF-8\?B\?/);
    expect(raw).toContain("multipart/alternative");
    expect(calls.filter((c) => c.url.includes("oauth2"))).toHaveLength(1); // access token cached
    expect(campaign.messages.every((m) => m.delivery === "sent" && m.transport === "gmail" && m.providerId?.startsWith("gm_"))).toBe(true);
  });

  it("EMAIL_REDIRECT_TO=self delivers every test email to the connected Gmail itself", async () => {
    vi.stubEnv("EMAIL_REDIRECT_TO", "self");
    connect("owner@gmail.example", "1//self");
    mockGoogle((c) => (c.url.includes("oauth2") ? tokenOk() : new Response(JSON.stringify({ id: "gm_self" }), { status: 200 })));
    const res = await createCampaign(post("/api/campaigns", roster(1)));
    const { campaign } = (await res.json()) as { campaign: Campaign };
    const raw = Buffer.from(JSON.parse(calls.find((c) => c.url.includes("gmail.googleapis.com"))!.body).raw, "base64url").toString("utf8");
    expect(raw).toContain("To: owner@gmail.example");
    expect(campaign.messages[0].to).toBe("c0@example.com");
    expect(campaign.messages[0].deliveredTo).toBe("owner@gmail.example");
  });

  it("refuses a live send from a browser that has not connected Gmail (nothing is sent)", async () => {
    mockGoogle(() => tokenOk());
    const res = await createCampaign(post("/api/campaigns", roster(1), {}));
    expect(res.status).toBe(403);
    expect((await res.json()).error).toMatch(/Connect your Gmail first/);
    expect(calls).toHaveLength(0);
  });

  it("needs no access key once Gmail is connected, and sends straight to the creator's own address", async () => {
    connect("owner@gmail.example", "1//direct");
    mockGoogle((c) => (c.url.includes("oauth2") ? tokenOk() : new Response(JSON.stringify({ id: "gm_direct" }), { status: 200 })));
    const res = await createCampaign(post("/api/campaigns", roster(1), {}));
    expect(res.status).toBe(201);
    const raw = Buffer.from(JSON.parse(calls.find((c) => c.url.includes("gmail.googleapis.com"))!.body).raw, "base64url").toString("utf8");
    expect(raw).toContain("To: c0@example.com");
    expect(raw).toContain("From: Glowleaf Partnerships <owner@gmail.example>");
  });

  it("asks to reconnect when Google revoked or expired the token", async () => {
    connect("a@gmail.example", "1//expired");
    mockGoogle(() => new Response(JSON.stringify({ error: "invalid_grant", error_description: "Token has been expired or revoked." }), { status: 400 }));
    const res = await createCampaign(post("/api/campaigns", roster(1)));
    const { campaign } = (await res.json()) as { campaign: Campaign };
    expect(campaign.messages[0].delivery).toBe("failed");
    expect(campaign.messages[0].error).toMatch(/Connect Gmail again/);
  });

  it("does not auto-retry a Gmail server error (it might already have been sent)", async () => {
    connect("a@gmail.example", "1//r2");
    mockGoogle((c) => (c.url.includes("oauth2") ? tokenOk() : new Response(JSON.stringify({ error: { message: "Backend Error" } }), { status: 500 })));
    const res = await createCampaign(post("/api/campaigns", roster(1)));
    const { campaign } = (await res.json()) as { campaign: Campaign };
    expect(calls.filter((c) => c.url.includes("gmail.googleapis.com"))).toHaveLength(1);
    expect(campaign.messages[0].error).toMatch(/HTTP 500\): Backend Error/);
  });

  it("demo mode still never sends", async () => {
    connect("a@gmail.example", "1//r3");
    mockGoogle(() => tokenOk());
    const res = await createCampaign(post("/api/campaigns", { ...roster(2), mode: "demo" }, {}));
    expect(((await res.json()) as { campaign: Campaign }).campaign.messages.every((m) => m.delivery === "simulated")).toBe(true);
    expect(calls).toHaveLength(0);
  });
});

describe("MIME", () => {
  it("encodes non-ASCII subjects and blocks header injection", () => {
    const mime = buildMime({ from: "Glowleaf <a@gmail.example>", to: "x@example.com\r\nBcc: evil@example.com", subject: "[INV-001] We can do ₹15,000", text: "₹15,000", html: "<b>₹15,000</b>", messageId: "m1@glowleaf.app" });
    expect(mime).toContain("Subject: =?UTF-8?B?");
    expect(mime).not.toMatch(/\r\nBcc:/);
    const parts = mime.split(/\r\n\r\n/);
    expect(Buffer.from(parts[2].split("--")[0].replace(/\r\n/g, ""), "base64").toString("utf8")).toBe("₹15,000");
  });
});
