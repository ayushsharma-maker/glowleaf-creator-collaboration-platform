export const API_DOCS = `# Glowleaf API

All endpoints are JSON over HTTPS, no authentication (except the optional secrets noted). Fees are INR integers. Base URL: your deployment, e.g. \`https://<app>.vercel.app\`.

## Quick end-to-end test (one request)

\`POST /api/simulate\` runs a whole campaign statelessly and returns the summary. Emails are always simulated here. \`null\` in a reply list means "no reply" (the reminder/no-response timer runs out).

\`\`\`bash
curl -s -X POST $BASE/api/simulate -H 'content-type: application/json' -d '{
  "workbook": {
    "Creators": [
      {"creator_id":"C001","name":"Riya Kapoor","email":"riya@example.com","niche":"Skincare","standard_fee":10000,"max_fee":14000},
      {"creator_id":"C002","name":"Arjun Mehta","email":"arjun@example.com","niche":"Grooming","standard_fee":12000,"max_fee":16000}
    ],
    "Invitations": [
      {"invite_id":"INV-001","creator_id":"C001","campaign":"Glow Serum Launch","deliverables":"1 Reel and 2 Stories","post_deadline":"2026-12-15","manager_email":"manager@example.com"},
      {"invite_id":"INV-002","creator_id":"C002","campaign":"Glow Serum Launch","deliverables":"1 Reel","post_deadline":"2026-12-15","manager_email":"manager@example.com"}
    ]
  },
  "replies": { "INV-001": ["Can you do 12,000 instead?", "Yes, that works."], "INV-002": [null] },
  "reader": "rules"
}'
\`\`\`

Response (abridged):

\`\`\`json
{
  "ok": true,
  "summary": { "lines": ["INV-001 | CONFIRMED | 12000", "INV-002 | NO_RESPONSE | -"], "text": "INV-001 | CONFIRMED | 12000\\nINV-002 | NO_RESPONSE | -" },
  "invitations": [{ "invite_id": "INV-001", "status": "CONFIRMED", "agreed_fee": 12000, "opted_out": false, "reason": "..." }],
  "emails": [{ "direction": "outbound", "kind": "invitation", "to": "riya@example.com", "subject": "[INV-001] Collaboration invite: Glow Serum Launch", "delivery": "simulated" }]
}
\`\`\`

A fee *request* within the cap ("Can you do 12,000?") is agreed and the creator is asked to confirm; it becomes CONFIRMED only after a clear yes. A firm statement ("I'll do it for 12,000") confirms immediately. An invitation that runs out of scripted replies is treated as silent (reminder, then NO_RESPONSE).

\`reader\`: \`"ai"\` (default when ANTHROPIC_API_KEY is set) or \`"rules"\` (deterministic). Invalid workbooks return **422** with \`errors\` and \`emailsSent: 0\`.

## Workbook input formats

Every endpoint that takes a workbook accepts any of:

- multipart/form-data with field \`file\` (.xlsx) and optional \`mode\` = \`demo\` | \`live\`
- JSON \`{"workbookBase64": "<base64 .xlsx>", "mode": "demo"}\`
- JSON \`{"workbook": {"Creators": [...], "Invitations": [...]}, "mode": "demo"}\`

Columns (exact template names, case-insensitive): Creators = creator_id, name, email, niche, standard_fee, max_fee. Invitations = invite_id, creator_id, campaign, deliverables, post_deadline, manager_email.

## POST /api/workbook/validate

Validates only. Never creates a campaign or sends email.

\`\`\`json
{ "ok": false,
  "errors": [{ "sheet": "Invitations", "row": 2, "field": "manager_email", "message": "Invitation INV-001 has no manager email." }],
  "warnings": [], "creators": [], "invitations": [] }
\`\`\`

## POST /api/campaigns

Validates, then (only if valid) creates the campaign and sends one invitation per row at standard_fee. \`mode: "demo"\` (default) always simulates email; \`"live"\` uses the configured provider.

**Duplicate protection:** a live upload is refused with **409** if any invitation (same creator email + campaign + invite_id) was already emailed in an earlier live campaign. Browsers also send \`knownKeys\` (their own sent invitations) because serverless memory is not shared. Pass \`"allowDuplicates": true\` only for a deliberate re-send.

**Delivery status:** each outbound email has \`delivery\` = \`simulated\` | \`sent\` (provider accepted it and returned an id, stored in \`providerId\`) | \`failed\` (with \`error\`). \`emailsFailed\` in the create response counts failures.

**Live mode with a real email provider** requires \`LIVE_ACCESS_KEY\` on the server and the same value in the \`x-access-key\` header (or an \`accessKey\` field). The same key is needed for replies, escalation decisions, forced timers and reads on live campaigns, so visitors cannot make the app email arbitrary addresses. Client snapshots are only accepted for demo campaigns (or when email is simulated).

- 201 \`{ "ok": true, "campaign": Campaign, "emailProvider": "simulated" | "resend" | "smtp" }\`
- 422 \`{ "ok": false, "errors": [...], "emailsSent": 0 }\`

\`GET /api/campaigns\` lists campaigns in the server store.

## GET /api/campaigns/:id

Returns \`{ "campaign": Campaign }\`. \`POST\` with \`{"snapshot": Campaign}\` restores a campaign on a fresh serverless instance when no KV store is configured.

## POST /api/campaigns/:id/replies

Records a creator reply and runs it through the AI reader and the negotiation engine.

\`\`\`json
// request
{ "inviteId": "INV-003", "text": "My fee is 18k, I cannot go below that.", "snapshot": "<optional Campaign>" }
// response
{ "outcome": { "inviteId": "INV-003", "action": "counteroffered", "status": "AWAITING_REPLY", "detail": "Counteroffered the maximum ₹11,000." },
  "classification": { "intent": "COUNTER", "fee": 18000, "specialRequests": [], "source": "llm", "summary": "..." },
  "campaign": "<Campaign>" }
\`\`\`

\`action\` is one of confirmed, fee_agreed_pending_confirmation, counteroffered, declined, politely_declined, clarification_requested, escalated, opted_out, ignored.

## POST /api/campaigns/:id/process

Runs timers: one reminder after \`REMINDER_AFTER_MINUTES\` (default 30) of silence, NO_RESPONSE \`NO_RESPONSE_AFTER_MINUTES\` (default 60) after the reminder. \`{"force": ["INV-008"]}\` simulates the timer running out for those invitations.

\`\`\`json
{ "result": { "reminders": ["INV-008"], "noResponse": [] }, "campaign": "<Campaign>" }
\`\`\`

## Gmail connection

- \`POST /api/auth/google/start\` → \`{ "url": "https://accounts.google.com/..." }\`; open it to approve send-only access. The connection is stored only in that browser and is what authorises live sending (no access key with Gmail).
- \`GET /api/auth/google/callback\`: Google's redirect target; stores the encrypted token and returns to \`/app/campaigns?gmail=connected\`.
- \`GET /api/auth/google/status\` → \`{ "configured": true, "connected": true, "email": "you@gmail.com" }\`.
- \`POST /api/auth/google/disconnect\`: revokes this browser's token at Google.

## POST /api/campaigns/:id/retry

Re-attempts every outbound email whose delivery failed. Each email keeps its Resend idempotency key, so one the provider already accepted is never delivered twice. Response: \`{ "result": { "retried": 2, "stillFailing": 0 }, "campaign": Campaign }\`. Live campaigns need \`x-access-key\`.

## POST /api/campaigns/:id/escalations/:inviteId

The brand manager's decision on an escalation. Status stays ESCALATED.

\`\`\`json
{ "decision": "approved", "note": "Happy to discuss 1-month exclusivity.", "notifyCreator": true }
\`\`\`

## GET /api/campaigns/:id/summary?format=json|txt|csv

\`json\` → \`{ "complete": true, "subject": "Creator outreach summary", "lines": [...], "text": "...", "summaryEmails": [...] }\`. \`txt\` and \`csv\` download files. (POST the same path with \`{"snapshot": ...}\` when there is no KV store.)

## POST /api/inbound (real email replies)

Webhook for inbound email (Resend inbound, SendGrid Inbound Parse, Postmark, Mailgun, Zapier...). JSON or form data:

\`\`\`json
{ "from": "Riya <riya@example.com>", "subject": "Re: [INV-001] Collaboration invite", "text": "Sounds good, happy to do it for 10k." }
\`\`\`

Also accepts \`{"type": "email.received", "data": {...same fields...}}\`. The invitation is matched from \`[INV-xxx]\` in the subject (or \`inviteId\`), and the sender must be that creator (or \`EMAIL_REDIRECT_TO\`). Quoted history is stripped. If invite ids repeat across campaigns, the campaign whose invitation belongs to the sender and is still awaiting a reply wins. \`INBOUND_SECRET\` (header \`x-inbound-secret\` or \`?secret=\`) is **mandatory** once a real email provider is configured. Needs a persistent store (KV/Upstash) on Vercel.

## POST /api/classify

\`{"text": "...", "offeredFee": 10000, "reader"?: "rules"}\` → \`{ "classification": Classification }\`. Reads a reply without changing anything.

## Other

- \`GET /api/selftest\`: runs the 26 business-rule scenarios, returns \`{ passed, total, results }\`.
- \`GET /api/health\`: AI / email / store configuration.
- \`GET /api/sample-workbook?variant=sample|template|invalid\`: downloads an .xlsx.
- \`GET /api/cron\`: runs timers for every live campaign (\`Authorization: Bearer $CRON_SECRET\` or \`?secret=\`). Call it every 5 minutes from an external scheduler so reminders fire within the 2-hour window.

## Email subjects

- Creator emails: \`[INV-001] ...\`
- Escalations: \`ESCALATION [INV-004]\`
- Final summary: \`Creator outreach summary\`, body exactly one line per invitation: \`INV-001 | CONFIRMED | 12000\`
`;
