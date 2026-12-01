import { googleConfigured } from "@/lib/gmail";
import { gmailConnection } from "@/lib/email";
import { json } from "@/lib/service";

/** GET /api/auth/google/status → { configured, connected, email } for the Gmail connected in this browser. */
export async function GET() {
  if (!googleConfigured()) return json({ configured: false, connected: false, email: null });
  const conn = await gmailConnection();
  return json({ configured: true, connected: Boolean(conn), email: conn?.email ?? null, connectedAt: conn?.connectedAt ?? null });
}
