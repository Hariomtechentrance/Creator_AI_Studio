import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { allowCodeCheck, authErrorMessage } from "@/lib/auth/smsLimits";

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * Checks the 6-digit code from the sign-up email. On success the session
 * cookies are set on this response, so the browser is signed in.
 */
export async function POST(request: Request) {
  const body = (await request.json().catch(() => null)) as { email?: unknown; token?: unknown } | null;
  const email = typeof body?.email === "string" ? body.email.trim().toLowerCase() : "";
  const token = typeof body?.token === "string" ? body.token.trim() : "";
  if (!EMAIL.test(email) || !/^\d{6,10}$/.test(token)) {
    return NextResponse.json({ error: "Enter the code from the email" }, { status: 400 });
  }

  if (!(await allowCodeCheck(`email:${email}`, request.headers))) {
    return NextResponse.json({ error: "Too many attempts. Request a new code in a few minutes." }, { status: 429 });
  }

  const supabase = await createClient();
  const { data, error } = await supabase.auth.verifyOtp({ email, token, type: "email" });
  if (error || !data?.session) {
    const { status, error: message } = error ? authErrorMessage(error) : { status: 400, error: "That code didn't work" };
    return NextResponse.json({ error: message }, { status });
  }

  return NextResponse.json({ ok: true });
}
