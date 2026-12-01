import { NextResponse } from "next/server";
import { authUrl, googleConfigured, newState, STATE_COOKIE } from "@/lib/gmail";
import { ApiError, handleError } from "@/lib/service";

/**
 * POST /api/auth/google/start → { url }
 * Anyone can connect their own Gmail; the connection is stored only in that person's browser,
 * so it never replaces anyone else's sender.
 */
export async function POST(req: Request) {
  try {
    if (!googleConfigured()) throw new ApiError(503, "Gmail is not set up on this server: add GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET.");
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
