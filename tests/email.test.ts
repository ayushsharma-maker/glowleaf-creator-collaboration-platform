import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { POST as createCampaign } from "@/app/api/campaigns/route";
import { POST as retry } from "@/app/api/campaigns/[id]/retry/route";
import { POST as replies } from "@/app/api/campaigns/[id]/replies/route";
import { renderEmailHtml } from "@/lib/email-html";
import type { Campaign } from "@/lib/types";

const BASE = "http://test.local";
const KEY = { "x-access-key": "live-key" };
const post = (url: string, body: unknown, headers: Record<string, string> = KEY) =>
  new Request(BASE + url, { method: "POST", headers: { "content-type": "application/json", ...headers }, body: JSON.stringify(body) });
const ctx = (params: Record<string, string>) => ({ params: Promise.resolve(params) }) as never;
let n = 0;
const roster = (count = 2) => {
  const campaign = `Glow Serum Launch ${++n}`;
  return {
    workbook: {
      Creators: Array.from({ length: count }, (_, i) => ({ creator_id: `C${i}`, name: `Creator ${i}`, email: `c${i}@example.com`, niche: "Skincare", standard_fee: 10000, max_fee: 14000 })),
      Invitations: Array.from({ length: count }, (_, i) => ({ invite_id: `INV-00${i + 1}`, creator_id: `C${i}`, campaign, deliverables: "1 Reel and 2 Stories", post_deadline: "2026-12-15", manager_email: "manager@example.com" })),
    },
  };
};

type Call = { url: string; headers: Record<string, string>; body: { to: string[]; from: string; subject: string; html: string; text: string }; t: number };
let calls: Call[] = [];
function mockResend(responder: (call: Call, i: number) => Response) {
  calls = [];
  vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
    const call: Call = { url, headers: init.headers as Record<string, string>, body: JSON.parse(String(init.body)), t: Date.now() };
    calls.push(call);
    return responder(call, calls.length - 1);
  });
}
const ok = () => new Response(JSON.stringify({ id: `re_${Math.random().toString(36).slice(2)}` }), { status: 200 });

beforeEach(() => {
  vi.stubEnv("RESEND_API_KEY", "re_test_key");
  vi.stubEnv("VERIFIED_SENDER_EMAIL", "outreach@glowleaf.test");
  vi.stubEnv("LIVE_ACCESS_KEY", "live-key");
  vi.stubEnv("EMAIL_PROVIDER", "");
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("Resend live email", () => {
  it("sends real email with the right headers, one at a time, and records the provider id", async () => {
    mockResend(ok);
    const res = await createCampaign(post("/api/campaigns", { ...roster(3), mode: "live" }));
    expect(res.status).toBe(201);
    const { campaign } = (await res.json()) as { campaign: Campaign };
    expect(calls).toHaveLength(3);
    const c0 = calls[0];
    expect(c0.url).toBe("https://api.resend.com/emails");
    expect(c0.headers.Authorization).toBe("Bearer re_test_key");
    expect(c0.headers["User-Agent"]).toMatch(/glowleaf/);
    expect(new Set(calls.map((c) => c.headers["Idempotency-Key"])).size).toBe(3);
    expect(c0.body.from).toBe("Glowleaf Partnerships <outreach@glowleaf.test>");
    expect(c0.body.to).toEqual(["c0@example.com"]);
    expect(c0.body.subject.startsWith("[INV-001]")).toBe(true);
    expect(c0.body.html).toContain("glowleaf");
    expect(c0.body.text).toContain("₹10,000");
    expect(calls[2].t - calls[0].t).toBeGreaterThanOrEqual(250); // spaced, not a burst
    expect(campaign.messages.every((m) => m.delivery === "sent" && m.providerId?.startsWith("re_"))).toBe(true);
  });

  it("redirects every email to the test inbox when EMAIL_REDIRECT_TO is set", async () => {
    vi.stubEnv("EMAIL_REDIRECT_TO", "me@test-inbox.example");
    mockResend(ok);
    const res = await createCampaign(post("/api/campaigns", { ...roster(2), mode: "live" }));
    const { campaign } = (await res.json()) as { campaign: Campaign };
    expect(calls.map((c) => c.body.to[0])).toEqual(["me@test-inbox.example", "me@test-inbox.example"]);
    expect(calls[0].body.text).toContain("TEST DELIVERY");
    expect(calls[0].body.html).toContain("TEST DELIVERY");
    expect(campaign.messages[0].to).toBe("c0@example.com");
    expect(campaign.messages[0].deliveredTo).toBe("me@test-inbox.example");
  });

  it("never marks an email sent without a provider id, and shows the provider's error", async () => {
    mockResend((_c, i) =>
      i === 0
        ? new Response(JSON.stringify({}), { status: 200 })
        : new Response(JSON.stringify({ statusCode: 403, name: "validation_error", message: "You can only send testing emails to your own email address" }), { status: 403 }),
    );
    const res = await createCampaign(post("/api/campaigns", { ...roster(2), mode: "live" }));
    const data = (await res.json()) as { campaign: Campaign; emailsFailed: number };
    expect(data.emailsFailed).toBe(2);
    const [a, b] = data.campaign.messages;
    expect(a.delivery).toBe("failed");
    expect(a.error).toMatch(/without a message id/);
    expect(b.delivery).toBe("failed");
    expect(b.error).toMatch(/only send testing emails/);
    expect(data.campaign.events.filter((e) => e.type === "email_failed")).toHaveLength(2);
    expect(data.campaign.events.some((e) => e.type === "email_sent")).toBe(false);

    // Retry later succeeds, reusing the same idempotency keys (no double send at the provider).
    const firstKeys = calls.map((c) => c.headers["Idempotency-Key"]);
    mockResend(ok);
    const r = await retry(post(`/api/campaigns/${data.campaign.id}/retry`, {}), ctx({ id: data.campaign.id }));
    const after = (await r.json()) as { campaign: Campaign; result: { retried: number; stillFailing: number } };
    expect(after.result).toEqual({ retried: 2, stillFailing: 0 });
    expect(calls.map((c) => c.headers["Idempotency-Key"])).toEqual(firstKeys);
    expect(after.campaign.messages.every((m) => m.delivery === "sent")).toBe(true);
  });

  it("retries a rate-limited request with the same idempotency key", async () => {
    mockResend((_c, i) => (i === 0 ? new Response(JSON.stringify({ name: "rate_limit_exceeded", message: "Too many requests" }), { status: 429, headers: { "retry-after": "0" } }) : ok()));
    const res = await createCampaign(post("/api/campaigns", { ...roster(1), mode: "live" }));
    const { campaign } = (await res.json()) as { campaign: Campaign };
    expect(calls).toHaveLength(2);
    expect(calls[0].headers["Idempotency-Key"]).toBe(calls[1].headers["Idempotency-Key"]);
    expect(campaign.messages[0].delivery).toBe("sent");
  });

  it("refuses to send the same live roster twice", async () => {
    mockResend(ok);
    const r = roster(2);
    expect((await createCampaign(post("/api/campaigns", { ...r, mode: "live" }))).status).toBe(201);
    const again = await createCampaign(post("/api/campaigns", { ...r, mode: "live" }));
    expect(again.status).toBe(409);
    expect((await again.json()).error).toMatch(/already emailed/);
    expect(calls).toHaveLength(2); // no extra emails
    // The browser's own record of sent invitations is honoured too (serverless without KV).
    const r2 = roster(1);
    const key = `c0@example.com|${r2.workbook.Invitations[0].campaign}|INV-001`.toLowerCase();
    expect((await createCampaign(post("/api/campaigns", { ...r2, mode: "live", knownKeys: [key] }))).status).toBe(409);
    // A deliberate re-send is possible only when asked for explicitly.
    expect((await createCampaign(post("/api/campaigns", { ...r, mode: "live", allowDuplicates: true }))).status).toBe(201);
  });

  it("demo mode and EMAIL_PROVIDER=simulated never contact Resend", async () => {
    mockResend(ok);
    const demo = await createCampaign(post("/api/campaigns", { ...roster(2), mode: "demo" }, {}));
    expect(((await demo.json()) as { campaign: Campaign }).campaign.messages.every((m) => m.delivery === "simulated")).toBe(true);
    vi.stubEnv("EMAIL_PROVIDER", "simulated");
    const live = await createCampaign(post("/api/campaigns", { ...roster(2), mode: "live" }));
    expect(((await live.json()) as { campaign: Campaign }).campaign.messages.every((m) => m.delivery === "simulated")).toBe(true);
    expect(calls).toHaveLength(0);
  });

  it("negotiation emails on a live campaign go through Resend too", async () => {
    mockResend(ok);
    const res = await createCampaign(post("/api/campaigns", { ...roster(1), mode: "live" }));
    const { campaign } = (await res.json()) as { campaign: Campaign };
    const r = await replies(post(`/api/campaigns/${campaign.id}/replies`, { inviteId: "INV-001", text: "My fee is 18k, I cannot go below that." }), ctx({ id: campaign.id }));
    const after = ((await r.json()) as { campaign: Campaign }).campaign;
    const counter = after.messages.find((m) => m.kind === "counteroffer")!;
    expect(counter.delivery).toBe("sent");
    expect(calls.at(-1)!.body.subject).toMatch(/^\[INV-001\] Our best offer/);
    expect(calls.at(-1)!.body.html).toContain("Our best offer");
  });
});

describe("branded HTML", () => {
  it("renders the brief as a detail card, escapes content and adds an unsubscribe footer", () => {
    const html = renderEmailHtml("invitation", "[INV-001] Collaboration invite: Glow <Serum>", "Hi Riya,\n\nWe love your work.\n\nCampaign: Glow <Serum>\nDeliverables: 1 Reel\nPosting deadline: 2026-12-15\nFee: ₹10,000\n\nReply yes.\n\nWarm regards,\nGlowleaf Partnerships\nGlowleaf Skincare");
    expect(html).toContain("Glow &lt;Serum&gt;");
    expect(html).not.toContain("<Serum>");
    expect(html).toContain("Posting deadline");
    expect(html).toMatch(/unsubscribe/);
    expect(html).toContain("Collaboration invite");
  });
  it("renders the manager summary as one row per invitation", () => {
    const html = renderEmailHtml("summary", "Creator outreach summary", "INV-001 | CONFIRMED | 12000\nINV-002 | DECLINED | -");
    expect(html).toContain("INV-001 | CONFIRMED | 12000");
    expect(html).toContain("INV-002 | DECLINED | -");
    expect(html).not.toMatch(/unsubscribe/);
  });
});
