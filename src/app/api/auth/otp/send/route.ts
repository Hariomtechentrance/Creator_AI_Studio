import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { checkAndIncrement, clientIp } from "@/lib/rateLimit";

const E164 = /^\+[1-9]\d{7,14}$/;
const HOUR = 60 * 60_000;

/**
 * Each call sends a paid SMS, so this is the endpoint SMS-pumping bots aim
 * for. Limits per number, per IP, and a global hourly ceiling that caps the
 * worst-case bill even if the per-IP key is dodged.
 */
export async function POST(request: Request) {
  let phone: unknown;
  try {
    ({ phone } = await request.json());
  } catch {
    return NextResponse.json({ error: "Invalid request" }, { status: 400 });
  }
  if (typeof phone !== "string" || !E164.test(phone.trim())) {
    return NextResponse.json({ error: "Enter your number with the country code, e.g. +919876543210" }, { status: 400 });
  }
  const number = phone.trim();

  const [perNumber, perIp, global] = await Promise.all([
    checkAndIncrement(`otp-send:phone:${number}`, { max: 5, windowMs: HOUR }),
    checkAndIncrement(`otp-send:ip:${clientIp(request.headers)}`, { max: 10, windowMs: HOUR }),
    checkAndIncrement("otp-send:global", { max: Number(process.env.OTP_SEND_HOURLY_CAP ?? 300), windowMs: HOUR }),
  ]);
  if (!perNumber.ok || !perIp.ok || !global.ok) {
    return NextResponse.json({ error: "Too many codes requested. Try again later." }, { status: 429 });
  }

  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithOtp({ phone: number });
  if (error) return NextResponse.json({ error: error.message }, { status: 400 });

  return NextResponse.json({ ok: true });
}
