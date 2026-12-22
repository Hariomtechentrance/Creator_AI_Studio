/** E.164: "+", a country code that doesn't start with 0, 8–15 digits in all. */
export const E164 = /^\+[1-9]\d{7,14}$/;
export const DEFAULT_COUNTRY_CODE = "+91";
/** sessionStorage key: the number typed at sign-up, pre-filled on /auth/verify-phone. */
export const SIGNUP_PHONE_KEY = "signup_phone";

/**
 * Turns what people type into E.164, or null if it can't be a mobile number.
 * "98765 43210", "098765-43210", "919876543210" and "+91 98765 43210" all
 * become "+919876543210". Numbers without a country code get +91.
 */
export function normalizePhone(input: string, defaultCode = DEFAULT_COUNTRY_CODE): string | null {
  const raw = input.trim();
  if (!raw) return null;

  let digits = raw.replace(/\D/g, "");
  let out: string;
  if (raw.startsWith("+")) out = `+${digits}`;
  else if (raw.startsWith("00")) out = `+${digits.slice(2)}`;
  else if (defaultCode === "+91" && digits.length === 12 && digits.startsWith("91")) out = `+${digits}`;
  else {
    digits = digits.replace(/^0+/, "");
    out = `${defaultCode}${digits}`;
  }

  if (!E164.test(out)) return null;
  // Indian mobiles are 10 digits starting 6–9; anything else would only waste an SMS.
  if (out.startsWith("+91") && !/^\+91[6-9]\d{9}$/.test(out)) return null;
  return out;
}

/** Supabase stores phones without the "+": "919876543210" → "+91 98765 43210". */
export function formatPhone(stored: string | null | undefined): string {
  if (!stored) return "";
  const p = stored.startsWith("+") ? stored : `+${stored}`;
  return /^\+91\d{10}$/.test(p) ? `+91 ${p.slice(3, 8)} ${p.slice(8)}` : p;
}

/** Same number, whichever way it's written. */
export function samePhone(a: string | null | undefined, b: string | null | undefined): boolean {
  if (!a || !b) return false;
  return a.replace(/\D/g, "") === b.replace(/\D/g, "");
}
