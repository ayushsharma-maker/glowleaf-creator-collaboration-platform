# Glowleaf: AI creator outreach

MESA School of Business · AI mid-term build · Glowleaf Skincare case.

Upload the campaign workbook. The app validates it, invites every creator at their standard fee, reads replies with AI, negotiates **within the approved maximum using deterministic code**, escalates exclusivity / ad-rights requests to the brand manager, sends one reminder before marking NO_RESPONSE, and emails one `Creator outreach summary`.

**Live demo:** https://glowleaf-creator-collaboration-plat.vercel.app · No login needed. Open the app and click **Load sample campaign**.

## Run locally

```bash
npm install
cp .env.example .env.local   # optional: everything works without any keys
npm run dev                   # http://localhost:3000
npm test                      # 66 tests: rules, reader, API routes, Gmail + Resend sending (no AI, no network)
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
- `RESEND_API_KEY` + `VERIFIED_SENDER_EMAIL` (+ optional `SENDER_NAME`): real sending through Resend for **live** campaigns (see "Real email with Resend"). Demo campaigns are always simulated. `EMAIL_REDIRECT_TO` routes all real mail to one test inbox. `EMAIL_PROVIDER=smtp` + `SMTP_*` is an alternative.
- `KV_REST_API_URL` / `KV_REST_API_TOKEN` (or `UPSTASH_REDIS_REST_URL` / `_TOKEN`): persistent storage. Required for real inbound replies on Vercel; without it the browser keeps the campaign and sends a snapshot with each request.
- `LIVE_ACCESS_KEY`: required for live mode once a real provider is configured (entered in the upload panel). Without it nobody can make the deployment send real email.
- `INBOUND_SECRET`: mandatory with a real provider; append `?secret=…` to the inbound webhook URL.
- `CRON_SECRET`, `APP_URL`, `REMINDER_AFTER_MINUTES`, `NO_RESPONSE_AFTER_MINUTES`.

## Security notes

- Demo campaigns can never send real email, whatever the configuration.
- Never commit Google's downloaded `client_secret_*.json`; put its values in Vercel environment variables instead.
- Browser "snapshots" (used when there is no KV store) are only trusted for demo campaigns, or when email is simulated.
- Inbound replies are matched by `[INV-xxx]` **and** the sender's address, so repeated invite ids across campaigns route correctly.
- The Excel parser is SheetJS 0.20.3 from the official SheetJS CDN (the npm 0.18.5 build has known vulnerabilities).

## Demo mode and limitations

- **Emails in demo mode are simulated.** They are recorded and shown in the Inbox, labelled "Simulated · not sent", and never leave the app. Nothing is ever presented as sent unless a provider accepted it.
- **Without `ANTHROPIC_API_KEY`** replies are read by the built-in rule-based reader; the header and Overview say so. With a key, Claude reads replies; business rules are always enforced in code.
- **Campaigns live in the visitor's browser** (plus server memory). Each visitor sees only campaigns they create. A KV/Upstash store is needed for real inbound email on Vercel.
- **Reminder timers** run while the app is open, on "Check timers now", or when `/api/cron` is called; for unattended live campaigns use an external 5-minute scheduler.
- **Out of scope for the case:** creator marketplace/discovery and creator-initiated applications. Glowleaf invites creators from its own roster.

## Real email with Gmail (send to any address, no domain needed)

Live campaigns can send from your own Gmail account through Google's Gmail API. You connect once with **Connect Gmail**; GlowLeaf asks only for permission to *send* email (`gmail.send`) and can't read your mailbox. Sent emails appear in your Gmail *Sent* folder.

### One-time Google Cloud setup
1. [console.cloud.google.com](https://console.cloud.google.com) → select your project → *APIs & Services* → *Library* → enable **Gmail API**.
2. *OAuth consent screen* (Google Auth Platform): user type **External**, app name "GlowLeaf", your email as support and developer contact. Under *Data access* add the scope `https://www.googleapis.com/auth/gmail.send`. Under *Audience* add your Gmail address as a **Test user**.
3. *Credentials* → your OAuth client (type **Web application**) → *Authorized redirect URIs* → add
   `https://glowleaf-creator-collaboration-plat.vercel.app/api/auth/google/callback`
   (and `http://localhost:3000/api/auth/google/callback` for local testing).

### Vercel environment variables (Production)
- `GOOGLE_CLIENT_ID` = the client ID (ends in `.apps.googleusercontent.com`)
- `GOOGLE_CLIENT_SECRET` = the client secret, marked **Sensitive**
- `LIVE_ACCESS_KEY` = only needed for Resend/SMTP. With Gmail there is no password: the browser where you clicked Connect Gmail is the only place that can send from it
- `INBOUND_SECRET` = another random string (Sensitive)
- `EMAIL_REDIRECT_TO` = `self` for the first test: every email goes to the connected Gmail itself, marked TEST DELIVERY (or set a specific address). Remove it later to email creators

Then redeploy, open **Campaigns → Live email**, click **Connect Gmail** and approve. Upload a roster and each creator receives the email directly at the address in the Excel file. Google shows an "unverified app" warning while the app is in Testing; click *Continue* (it is your own app).

### How it behaves
- The refresh token is encrypted (AES-256-GCM) into an httpOnly cookie in your browser only. That cookie is the permission to send: other visitors cannot send from your Gmail (if they connect, they send from their own). It never reaches client-side JavaScript, the server's storage or GitHub. **Disconnect** revokes it at Google.
- Because the connection lives in your browser, reminders and replies are processed while GlowLeaf is open in that browser (it checks timers every minute).
- An email counts as **Sent** only when Gmail returns a message id; otherwise it is **Failed** with Google's reason, the Overview banner and a Retry button. Gmail server errors are not retried automatically because Gmail may already have sent the email; check *Sent* before pressing Retry.
- Limits: while the OAuth app is in **Testing**, Google expires the connection after **7 days** (the app then asks you to reconnect), and only listed test users can connect. Gmail sends up to about **500 emails/day** (personal) or **2,000/day** (Workspace).
- If both Gmail and Resend are configured, Gmail is used unless `EMAIL_PROVIDER=resend`.

## Real email with Resend

What happens in live mode:

- Every email is sent through Resend's API (`POST https://api.resend.com/emails`) from the server only; the key never reaches the browser or GitHub.
- Each email is branded HTML plus a plain-text version (invitation, fee offer, counteroffer, confirmation, reminder, clarification, escalation and summary). Use **Preview email design** on any email in the Inbox to see it.
- Emails go out one at a time (under Resend's 10 requests/second limit). Rate limits and server errors are retried with the **same `Idempotency-Key`**, so Resend delivers each email at most once.
- An email is shown as **Sent** only when Resend accepted it and returned a message id (shown in the Inbox). Otherwise it is **Failed**, with Resend's own error text, a red banner on Overview, an "email failed" tag on the invitation and a **Retry failed emails** button.
- The same live roster cannot be sent twice by accident (409 with the duplicate invite ids). Demo mode is unchanged and never contacts Resend.

### Step 1: test with your own inbox (no DNS needed)
1. Create a Resend account and an API key (*API Keys* → *Create*, permission "Sending access").
2. In Vercel → Project → *Settings* → *Environment Variables* (Production), add:
   - `RESEND_API_KEY` = your key (tick **Sensitive**)
   - `VERIFIED_SENDER_EMAIL` = `onboarding@resend.dev`
   - `EMAIL_REDIRECT_TO` = the email address you signed up to Resend with
   - `LIVE_ACCESS_KEY` = a long random password you choose (Sensitive)
   - `INBOUND_SECRET` = another random string (Sensitive)
3. Redeploy (Deployments → ⋯ → *Redeploy*). `/api/health` should now show `"provider":"resend"`.
4. In the app choose **Live email**, enter your `LIVE_ACCESS_KEY`, upload the sample roster. Every email arrives in your inbox marked TEST DELIVERY; no creator receives anything.

### Step 2: send from your own domain
1. Resend → *Domains* → *Add domain* (a domain you own, e.g. `glowleaf.in`; a subdomain like `mail.glowleaf.in` is fine).
2. Add the records Resend shows at your DNS provider: an **MX** and a **TXT (SPF)** record on the `send` subdomain (bounce handling / return path) and a **TXT (DKIM)** record at `resend._domainkey`. Copy values exactly; turn off any proxy (e.g. Cloudflare orange cloud).
3. Recommended: a **DMARC** TXT record at `_dmarc` with `v=DMARC1; p=none; rua=mailto:you@yourdomain` (tighten later).
4. Wait for "Verified" (usually minutes, up to 72 h). Then set `VERIFIED_SENDER_EMAIL=outreach@yourdomain` and redeploy.
5. Keep `EMAIL_REDIRECT_TO` until you have checked the emails; remove it only when you really want creators to receive them.

Replies: set `EMAIL_REPLY_TO` to an inbox you read. To process replies automatically, forward inbound mail (Resend inbound, SendGrid Inbound Parse, Postmark, Zapier…) to `https://<app>/api/inbound?secret=<INBOUND_SECRET>`; real inbound replies also need a KV/Upstash store on Vercel.

## Deploy to Vercel

1. Push this folder to a public GitHub repo.
2. vercel.com → **Add New Project** → import the repo (framework auto-detected as Next.js, no settings needed).
3. Optionally add the env vars above, then **Deploy**. No login wall; API keys stay server-side.

For real email end to end: verify a domain in Resend, set the email vars, add a KV/Upstash store, point your inbound email webhook to `https://<app>/api/inbound` (subject must keep the `[INV-xxx]` tag), set `LIVE_ACCESS_KEY` and `INBOUND_SECRET`, and call `GET /api/cron?secret=$CRON_SECRET` every 5 minutes from an external scheduler (e.g. cron-job.org; Vercel's free cron runs only daily) so reminders and NO_RESPONSE fire within the 2-hour target even when nobody has the app open.
