import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { normalizePhone } from "@/lib/auth/phone";
import { allowCodeCheck, authErrorMessage } from "@/lib/auth/smsLimits";

/** Confirms the code texted by /api/auth/phone/send; the number is then on the account and verified. */
export async function POST(request: Request) {
  const body = (await request.json().catch(() => null)) as { phone?: unknown; token?: unknown } | null;
  const number = typeof body?.phone === "string" ? normalizePhone(body.phone) : null;
  const token = typeof body?.token === "string" ? body.token.trim() : "";
  if (!number || !/^\d{4,10}$/.test(token)) {
    return NextResponse.json({ error: "Enter the code we sent you" }, { status: 400 });
  }

  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Sign in required" }, { status: 401 });

  if (!(await allowCodeCheck(`user:${user.id}`, request.headers))) {
    return NextResponse.json({ error: "Too many attempts. Request a new code in a few minutes." }, { status: 429 });
  }

  const { error } = await supabase.auth.verifyOtp({ phone: number, token, type: "phone_change" });
  if (error) {
    const { status, error: message } = authErrorMessage(error);
    return NextResponse.json({ error: message }, { status });
  }

  return NextResponse.json({ ok: true, phone: number });
}
