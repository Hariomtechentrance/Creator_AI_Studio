import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { checkAndIncrement, clientIp } from "@/lib/rateLimit";

/**
 * The cookie-aware server client stores the new session as response cookies
 * when verifyOtp succeeds, so the browser is signed in by this response. (It
 * used to re-post the tokens to /api/auth/session with a server-side fetch,
 * whose cookies landed on that internal request, not on the browser.)
 */
export async function POST(request: Request) {
  let phone: unknown;
  let token: unknown;
  try {
    ({ phone, token } = await request.json());
  } catch {
    return NextResponse.json({ error: "Invalid request" }, { status: 400 });
  }
  if (typeof phone !== "string" || typeof token !== "string" || !/^\d{4,10}$/.test(token.trim())) {
    return NextResponse.json({ error: "Enter the code we sent you" }, { status: 400 });
  }

  // A 6-digit code falls to guessing without a cap on attempts.
  const [perNumber, perIp] = await Promise.all([
    checkAndIncrement(`otp-verify:phone:${phone.trim()}`, { max: 5, windowMs: 15 * 60_000 }),
    checkAndIncrement(`otp-verify:ip:${clientIp(request.headers)}`, { max: 20, windowMs: 15 * 60_000 }),
  ]);
  if (!perNumber.ok || !perIp.ok) {
    return NextResponse.json({ error: "Too many attempts. Request a new code in a few minutes." }, { status: 429 });
  }

  const supabase = await createClient();
  const { data, error } = await supabase.auth.verifyOtp({ phone: phone.trim(), token: token.trim(), type: "sms" });
  if (error || !data?.session) {
    return NextResponse.json({ error: error?.message ?? "That code didn't work" }, { status: 400 });
  }

  return NextResponse.json({ ok: true });
}
