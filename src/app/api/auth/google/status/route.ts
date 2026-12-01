import { googleConfigured } from "@/lib/gmail";
import { gmailConnection } from "@/lib/email";
import { hasLiveAccess, json } from "@/lib/service";

/** GET /api/auth/google/status (x-access-key) → { configured, connected, email } */
export async function GET(req: Request) {
  if (!googleConfigured()) return json({ configured: false, connected: false, email: null });
  if (!hasLiveAccess(req)) return json({ configured: true, connected: null, email: null, note: "Enter the live access key to see the connection." });
  const conn = await gmailConnection();
  return json({ configured: true, connected: Boolean(conn), email: conn?.email ?? null, connectedAt: conn?.connectedAt ?? null });
}
