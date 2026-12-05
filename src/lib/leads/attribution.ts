/**
 * Which ad a landing-page lead came from. Meta ads created by this app carry
 * META_URL_TAGS (see src/lib/ads/metaAds.ts), so the page URL holds the real
 * campaign/ad set/ad ids; Meta also appends fbclid to every ad click.
 */

export const ATTRIBUTION_KEYS = ["utm_source", "utm_medium", "utm_campaign", "utm_id", "utm_term", "utm_content", "fbclid", "gclid"] as const;
export type AttributionKey = (typeof ATTRIBUTION_KEYS)[number];
export type LeadAttribution = Partial<Record<AttributionKey, string>>;

export function sanitizeAttribution(raw: unknown): LeadAttribution {
  if (!raw || typeof raw !== "object") return {};
  const input = raw as Record<string, unknown>;
  const out: LeadAttribution = {};
  for (const key of ATTRIBUTION_KEYS) {
    const value = input[key];
    if (typeof value === "string" && value.trim()) out[key] = value.trim().slice(0, 300);
  }
  return out;
}

/** Client-side: pulls the tracking params off the landing page URL. */
export function readAttributionFromSearch(search: string): LeadAttribution {
  const params = new URLSearchParams(search);
  const raw: Record<string, string> = {};
  for (const key of ATTRIBUTION_KEYS) {
    const value = params.get(key);
    if (value) raw[key] = value;
  }
  return sanitizeAttribution(raw);
}

/** Meta's fbc format when the _fbc cookie is missing: fb.<subdomain index>.<first-seen ms>.<fbclid>. */
export function buildFbc(fbclid: string, firstSeenMs: number): string {
  return `fb.1.${firstSeenMs}.${fbclid}`;
}

export function isFromMetaAd(attribution: LeadAttribution): boolean {
  const source = (attribution.utm_source ?? "").toLowerCase();
  return !!attribution.fbclid || ["facebook", "fb", "instagram", "ig", "meta"].includes(source);
}

/** Shape stored in leads.utm_data — attribution plus Meta click/browser ids for later Conversions API events. */
export interface LeadTrackingData extends LeadAttribution {
  fbc?: string;
  fbp?: string;
  landing_page?: string;
  variant?: string;
  /** Downstream Conversions API events already reported for this lead, so a status flip-flop doesn't double-report. */
  meta_events_sent?: string[];
}

export function parseTrackingData(raw: unknown): LeadTrackingData {
  return raw && typeof raw === "object" && !Array.isArray(raw) ? (raw as LeadTrackingData) : {};
}
