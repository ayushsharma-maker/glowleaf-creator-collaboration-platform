import { NextResponse } from "next/server";
import { gmailConnection } from "@/lib/email";
import { GMAIL_COOKIE, revoke } from "@/lib/gmail";
import { handleError } from "@/lib/service";

/** POST /api/auth/google/disconnect: revokes this browser's Gmail token at Google and forgets it. */
export async function POST() {
  try {
    const conn = await gmailConnection();
    if (conn) await revoke(conn.refreshToken);
    const res = NextResponse.json({ ok: true, disconnected: conn?.email ?? null });
    res.cookies.set(GMAIL_COOKIE, "", { path: "/", maxAge: 0 });
    return res;
  } catch (e) {
    return handleError(e);
  }
}
