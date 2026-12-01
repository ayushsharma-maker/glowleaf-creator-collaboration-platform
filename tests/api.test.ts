import { readFileSync } from "node:fs";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { POST as createCampaign } from "@/app/api/campaigns/route";
import { POST as inbound } from "@/app/api/inbound/route";
import { POST as replies } from "@/app/api/campaigns/[id]/replies/route";
import { POST as simulate } from "@/app/api/simulate/route";
import type { Campaign } from "@/lib/types";

const BASE = "http://test.local";
const post = (url: string, body: unknown, headers: Record<string, string> = {}) =>
  new Request(BASE + url, { method: "POST", headers: { "content-type": "application/json", ...headers }, body: JSON.stringify(body) });
const ctx = (params: Record<string, string>) => ({ params: Promise.resolve(params) }) as never;

const creator = (id: string, email: string) => ({ creator_id: id, name: "Riya Kapoor", email, niche: "Skincare", standard_fee: 10000, max_fee: 14000 });
const invite = (inv: string, cid: string, campaign = "Glow Serum Launch") => ({
  invite_id: inv,
  creator_id: cid,
  campaign,
  deliverables: "1 Reel and 2 Stories",
  post_deadline: "2026-12-15",
  manager_email: "manager@example.com",
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("HTTP API", () => {
  it("accepts the official Excel template and sends one invitation", async () => {
    const buf = readFileSync(path.join(import.meta.dirname, "fixtures/Glowleaf_Input_Template.xlsx"));
    const fd = new FormData();
    fd.append("file", new Blob([buf]), "template.xlsx");
    fd.append("mode", "demo");
    const res = await createCampaign(new Request(BASE + "/api/campaigns", { method: "POST", body: fd }));
    expect(res.status).toBe(201);
    const { campaign } = (await res.json()) as { campaign: Campaign };
    const out = campaign.messages.filter((m) => m.direction === "outbound");
    expect(out).toHaveLength(1);
    expect(out[0].subject.startsWith("[INV-001]")).toBe(true);
    expect(out[0].body).toContain("₹10,000");
    expect(out[0].delivery).toBe("simulated");
  });

  it("rejects an invalid workbook with 422 and zero emails", async () => {
    const res = await createCampaign(post("/api/campaigns", { workbook: { Creators: [creator("C001", "")], Invitations: [invite("INV-001", "C404")] } }));
    expect(res.status).toBe(422);
    const data = await res.json();
    expect(data.emailsSent).toBe(0);
    expect(data.errors.length).toBeGreaterThanOrEqual(2);
  });

  it("routes an inbound reply to the right campaign when invite ids repeat", async () => {
    const a = await createCampaign(post("/api/campaigns", { workbook: { Creators: [creator("C001", "riya.route@example.com")], Invitations: [invite("INV-001", "C001", "A")] } }));
    const aId = ((await a.json()) as { campaign: Campaign }).campaign.id;
    await new Promise((r) => setTimeout(r, 5));
    await createCampaign(post("/api/campaigns", { workbook: { Creators: [creator("C001", "dev.route@example.com")], Invitations: [invite("INV-001", "C001", "B")] } }));
    const res = await inbound(post("/api/inbound", { from: "Riya <riya.route@example.com>", subject: "Re: [INV-001] Collaboration invite", text: "Sounds good, happy to do it!\n\nOn Mon, Glowleaf wrote:\n> Fee" }));
    const data = await res.json();
    expect(res.status).toBe(200);
    expect(data.campaignId).toBe(aId);
    expect(data.outcome.status).toBe("CONFIRMED");
    const spoof = await inbound(post("/api/inbound", { from: "stranger@evil.example", subject: "Re: [INV-001]", text: "yes" }));
    expect(spoof.status).toBe(403);
  });

  it("locks live mode, inbound and snapshots when real email is enabled", async () => {
    vi.stubEnv("EMAIL_PROVIDER", "resend");
    vi.stubEnv("RESEND_API_KEY", "test-key");
    vi.stubEnv("EMAIL_FROM", "Glowleaf <p@glowleaf.test>");
    const sent: string[] = [];
    vi.stubGlobal("fetch", async (_u: string, init: RequestInit) => {
      sent.push(JSON.parse(String(init.body)).to[0]);
      return new Response(JSON.stringify({ id: "re_123" }), { status: 200 });
    });
    const wb = { workbook: { Creators: [creator("C001", "riya.live@example.com")], Invitations: [invite("INV-001", "C001")] } };

    // no LIVE_ACCESS_KEY configured -> live email disabled
    expect((await createCampaign(post("/api/campaigns", { ...wb, mode: "live" }))).status).toBe(403);
    vi.stubEnv("LIVE_ACCESS_KEY", "s3cret");
    expect((await createCampaign(post("/api/campaigns", { ...wb, mode: "live" }))).status).toBe(403);
    expect((await createCampaign(post("/api/campaigns", { ...wb, mode: "live" }, { "x-access-key": "wrong" }))).status).toBe(403);
    const ok = await createCampaign(post("/api/campaigns", { ...wb, mode: "live" }, { "x-access-key": "s3cret" }));
    expect(ok.status).toBe(201);
    const live = ((await ok.json()) as { campaign: Campaign }).campaign;
    expect(live.messages[0].delivery).toBe("sent");
    expect(sent).toEqual(["riya.live@example.com"]);

    // demo mode still never sends real email
    const demo = await createCampaign(post("/api/campaigns", { ...wb, mode: "demo" }));
    expect(((await demo.json()) as { campaign: Campaign }).campaign.messages[0].delivery).toBe("simulated");
    expect(sent).toHaveLength(1);

    // a forged live snapshot cannot be used to email arbitrary people
    const forged = structuredClone(live);
    forged.id = "cmp_forged";
    forged.invitations[0].creator.email = "victim@elsewhere.example";
    forged.invitations[0].creator.max_fee = 10_000_000;
    const r = await replies(post("/api/campaigns/cmp_forged/replies", { inviteId: "INV-001", text: "I want 5000000", snapshot: forged }, { "x-access-key": "s3cret" }), ctx({ id: "cmp_forged" }));
    expect(r.status).toBe(404);
    expect(sent).toHaveLength(1);

    // manual replies on a live campaign need the key
    expect((await replies(post(`/api/campaigns/${live.id}/replies`, { inviteId: "INV-001", text: "yes" }), ctx({ id: live.id }))).status).toBe(403);

    // inbound needs INBOUND_SECRET once real email is on
    expect((await inbound(post("/api/inbound", { from: "riya.live@example.com", subject: "[INV-001]", text: "yes" }))).status).toBe(503);
    vi.stubEnv("INBOUND_SECRET", "hook");
    expect((await inbound(post("/api/inbound", { from: "riya.live@example.com", subject: "[INV-001]", text: "yes" }, { "x-inbound-secret": "nope" }))).status).toBe(401);
    const good = await inbound(post("/api/inbound", { from: "riya.live@example.com", subject: "Re: [INV-001] invite", text: "Yes, happy to!" }, { "x-inbound-secret": "hook" }));
    expect((await good.json()).outcome.status).toBe("CONFIRMED");
  });

  it("POST /api/simulate reproduces the case's summary example", async () => {
    const res = await simulate(
      post("/api/simulate", {
        reader: "rules",
        workbook: {
          Creators: [creator("C1", "a@example.com"), creator("C2", "b@example.com"), creator("C3", "c@example.com"), { ...creator("C4", "d@example.com"), standard_fee: 15000, max_fee: 20000 }],
          Invitations: [invite("INV-001", "C1"), invite("INV-002", "C2"), invite("INV-003", "C3"), invite("INV-004", "C4")],
        },
        replies: { "INV-001": ["Can you do 12,000 instead?", "Yes, deal."], "INV-002": ["Sorry, I don't think this works for me."], "INV-004": ["Yes, but I want exclusivity for 3 months."] },
      }),
    );
    const data = await res.json();
    expect(data.summary.text).toBe("INV-001 | CONFIRMED | 12000\nINV-002 | DECLINED | -\nINV-003 | NO_RESPONSE | -\nINV-004 | ESCALATED | -");
    const subjects = data.emails.filter((e: { kind: string }) => ["escalation", "summary"].includes(e.kind)).map((e: { subject: string }) => e.subject);
    expect(subjects).toEqual(["ESCALATION [INV-004]", "Creator outreach summary"]);
  });
});
