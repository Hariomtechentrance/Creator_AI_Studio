import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { normalizePhone } from "@/lib/auth/phone";
import { allowSmsSend, authErrorMessage } from "@/lib/auth/smsLimits";

/**
 * Sends a sign-in code to the mobile number of an existing account. It never
 * creates an account: registration needs an email too, so new people sign up
 * on /auth/signup and verify their mobile there.
 */
export async function POST(request: Request) {
  let phone: unknown;
  let captchaToken: unknown;
  try {
    ({ phone, captchaToken } = await request.json());
  } catch {
    return NextResponse.json({ error: "Invalid request" }, { status: 400 });
  }
  const number = typeof phone === "string" ? normalizePhone(phone) : null;
  if (!number) {
    return NextResponse.json({ error: "Enter a valid mobile number, e.g. 98765 43210 or +919876543210" }, { status: 400 });
  }

  if (!(await allowSmsSend(number, request.headers))) {
    return NextResponse.json({ error: "Too many codes requested. Try again later." }, { status: 429 });
  }

  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithOtp({
    phone: number,
    options: { shouldCreateUser: false, captchaToken: typeof captchaToken === "string" ? captchaToken : undefined },
  });
  if (error) {
    const { status, error: message } = authErrorMessage(error);
    return NextResponse.json({ error: message }, { status });
  }

  return NextResponse.json({ ok: true, phone: number });
}
