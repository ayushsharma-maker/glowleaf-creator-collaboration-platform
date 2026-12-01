/**
 * Branded HTML for every outbound email. The plain-text body (from templates.ts) stays the
 * source of truth: the HTML is rendered from it, so both versions always say the same thing.
 * Table layout + inline styles for compatibility with Gmail, Outlook and Apple Mail.
 */
import type { MessageKind } from "./types";

const INK = "#0c0d0b";
const LIME = "#c8f53a";
const VIOLET = "#7b61ff";
const PAPER = "#f3f3ef";
const MUTED = "#6b6d66";
const FONT = "'Helvetica Neue', Helvetica, Arial, sans-serif";

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

interface KindStyle {
  eyebrow: string;
  accent: string;
  accentText: string;
  creator: boolean;
}

const KIND: Partial<Record<MessageKind, KindStyle>> = {
  invitation: { eyebrow: "Collaboration invite", accent: LIME, accentText: INK, creator: true },
  offer_update: { eyebrow: "Fee offer", accent: LIME, accentText: INK, creator: true },
  counteroffer: { eyebrow: "Our best offer", accent: VIOLET, accentText: "#ffffff", creator: true },
  confirmation: { eyebrow: "You're confirmed", accent: LIME, accentText: INK, creator: true },
  reminder: { eyebrow: "Friendly reminder", accent: "#ffc53d", accentText: INK, creator: true },
  clarification: { eyebrow: "Quick check", accent: "#ffc53d", accentText: INK, creator: true },
  decline: { eyebrow: "Collaboration update", accent: "#e4e4de", accentText: INK, creator: true },
  acknowledgement: { eyebrow: "Thank you", accent: "#e4e4de", accentText: INK, creator: true },
  holding: { eyebrow: "Request received", accent: VIOLET, accentText: "#ffffff", creator: true },
  manager_decision: { eyebrow: "Update on your request", accent: VIOLET, accentText: "#ffffff", creator: true },
  escalation: { eyebrow: "Needs your decision", accent: VIOLET, accentText: "#ffffff", creator: false },
  summary: { eyebrow: "Campaign complete", accent: LIME, accentText: INK, creator: false },
};

const DETAIL_KEYS = ["Campaign", "Deliverables", "Posting deadline", "Fee", "Creator", "Fee on the table", "What the creator asked for"];

function detailTable(rows: [string, string][]) {
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${PAPER};border-radius:16px;margin:8px 0 20px">${rows
    .map(
      ([k, v], i) =>
        `<tr><td style="padding:12px 18px;${i ? `border-top:1px solid #e4e4de;` : ""}font:500 13px ${FONT};color:${MUTED};width:38%">${esc(k)}</td><td style="padding:12px 18px;${i ? `border-top:1px solid #e4e4de;` : ""}font:600 14px ${FONT};color:${INK}">${esc(v)}</td></tr>`,
    )
    .join("")}</table>`;
}

function paragraph(text: string) {
  return `<p style="margin:0 0 16px;font:400 15px/1.6 ${FONT};color:${INK}">${esc(text).replace(/\n/g, "<br>")}</p>`;
}

/** Render the body text of one outbound email as branded HTML. */
export function renderEmailHtml(kind: MessageKind, subject: string, body: string, opts: { testNote?: string } = {}): string {
  const style = KIND[kind] ?? { eyebrow: "Glowleaf", accent: LIME, accentText: INK, creator: true };
  let content = "";

  if (kind === "summary") {
    const lines = body.split("\n").filter(Boolean);
    content =
      paragraph("Every invitation in this campaign now has a final outcome:") +
      `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${INK};border-radius:16px;margin:8px 0 20px">${lines
        .map((l) => {
          const color = l.includes("CONFIRMED") ? LIME : l.includes("ESCALATED") ? "#b9a9ff" : "#ffffff";
          return `<tr><td style="padding:8px 18px;font:500 14px 'SFMono-Regular',Menlo,Consolas,monospace;color:${color}">${esc(l)}</td></tr>`;
        })
        .join("")}</table>`;
  } else {
    // Split off the sign-off, then turn "Key: value" blocks into a detail card.
    const [main, signoff] = body.split(/\n\nWarm regards,\n/);
    for (const block of main.split(/\n{2,}/)) {
      const lines = block.split("\n");
      const pairs = lines.map((l) => l.match(/^([A-Za-z' ]{3,40}):\s+(.+)$/));
      if (pairs.length && pairs.every((p) => p && DETAIL_KEYS.some((k) => p[1].trim() === k || p[1].startsWith(k)))) {
        content += detailTable(pairs.map((p) => [p![1], p![2]]));
      } else if (block.startsWith('"""') || block.includes('"""')) {
        const quote = block.replace(/"""/g, "").trim();
        content += `<blockquote style="margin:0 0 16px;padding:14px 18px;border-left:4px solid ${VIOLET};background:#ece8ff;border-radius:12px;font:400 15px/1.6 ${FONT};color:${INK}">${esc(quote).replace(/\n/g, "<br>")}</blockquote>`;
      } else if (/^https?:\/\/\S+$/.test(block.split(": ").pop() ?? "") && block.startsWith("Review")) {
        const url = block.split(": ").pop()!;
        content += `<p style="margin:0 0 20px"><a href="${esc(url)}" style="display:inline-block;background:${INK};color:${LIME};text-decoration:none;font:600 14px ${FONT};padding:12px 22px;border-radius:999px">Review in GlowLeaf</a></p>`;
      } else {
        content += paragraph(block);
      }
    }
    if (signoff) {
      content += `<p style="margin:8px 0 0;font:400 15px/1.6 ${FONT};color:${INK}">Warm regards,<br><strong>${esc(signoff.trim()).replace(/\n/g, "<br>")}</strong></p>`;
    }
  }

  const footer = style.creator
    ? `You are receiving this because Glowleaf Skincare invited you to a creator collaboration. Reply to this email to respond, or reply "unsubscribe" and we will not email you again.`
    : `Sent by GlowLeaf creator outreach to the brand manager for this campaign.`;

  const banner = opts.testNote
    ? `<tr><td style="background:#fff4d6;padding:10px 32px;font:600 12px ${FONT};color:#8a5a00">${esc(opts.testNote)}</td></tr>`
    : "";

  return `<!doctype html>
<html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(subject)}</title></head>
<body style="margin:0;padding:0;background:${PAPER}">
<span style="display:none;max-height:0;overflow:hidden">${esc(body.split("\n").find((l) => l.trim() && !/^Hi\b/.test(l))?.slice(0, 120) ?? "")}</span>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${PAPER};padding:24px 12px"><tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:600px;background:#ffffff;border-radius:24px;overflow:hidden">
<tr><td style="background:${INK};padding:22px 32px">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr>
    <td style="font:800 20px ${FONT};color:#ffffff;letter-spacing:-0.5px"><span style="display:inline-block;width:12px;height:12px;border-radius:4px;background:${LIME};margin-right:8px"></span>glowleaf</td>
    <td align="right"><span style="display:inline-block;background:${style.accent};color:${style.accentText};font:700 11px ${FONT};letter-spacing:0.6px;text-transform:uppercase;padding:6px 12px;border-radius:999px">${esc(style.eyebrow)}</span></td>
  </tr></table>
</td></tr>
${banner}
<tr><td style="padding:28px 32px 8px">
  <h1 style="margin:0 0 20px;font:700 22px/1.3 ${FONT};color:${INK};letter-spacing:-0.4px">${esc(subject.replace(/^\[[^\]]+\]\s*/, "").replace(/^ESCALATION\s*/, "Decision needed: "))}</h1>
  ${content}
</td></tr>
<tr><td style="padding:20px 32px 28px;border-top:1px solid #e4e4de;font:400 12px/1.6 ${FONT};color:${MUTED}">${esc(footer)}<br>Glowleaf Skincare · Mumbai</td></tr>
</table>
</td></tr></table>
</body></html>`;
}
