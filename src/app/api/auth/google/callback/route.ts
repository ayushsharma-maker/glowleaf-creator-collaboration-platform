import { NextResponse, type NextRequest } from "next/server";
import { exchangeCode, GMAIL_COOKIE, sealConnection, STATE_COOKIE } from "@/lib/gmail";
import { saveGmailSeal } from "@/lib/store";

/** Google redirects here after the owner approves. Stores the encrypted token, then returns to the app. */
export async function GET(req: NextRequest) {
  const url = req.nextUrl;
  const back = (q: Record<string, string>) => {
    const res = NextResponse.redirect(new URL(`/app/campaigns?${new URLSearchParams(q)}`, url.origin), 302);
    res.cookies.set(STATE_COOKIE, "", { path: "/api/auth/google", maxAge: 0 });
    return res;
  };
  const expected = req.cookies.get(STATE_COOKIE)?.value;
  const err = url.searchParams.get("error");
  if (err) return back({ gmail: "error", reason: err === "access_denied" ? "You cancelled the Google sign-in." : err });
  const state = url.searchParams.get("state");
  const code = url.searchParams.get("code");
  if (!expected || !state || state !== expected || !code) {
    return back({ gmail: "error", reason: "The sign-in link expired or did not start from this app. Try Connect Gmail again." });
  }
  try {
    const conn = await exchangeCode(code, url.origin);
    const sealed = sealConnection(conn);
    await saveGmailSeal(sealed);
    const res = back({ gmail: "connected" });
    res.cookies.set(GMAIL_COOKIE, sealed, { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", path: "/", maxAge: 60 * 60 * 24 * 180 });
    return res;
  } catch (e) {
    return back({ gmail: "error", reason: (e as Error).message });
  }
}
