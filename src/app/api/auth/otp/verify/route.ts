import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { normalizePhone } from "@/lib/auth/phone";
import { allowCodeCheck, authErrorMessage } from "@/lib/auth/smsLimits";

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
  const number = typeof phone === "string" ? normalizePhone(phone) : null;
  if (!number || typeof token !== "string" || !/^\d{4,10}$/.test(token.trim())) {
    return NextResponse.json({ error: "Enter the code we sent you" }, { status: 400 });
  }

  if (!(await allowCodeCheck(`phone:${number}`, request.headers))) {
    return NextResponse.json({ error: "Too many attempts. Request a new code in a few minutes." }, { status: 429 });
  }

  const supabase = await createClient();
  const { data, error } = await supabase.auth.verifyOtp({ phone: number, token: token.trim(), type: "sms" });
  if (error || !data?.session) {
    const { status, error: message } = error ? authErrorMessage(error) : { status: 400, error: "That code didn't work" };
    return NextResponse.json({ error: message }, { status });
  }

  return NextResponse.json({ ok: true });
}
