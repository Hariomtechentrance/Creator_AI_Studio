import { createHash } from "crypto";
import { metaPhoneDigits } from "@/lib/leads/phone";

const GRAPH_VERSION = "v21.0";

function sha256(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}

/** Meta's normalisation: trimmed + lowercase, then SHA-256. */
function hashNormalized(value: string | null | undefined, normalize: (v: string) => string = (v) => v.trim().toLowerCase()): string | null {
  if (!value) return null;
  const normalized = normalize(value);
  return normalized ? sha256(normalized) : null;
}

export interface MetaUserData {
  email?: string | null;
  phone?: string | null;
  /** Full name — only the first word is sent, as Meta's "fn". */
  name?: string | null;
  city?: string | null;
  /** ISO 3166-1 alpha-2, e.g. "in". */
  countryCode?: string | null;
  /** Our lead id — lets Meta tie later events (QualifiedLead, Purchase) to the same person. */
  externalId?: string | null;
  /** _fbc cookie value, or built from the ad click's fbclid. Sent unhashed and case-sensitive. */
  fbc?: string | null;
  /** _fbp cookie value. Sent unhashed. */
  fbp?: string | null;
  clientIp?: string | null;
  userAgent?: string | null;
}

export interface MetaEventInput {
  pixelId: string;
  accessToken: string;
  /** "Lead" (standard) is what ad sets optimise toward; custom names like "FormSubmit"/"QualifiedLead" are reported but not optimised for. */
  eventName: string;
  /** Must equal the browser Pixel's eventID for the same event, or Meta counts it twice. */
  eventId: string;
  actionSource: "website" | "system_generated";
  eventSourceUrl?: string | null;
  user: MetaUserData;
  customData?: Record<string, unknown>;
}

function buildUserData(user: MetaUserData): Record<string, unknown> {
  const data: Record<string, unknown> = {};
  const em = hashNormalized(user.email);
  const ph = hashNormalized(metaPhoneDigits(user.phone));
  const fn = hashNormalized(user.name?.trim().split(/\s+/)[0], (v) => v.toLowerCase().replace(/[^\p{L}]/gu, ""));
  const ct = hashNormalized(user.city, (v) => v.toLowerCase().replace(/[^\p{L}]/gu, ""));
  const country = hashNormalized(user.countryCode);
  const externalId = hashNormalized(user.externalId);
  if (em) data.em = [em];
  if (ph) data.ph = [ph];
  if (fn) data.fn = [fn];
  if (ct) data.ct = [ct];
  if (country) data.country = [country];
  if (externalId) data.external_id = [externalId];
  if (user.fbc) data.fbc = user.fbc;
  if (user.fbp) data.fbp = user.fbp;
  if (user.clientIp) data.client_ip_address = user.clientIp;
  if (user.userAgent) data.client_user_agent = user.userAgent;
  return data;
}

/**
 * Server-side Meta Conversions API event — bypasses ad blockers and iOS
 * tracking prevention that a browser-only Pixel misses. Reuses the org's
 * meta_ads token rather than a second Meta credential. Identity fields are
 * SHA-256 hashed per Meta's spec; fbc/fbp/IP/user agent are sent as-is.
 */
export async function sendMetaConversionEvent(input: MetaEventInput): Promise<{ success: boolean; error?: string }> {
  const { pixelId, accessToken, eventName, eventId, actionSource, eventSourceUrl, user, customData } = input;
  if (!pixelId || !accessToken) return { success: false, error: "Meta Pixel not configured" };

  const event: Record<string, unknown> = {
    event_name: eventName,
    event_time: Math.floor(Date.now() / 1000),
    event_id: eventId,
    action_source: actionSource,
    user_data: buildUserData(user),
  };
  if (eventSourceUrl) event.event_source_url = eventSourceUrl;
  if (customData && Object.keys(customData).length) event.custom_data = customData;

  try {
    const res = await fetch(`https://graph.facebook.com/${GRAPH_VERSION}/${pixelId}/events`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ data: [event], access_token: accessToken }),
    });
    const data = await res.json();
    if (!res.ok || data.error) return { success: false, error: data.error?.message ?? "Conversions API call failed" };
    return { success: true };
  } catch (err) {
    return { success: false, error: err instanceof Error ? err.message : "Conversions API call failed" };
  }
}
