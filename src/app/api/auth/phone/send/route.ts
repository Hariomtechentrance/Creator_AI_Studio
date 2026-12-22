import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { normalizePhone, samePhone } from "@/lib/auth/phone";
import { allowSmsSend, authErrorMessage } from "@/lib/auth/smsLimits";

/**
 * Adds or changes the signed-in account's mobile number: Supabase texts a code
 * to the new number, and the number is only saved once /api/auth/phone/verify
 * accepts that code. A number already on another account is refused.
 */
export async function POST(request: Request) {
  const body = (await request.json().catch(() => null)) as { phone?: unknown } | null;
  const number = typeof body?.phone === "string" ? normalizePhone(body.phone) : null;
  if (!number) {
    return NextResponse.json({ error: "Enter a valid mobile number, e.g. 98765 43210 or +919876543210" }, { status: 400 });
  }

  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Sign in required" }, { status: 401 });

  if (user.phone_confirmed_at && samePhone(user.phone, number)) {
    return NextResponse.json({ ok: true, alreadyVerified: true, phone: number });
  }

  if (!(await allowSmsSend(number, request.headers, user.id))) {
    return NextResponse.json({ error: "Too many codes requested. Try again later." }, { status: 429 });
  }

  const { error } = await supabase.auth.updateUser({ phone: number });
  if (error) {
    const { status, error: message } = authErrorMessage(error);
    return NextResponse.json({ error: message }, { status });
  }

  return NextResponse.json({ ok: true, phone: number });
}
