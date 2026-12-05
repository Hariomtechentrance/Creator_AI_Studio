/**
 * Phone handling shared by the public lead form, lead storage, duplicate
 * detection and Meta Conversions API hashing. Isomorphic (no Node APIs) —
 * it runs in the browser form as well as on the server.
 */

/** The 10-digit national part of a plausible Indian mobile number, or null. */
function indianMobileDigits(raw: string | null | undefined): string | null {
  if (!raw) return null;
  let digits = raw.replace(/\D/g, "");
  if (digits.length === 13 && digits.startsWith("091")) digits = digits.slice(3);
  else if (digits.length === 12 && digits.startsWith("91")) digits = digits.slice(2);
  else if (digits.length === 11 && digits.startsWith("0")) digits = digits.slice(1);
  return /^[6-9]\d{9}$/.test(digits) ? digits : null;
}

/** Normalises an Indian mobile number to E.164 (+91XXXXXXXXXX), or null if it isn't one. */
export function normalizeIndianMobile(raw: string | null | undefined): string | null {
  const digits = indianMobileDigits(raw);
  return digits ? `+91${digits}` : null;
}

const KNOWN_FAKE_NUMBERS = new Set(["9876543210", "9123456789", "9988776655", "9898989898", "8888899999", "7777788888"]);

/** Numbers people type to get past a form without giving a real one (9999999999, 9000000000, 9876543210…). */
export function isObviouslyFakeMobile(raw: string | null | undefined): boolean {
  const digits = indianMobileDigits(raw);
  if (!digits) return false;
  if (/^(\d)\1{9}$/.test(digits)) return true;
  if (/^[6-9]0{9}$/.test(digits)) return true;
  if (/^(\d\d)\1{4}$/.test(digits)) return true;
  return KNOWN_FAKE_NUMBERS.has(digits);
}

/** What gets stored in leads.phone: E.164 for Indian mobiles (works for Twilio and WhatsApp alike), otherwise the trimmed input. */
export function normalizePhoneForStorage(raw: string | null | undefined): string | null {
  const trimmed = raw?.trim();
  if (!trimmed) return null;
  return normalizeIndianMobile(trimmed) ?? trimmed;
}

/**
 * Every spelling the same number may already be stored under — leads saved
 * before phone normalisation existed kept whatever was typed ("98765 43210",
 * "09876543210", "919876543210"…), and a duplicate check on one exact form
 * would miss them.
 */
export function phoneLookupVariants(raw: string | null | undefined): string[] {
  const trimmed = raw?.trim();
  if (!trimmed) return [];
  const digits = indianMobileDigits(trimmed);
  if (!digits) return [trimmed];
  const spaced = `${digits.slice(0, 5)} ${digits.slice(5)}`;
  return Array.from(
    new Set([trimmed, `+91${digits}`, `91${digits}`, digits, `0${digits}`, `+91 ${digits}`, spaced, `+91 ${spaced}`]),
  );
}

/** Digits-only with country code, as Meta's Conversions API expects before hashing (919876543210). */
export function metaPhoneDigits(raw: string | null | undefined): string | null {
  const digits = indianMobileDigits(raw);
  if (digits) return `91${digits}`;
  const plain = (raw ?? "").replace(/\D/g, "");
  return plain.length >= 8 ? plain : null;
}
