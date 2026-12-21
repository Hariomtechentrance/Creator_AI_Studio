import { checkAndIncrement, clientIp } from "@/lib/rateLimit";

const HOUR = 60 * 60_000;

/**
 * Each code sent is a paid SMS, and SMS-pumping bots look for exactly this.
 * Limits per number, per IP, per account (when signed in), and a global hourly
 * ceiling that caps the worst-case bill even if the per-IP key is dodged.
 * Shared by sign-in codes and mobile verification so one can't dodge the other.
 */
export async function allowSmsSend(phone: string, headers: Headers, userId?: string): Promise<boolean> {
  const checks = [
    checkAndIncrement(`otp-send:phone:${phone}`, { max: 5, windowMs: HOUR }),
    checkAndIncrement(`otp-send:ip:${clientIp(headers)}`, { max: 10, windowMs: HOUR }),
    checkAndIncrement("otp-send:global", { max: Number(process.env.OTP_SEND_HOURLY_CAP ?? 300), windowMs: HOUR }),
  ];
  if (userId) checks.push(checkAndIncrement(`otp-send:user:${userId}`, { max: 5, windowMs: HOUR }));
  const results = await Promise.all(checks);
  return results.every((r) => r.ok);
}

/** A 6-digit code falls to guessing without a cap on attempts. */
export async function allowCodeCheck(subject: string, headers: Headers): Promise<boolean> {
  const [perSubject, perIp] = await Promise.all([
    checkAndIncrement(`otp-verify:${subject}`, { max: 5, windowMs: 15 * 60_000 }),
    checkAndIncrement(`otp-verify:ip:${clientIp(headers)}`, { max: 20, windowMs: 15 * 60_000 }),
  ]);
  return perSubject.ok && perIp.ok;
}

/** Plain-language messages for the errors Supabase gives on SMS and sign-in calls. */
export function authErrorMessage(error: { code?: string; message: string; status?: number }): { status: number; error: string } {
  switch (error.code) {
    case "phone_exists":
      return { status: 409, error: "This mobile number is already registered to another account. Sign in with it, or use a different number." };
    case "phone_provider_disabled":
    case "sms_send_failed":
      return { status: 503, error: "We couldn't send an SMS just now. Try again in a few minutes." };
    case "otp_disabled":
      return { status: 404, error: "No account uses this mobile number yet. Sign up first, then you can sign in with it." };
    case "otp_expired":
      return { status: 400, error: "That code is wrong or has expired. Request a new one." };
    case "over_sms_send_rate_limit":
    case "over_request_rate_limit":
      return { status: 429, error: "Too many codes requested. Try again later." };
    case "captcha_failed":
      return { status: 400, error: "Please complete the security check and try again." };
    default:
      return { status: 400, error: error.message || "Something went wrong. Try again." };
  }
}
