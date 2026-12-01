import { cookies } from "next/headers";
import { gmailConnection } from "@/lib/email";
import { GMAIL_COOKIE, revoke } from "@/lib/gmail";
import { ApiError, handleError, hasLiveAccess, json, readBody } from "@/lib/service";
import { saveGmailSeal } from "@/lib/store";

/** POST /api/auth/google/disconnect (x-access-key): revokes the token at Google and forgets it. */
export async function POST(req: Request) {
  try {
    const body = await readBody(req).catch(() => ({}));
    if (!hasLiveAccess(req, body)) throw new ApiError(403, "Enter the live access key first.");
    const conn = await gmailConnection();
    if (conn) await revoke(conn.refreshToken);
    (await cookies()).delete(GMAIL_COOKIE);
    await saveGmailSeal(null);
    return json({ ok: true, disconnected: conn?.email ?? null });
  } catch (e) {
    return handleError(e);
  }
}
