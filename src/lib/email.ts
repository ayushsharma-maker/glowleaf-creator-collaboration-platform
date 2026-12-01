import "server-only";
import type { EmailMessage, Transport } from "./types";

/**
 * Email provider abstraction. Configure with environment variables:
 *   EMAIL_PROVIDER=resend|smtp|simulated (default: simulated)
 *   RESEND_API_KEY, EMAIL_FROM                       (resend)
 *   SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS, EMAIL_FROM (smtp)
 *   EMAIL_REDIRECT_TO  optional: deliver every real email to this address instead (safe testing)
 *   EMAIL_REPLY_TO     optional: Reply-To header (point it at your inbound address)
 * Demo campaigns always use the simulated provider. A simulated email is recorded with
 * delivery "simulated" and is never reported as sent.
 */

export interface SendResult {
  delivery: "sent" | "simulated" | "failed";
  transport: Transport;
  providerId?: string;
  error?: string;
}

export function configuredProvider(): "resend" | "smtp" | "simulated" {
  const p = (process.env.EMAIL_PROVIDER || "").toLowerCase();
  if (p === "resend" && process.env.RESEND_API_KEY && process.env.EMAIL_FROM) return "resend";
  if (p === "smtp" && process.env.SMTP_HOST && process.env.EMAIL_FROM) return "smtp";
  return "simulated";
}

function recipient(to: string) {
  return process.env.EMAIL_REDIRECT_TO || to;
}

async function sendResend(m: EmailMessage): Promise<SendResult> {
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      from: process.env.EMAIL_FROM,
      to: [recipient(m.to)],
      subject: m.subject,
      text: m.body,
      reply_to: process.env.EMAIL_REPLY_TO || undefined,
      headers: m.inviteId ? { "X-Glowleaf-Invite": m.inviteId } : undefined,
    }),
  });
  const json = (await res.json().catch(() => ({}))) as { id?: string; message?: string };
  if (!res.ok) return { delivery: "failed", transport: "resend", error: json.message || `Resend HTTP ${res.status}` };
  return { delivery: "sent", transport: "resend", providerId: json.id };
}

async function sendSmtp(m: EmailMessage): Promise<SendResult> {
  const nodemailer = await import("nodemailer");
  const transporter = nodemailer.createTransport({
    host: process.env.SMTP_HOST,
    port: Number(process.env.SMTP_PORT || 587),
    secure: Number(process.env.SMTP_PORT) === 465,
    auth: process.env.SMTP_USER ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS } : undefined,
  });
  const info = await transporter.sendMail({
    from: process.env.EMAIL_FROM,
    to: recipient(m.to),
    subject: m.subject,
    text: m.body,
    replyTo: process.env.EMAIL_REPLY_TO || undefined,
    headers: m.inviteId ? { "X-Glowleaf-Invite": m.inviteId } : undefined,
  });
  return { delivery: "sent", transport: "smtp", providerId: info.messageId };
}

export async function deliver(m: EmailMessage, mode: "demo" | "live"): Promise<SendResult> {
  const provider = mode === "demo" ? "simulated" : configuredProvider();
  if (provider === "simulated") return { delivery: "simulated", transport: "simulated" };
  try {
    return provider === "resend" ? await sendResend(m) : await sendSmtp(m);
  } catch (e) {
    return { delivery: "failed", transport: provider, error: (e as Error).message };
  }
}
