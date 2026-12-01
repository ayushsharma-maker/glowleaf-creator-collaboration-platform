import { NextResponse } from "next/server";
import { authUrl, googleConfigured, newState, STATE_COOKIE } from "@/lib/gmail";
import { ApiError, handleError, hasLiveAccess, readBody } from "@/lib/service";

/**
 * POST /api/auth/google/start (header x-access-key) → { url }
 * Only the holder of LIVE_ACCESS_KEY can connect a Gmail account, otherwise a visitor could
 * swap in their own mailbox as the sender.
 */
export async function POST(req: Request) {
  try {
    if (!googleConfigured()) throw new ApiError(503, "Gmail is not set up on this server: add GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET.");
    if (!process.env.LIVE_ACCESS_KEY) throw new ApiError(403, "Set LIVE_ACCESS_KEY on the server before connecting Gmail.");
    const body = await readBody(req).catch(() => ({}));
    if (!hasLiveAccess(req, body)) throw new ApiError(403, "Enter the live access key first.");
    const state = newState();
    const res = NextResponse.json({ url: authUrl(new URL(req.url).origin, state) }, { headers: { "Cache-Control": "no-store" } });
    res.cookies.set(STATE_COOKIE, state, {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      path: "/api/auth/google",
      maxAge: 600,
    });
    return res;
  } catch (e) {
    return handleError(e);
  }
}
