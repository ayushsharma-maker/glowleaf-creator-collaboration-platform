# Glowleaf: AI creator outreach

MESA School of Business · AI mid-term build · Glowleaf Skincare case.

Upload the campaign workbook. The app validates it, invites every creator at their standard fee, reads replies with AI, negotiates **within the approved maximum using deterministic code**, escalates exclusivity / ad-rights requests to the brand manager, sends one reminder before marking NO_RESPONSE, and emails one `Creator outreach summary`.

**Live demo:** https://glowleaf-creator-collaboration-plat.vercel.app · No login needed. Open the app and click **Load sample campaign**.

## Run locally

```bash
npm install
cp .env.example .env.local   # optional: everything works without any keys
npm run dev                   # http://localhost:3000
npm test                      # 46 tests: rules, reader, API routes (no AI, no network)
```

## What's in it

| Area | Where |
| --- | --- |
| Landing page + live negotiation playground | `/` |
| Dashboard, upload, guided demo, invitations table | `/app` |
| Creator profiles, search, status filters, negotiation history | `/app/creators` |
| Inbox: every email, simulated vs sent, AI reading per reply | `/app/inbox` |
| Human approval centre (escalations) | `/app/approvals` |
| Summary (TXT/CSV), fee analytics, AI activity timeline | `/app/insights` |
| In-browser test lab (runs the rule suite on the server) | `/app/tests` |
| API reference | `/docs` |

Architecture:

- `src/lib/workbook.ts`: Excel parsing + validation (nothing is sent if anything is wrong)
- `src/lib/engine.ts`: the negotiation state machine; every business rule, pure and deterministic
- `src/lib/classifier.ts`: Claude reads replies into validated JSON (intent, fee, special requests). It never sees `max_fee` and never decides outcomes
- `src/lib/classifier-rules.ts`: deterministic fallback reader used when no API key is set
- `src/lib/email.ts`: provider abstraction (simulated / Resend / SMTP)
- `src/lib/store.ts`: in-memory store, or Redis (Vercel KV / Upstash) when configured
- `src/lib/classifier-guard.ts`: checks every AI reading (fees need digits; opt-outs and special requests can't be dropped)
- `src/lib/scenarios.ts`: the 26 rule scenarios, shared by `npm test` and `/app/tests`
- `tests/api.test.ts`: calls the real route handlers (official template, invalid files, inbound routing, live-mode lockdown, `/api/simulate`)

## Business rules implemented

- Opening offer is always `standard_fee`; `max_fee` is never revealed.
- A requested fee ≤ `max_fee` is agreed exactly. Above it: one counteroffer at exactly `max_fee`; insisting again gets a polite no.
- CONFIRMED only on a clear yes to a specific fee. A firm "I'll do it for 12k" confirms; a request like "Can you do 12k?" is agreed and the creator is asked to confirm; a plain "yes" accepts the fee currently on the table.
- Unclear reply: one clarification; still unclear → DECLINED.
- Exclusivity / paid-ad / content-reuse requests not covered by the deliverables → ESCALATED, one `ESCALATION [INV-xxx]` email per invitation, creator gets a neutral holding note. Manager decides in the approval centre.
- No reply: one reminder after `REMINDER_AFTER_MINUTES`, then NO_RESPONSE after `NO_RESPONSE_AFTER_MINUTES` (default 30 + 60 = 90 min, inside the 2-hour target).
- Unsubscribe: opt-out recorded, DECLINED, the engine refuses to queue any further email to that creator.
- Subjects: `[INV-001] …`, `ESCALATION [INV-004]`, `Creator outreach summary`. The summary body is exactly one `INV-001 | CONFIRMED | 12000` line per invitation (per manager, if a workbook has several managers).
- Validation rejects: missing sheets/columns, unknown creator, missing/invalid creator or manager email, empty required fields, invalid fees or `max_fee < standard_fee`, duplicate IDs, the same creator invited twice to one campaign.

## Test the full workflow

1. `/app` → **Load sample campaign** → **Auto-play** the guided script (15 steps, every rule). Or click any invitation row and type your own creator reply.
2. Download the **broken workbook** on `/app` and upload it: you get row-level errors and zero emails.
3. `/app/tests` → **Run all tests**.
4. API: see `/docs`; the one-call end-to-end test is `POST /api/simulate`.

## Environment variables

See `.env.example`. All optional:

- `ANTHROPIC_API_KEY` (+ `ANTHROPIC_MODEL`, default `claude-opus-5-5`): enables Claude for reading replies. Without it the rule-based reader is used and the UI says so.
- `EMAIL_PROVIDER=resend` + `RESEND_API_KEY` + `EMAIL_FROM`, or `EMAIL_PROVIDER=smtp` + `SMTP_*` + `EMAIL_FROM`: real sending for **live** campaigns. Demo campaigns are always simulated. `EMAIL_REDIRECT_TO` routes all real mail to one test inbox.
- `KV_REST_API_URL` / `KV_REST_API_TOKEN` (or `UPSTASH_REDIS_REST_URL` / `_TOKEN`): persistent storage. Required for real inbound replies on Vercel; without it the browser keeps the campaign and sends a snapshot with each request.
- `LIVE_ACCESS_KEY`: required for live mode once a real provider is configured (entered in the upload panel). Without it nobody can make the deployment send real email.
- `INBOUND_SECRET`: mandatory with a real provider; append `?secret=…` to the inbound webhook URL.
- `CRON_SECRET`, `APP_URL`, `REMINDER_AFTER_MINUTES`, `NO_RESPONSE_AFTER_MINUTES`.

## Security notes

- Demo campaigns can never send real email, whatever the configuration.
- Browser "snapshots" (used when there is no KV store) are only trusted for demo campaigns, or when email is simulated.
- Inbound replies are matched by `[INV-xxx]` **and** the sender's address, so repeated invite ids across campaigns route correctly.
- The Excel parser is SheetJS 0.20.3 from the official SheetJS CDN (the npm 0.18.5 build has known vulnerabilities).

## Demo mode and limitations

- **Emails in demo mode are simulated.** They are recorded and shown in the Inbox, labelled "Simulated · not sent", and never leave the app. Nothing is ever presented as sent unless a provider accepted it.
- **Without `ANTHROPIC_API_KEY`** replies are read by the built-in rule-based reader; the header and Overview say so. With a key, Claude reads replies; business rules are always enforced in code.
- **Campaigns live in the visitor's browser** (plus server memory). Each visitor sees only campaigns they create. A KV/Upstash store is needed for real inbound email on Vercel.
- **Reminder timers** run while the app is open, on "Check timers now", or when `/api/cron` is called; for unattended live campaigns use an external 5-minute scheduler.
- **Out of scope for the case:** creator marketplace/discovery and creator-initiated applications. Glowleaf invites creators from its own roster.

## Deploy to Vercel

1. Push this folder to a public GitHub repo.
2. vercel.com → **Add New Project** → import the repo (framework auto-detected as Next.js, no settings needed).
3. Optionally add the env vars above, then **Deploy**. No login wall; API keys stay server-side.

For real email end to end: verify a domain in Resend, set the email vars, add a KV/Upstash store, point your inbound email webhook to `https://<app>/api/inbound` (subject must keep the `[INV-xxx]` tag), set `LIVE_ACCESS_KEY` and `INBOUND_SECRET`, and call `GET /api/cron?secret=$CRON_SECRET` every 5 minutes from an external scheduler (e.g. cron-job.org; Vercel's free cron runs only daily) so reminders and NO_RESPONSE fire within the 2-hour target even when nobody has the app open.
