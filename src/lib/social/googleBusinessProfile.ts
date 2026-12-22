// Google Business Profile (the business's Google Maps / Search listing).
//
// Connection uses the shared GOOGLE_CLIENT_ID / SECRET with the
// `business.manage` scope (see /api/social/connect/gbp).
//
// Google splits this across several APIs:
//   Account Management v1   accounts the user manages
//   Business Information v1 locations: name, description, services, hours, place ID, review link
//   Performance v1          daily views / calls / website clicks / directions, search keywords
//   My Business v4          reviews + replies, posts ("From the owner"), photos & videos
// v4 resources are named accounts/{a}/locations/{l}; v1 ones are locations/{l}.
// We store the v4 form (social_accounts.account_id) and derive the v1 form.
//
// Operational notes:
//   - Every one of these APIs must be enabled on the Google Cloud project, and
//     the project needs approved Business Profile API access (quota is 0 until
//     Google approves the access request).
//   - `business.manage` is a restricted scope: other people's businesses only
//     work after Google verifies the app.
//   - The Q&A API was discontinued by Google on 2025-11-03, so questions and
//     answers can't be managed through any API.

const V4 = "https://mybusiness.googleapis.com/v4";
const ACCOUNTS_API = "https://mybusinessaccountmanagement.googleapis.com/v1";
const INFO_API = "https://mybusinessbusinessinformation.googleapis.com/v1";
const PERF_API = "https://businessprofileperformance.googleapis.com/v1";
const AUTH_URL = "https://accounts.google.com/o/oauth2/v2/auth";
const GBP_SCOPE = "https://www.googleapis.com/auth/business.manage";

/** Google limits (Business Profile help centre + API reference). */
export const GBP_LIMITS = {
  descriptionChars: 750,
  postSummaryChars: 1500,
  replyBytes: 4096,
  serviceDescriptionChars: 300,
  videoMaxSeconds: 30,
  videoMaxBytes: 75 * 1024 * 1024,
  photoMinShortEdge: 250,
} as const;

export function isGoogleBusinessConfigured(): boolean {
  const id = process.env.GOOGLE_CLIENT_ID;
  const secret = process.env.GOOGLE_CLIENT_SECRET;
  return !!id && !id.startsWith("your_") && !!secret && !secret.startsWith("your_");
}

export function getGbpAuthUrl(redirectUri: string, state: string): string {
  const params = new URLSearchParams({
    client_id: process.env.GOOGLE_CLIENT_ID as string,
    redirect_uri: redirectUri,
    response_type: "code",
    access_type: "offline",
    prompt: "consent",
    include_granted_scopes: "true",
    scope: ["openid", "email", GBP_SCOPE].join(" "),
    state,
  });
  return `${AUTH_URL}?${params.toString()}`;
}

async function gbpFetch<T>(accessToken: string, url: string, init: RequestInit = {}): Promise<T> {
  const res = await fetch(url, {
    ...init,
    headers: { Authorization: `Bearer ${accessToken}`, "Content-Type": "application/json", ...(init.headers ?? {}) },
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const message = (data as { error?: { message?: string } })?.error?.message ?? `Google Business Profile API error (${res.status})`;
    throw new Error(message);
  }
  return data as T;
}

/** accounts/{a}/locations/{l} → locations/{l} (the v1 / Performance API name). */
export function v1LocationName(resource: string): string {
  const match = resource.match(/locations\/[^/]+$/);
  if (!match) throw new Error("Invalid Business Profile location");
  return match[0];
}

// ─── Locations ───────────────────────────────────────────────────────────────

export interface GbpLocation {
  /** v4 resource name: accounts/{accountId}/locations/{locationId} */
  resource: string;
  title: string;
  address: string;
  placeId: string | null;
  mapsUri: string | null;
  newReviewUri: string | null;
}

interface PostalAddress {
  addressLines?: string[];
  locality?: string;
  administrativeArea?: string;
  postalCode?: string;
}

function formatAddress(a: PostalAddress | undefined): string {
  if (!a) return "";
  return [...(a.addressLines ?? []), a.locality, a.administrativeArea, a.postalCode].filter(Boolean).join(", ");
}

interface V1Location {
  name: string;
  title?: string;
  storefrontAddress?: PostalAddress;
  websiteUri?: string;
  phoneNumbers?: { primaryPhone?: string; additionalPhones?: string[] };
  categories?: { primaryCategory?: { name: string; displayName?: string }; additionalCategories?: Array<{ name: string; displayName?: string }> };
  profile?: { description?: string };
  regularHours?: { periods?: Array<{ openDay?: string; openTime?: { hours?: number; minutes?: number }; closeDay?: string; closeTime?: { hours?: number; minutes?: number } }> };
  serviceItems?: GbpServiceItem[];
  serviceArea?: { places?: { placeInfos?: Array<{ placeName?: string }> } };
  openInfo?: { status?: string };
  metadata?: { placeId?: string; mapsUri?: string; newReviewUri?: string; hasVoiceOfMerchant?: boolean; canModifyServiceList?: boolean; hasPendingEdits?: boolean };
}

/** Every location the signed-in Google account manages. */
export async function listGbpLocations(accessToken: string): Promise<GbpLocation[]> {
  const accounts: Array<{ name: string }> = [];
  let pageToken = "";
  do {
    const data = await gbpFetch<{ accounts?: Array<{ name: string }>; nextPageToken?: string }>(
      accessToken,
      `${ACCOUNTS_API}/accounts?pageSize=20${pageToken ? `&pageToken=${encodeURIComponent(pageToken)}` : ""}`,
    );
    accounts.push(...(data.accounts ?? []));
    pageToken = data.nextPageToken ?? "";
  } while (pageToken && accounts.length < 200);

  const out: GbpLocation[] = [];
  for (const account of accounts) {
    let locToken = "";
    do {
      const data = await gbpFetch<{ locations?: V1Location[]; nextPageToken?: string }>(
        accessToken,
        `${INFO_API}/${account.name}/locations?pageSize=100&readMask=name,title,storefrontAddress,metadata${locToken ? `&pageToken=${encodeURIComponent(locToken)}` : ""}`,
      );
      for (const loc of data.locations ?? []) {
        out.push({
          resource: `${account.name}/${loc.name}`,
          title: loc.title ?? "Business Profile",
          address: formatAddress(loc.storefrontAddress),
          placeId: loc.metadata?.placeId ?? null,
          mapsUri: loc.metadata?.mapsUri ?? null,
          newReviewUri: loc.metadata?.newReviewUri ?? null,
        });
      }
      locToken = data.nextPageToken ?? "";
    } while (locToken);
  }
  // Several Google accounts can manage the same location; keep one entry each.
  return out.filter((loc, i) => out.findIndex((o) => v1LocationName(o.resource) === v1LocationName(loc.resource)) === i);
}

export interface GbpServiceItem {
  price?: { currencyCode?: string; units?: string; nanos?: number };
  structuredServiceItem?: { serviceTypeId: string; description?: string };
  freeFormServiceItem?: { category: string; label: { displayName: string; description?: string; languageCode?: string } };
}

export interface GbpLocationDetails {
  resource: string;
  title: string;
  address: string;
  city: string | null;
  serviceAreas: string[];
  phone: string | null;
  websiteUri: string | null;
  primaryCategory: { name: string; displayName: string } | null;
  additionalCategories: Array<{ name: string; displayName: string }>;
  description: string;
  hoursSet: boolean;
  openStatus: string | null;
  services: GbpServiceItem[];
  placeId: string | null;
  mapsUri: string | null;
  newReviewUri: string | null;
  canModifyServiceList: boolean;
  hasPendingEdits: boolean;
}

const LOCATION_READ_MASK = "name,title,storefrontAddress,websiteUri,phoneNumbers,categories,profile,regularHours,serviceItems,serviceArea,openInfo,metadata";

export async function getGbpLocation(accessToken: string, resource: string): Promise<GbpLocationDetails> {
  const loc = await gbpFetch<V1Location>(accessToken, `${INFO_API}/${v1LocationName(resource)}?readMask=${LOCATION_READ_MASK}`);
  return {
    resource,
    title: loc.title ?? "",
    address: formatAddress(loc.storefrontAddress),
    city: loc.storefrontAddress?.locality ?? null,
    serviceAreas: (loc.serviceArea?.places?.placeInfos ?? []).map((p) => p.placeName ?? "").filter(Boolean),
    phone: loc.phoneNumbers?.primaryPhone ?? null,
    websiteUri: loc.websiteUri ?? null,
    primaryCategory: loc.categories?.primaryCategory ? { name: loc.categories.primaryCategory.name, displayName: loc.categories.primaryCategory.displayName ?? "" } : null,
    additionalCategories: (loc.categories?.additionalCategories ?? []).map((c) => ({ name: c.name, displayName: c.displayName ?? "" })),
    description: loc.profile?.description ?? "",
    hoursSet: (loc.regularHours?.periods ?? []).length > 0,
    openStatus: loc.openInfo?.status ?? null,
    services: loc.serviceItems ?? [],
    placeId: loc.metadata?.placeId ?? null,
    mapsUri: loc.metadata?.mapsUri ?? null,
    newReviewUri: loc.metadata?.newReviewUri ?? null,
    canModifyServiceList: loc.metadata?.canModifyServiceList ?? false,
    hasPendingEdits: loc.metadata?.hasPendingEdits ?? false,
  };
}

/** Updates the description and/or the services list. Google may review edits before they go live. */
export async function updateGbpLocation(
  accessToken: string,
  resource: string,
  changes: { description?: string; serviceItems?: GbpServiceItem[] },
): Promise<void> {
  const mask: string[] = [];
  const body: Record<string, unknown> = {};
  if (changes.description !== undefined) {
    mask.push("profile.description");
    body.profile = { description: changes.description };
  }
  if (changes.serviceItems !== undefined) {
    mask.push("serviceItems");
    body.serviceItems = changes.serviceItems;
  }
  if (mask.length === 0) return;
  await gbpFetch(accessToken, `${INFO_API}/${v1LocationName(resource)}?updateMask=${mask.join(",")}`, { method: "PATCH", body: JSON.stringify(body) });
}

/** Names of the attributes set on the location (amenities, payments, accessibility...). */
export async function fetchGbpAttributes(accessToken: string, resource: string): Promise<string[]> {
  try {
    const data = await gbpFetch<{ attributes?: Array<{ name: string }> }>(accessToken, `${INFO_API}/${v1LocationName(resource)}/attributes`);
    return (data.attributes ?? []).map((a) => a.name);
  } catch {
    return [];
  }
}

// ─── Reviews (v4) ────────────────────────────────────────────────────────────

const STARS: Record<string, number> = { ONE: 1, TWO: 2, THREE: 3, FOUR: 4, FIVE: 5 };

export interface GbpReview {
  /** accounts/{a}/locations/{l}/reviews/{r} */
  name: string;
  reviewId: string;
  starRating: number;
  comment: string;
  reviewerName: string;
  reviewerPhotoUrl: string | null;
  createTime: string;
  updateTime: string;
  mediaUrls: string[];
  reply: { comment: string; updateTime: string | null; state: string | null } | null;
}

interface V4Review {
  name: string;
  reviewId: string;
  reviewer?: { displayName?: string; profilePhotoUrl?: string; isAnonymous?: boolean };
  starRating?: string;
  comment?: string;
  createTime?: string;
  updateTime?: string;
  reviewReply?: { comment?: string; updateTime?: string; reviewReplyState?: string };
  reviewMediaItems?: Array<{ googleUrl?: string; thumbnailUrl?: string }>;
}

export async function fetchGbpReviews(
  accessToken: string,
  resource: string,
  maxReviews = 200,
): Promise<{ reviews: GbpReview[]; averageRating: number; totalReviewCount: number }> {
  const reviews: GbpReview[] = [];
  let averageRating = 0;
  let totalReviewCount = 0;
  let pageToken = "";
  do {
    const data = await gbpFetch<{ reviews?: V4Review[]; averageRating?: number; totalReviewCount?: number; nextPageToken?: string }>(
      accessToken,
      `${V4}/${resource}/reviews?pageSize=50&orderBy=updateTime%20desc${pageToken ? `&pageToken=${encodeURIComponent(pageToken)}` : ""}`,
    );
    averageRating = data.averageRating ?? averageRating;
    totalReviewCount = data.totalReviewCount ?? totalReviewCount;
    for (const r of data.reviews ?? []) {
      reviews.push({
        name: r.name,
        reviewId: r.reviewId,
        starRating: STARS[r.starRating ?? ""] ?? 0,
        comment: r.comment ?? "",
        reviewerName: r.reviewer?.isAnonymous ? "A Google user" : r.reviewer?.displayName ?? "A Google user",
        reviewerPhotoUrl: r.reviewer?.isAnonymous ? null : r.reviewer?.profilePhotoUrl ?? null,
        createTime: r.createTime ?? "",
        updateTime: r.updateTime ?? r.createTime ?? "",
        mediaUrls: (r.reviewMediaItems ?? []).map((m) => m.thumbnailUrl ?? m.googleUrl ?? "").filter(Boolean),
        reply: r.reviewReply?.comment
          ? { comment: r.reviewReply.comment, updateTime: r.reviewReply.updateTime ?? null, state: r.reviewReply.reviewReplyState ?? null }
          : null,
      });
    }
    pageToken = data.nextPageToken ?? "";
  } while (pageToken && reviews.length < maxReviews);
  return { reviews, averageRating, totalReviewCount };
}

/** Creates or replaces the owner's public reply to a review. */
export async function replyToGbpReview(accessToken: string, reviewName: string, comment: string): Promise<{ state: string | null }> {
  if (Buffer.byteLength(comment, "utf8") > GBP_LIMITS.replyBytes) throw new Error("Reply is too long for Google (4096 bytes max)");
  const data = await gbpFetch<{ reviewReplyState?: string }>(accessToken, `${V4}/${reviewName}/reply`, {
    method: "PUT",
    body: JSON.stringify({ comment }),
  });
  return { state: data.reviewReplyState ?? null };
}

// ─── Posts (v4 localPosts) ───────────────────────────────────────────────────

export interface GbpPostInput {
  topicType: "STANDARD" | "OFFER" | "EVENT";
  summary: string;
  callToAction?: { actionType: "BOOK" | "ORDER" | "SHOP" | "LEARN_MORE" | "SIGN_UP" | "CALL"; url?: string } | null;
  photoUrl?: string | null;
  event?: { title: string; startDate: string; endDate: string } | null;
  offer?: { couponCode?: string; redeemOnlineUrl?: string; termsConditions?: string } | null;
}

function toGoogleDate(iso: string) {
  const [year, month, day] = iso.slice(0, 10).split("-").map(Number);
  return { year, month, day };
}

export async function createGbpLocalPost(accessToken: string, resource: string, post: GbpPostInput): Promise<{ name: string; searchUrl: string | null; state: string | null }> {
  const body: Record<string, unknown> = {
    languageCode: "en",
    summary: post.summary.slice(0, GBP_LIMITS.postSummaryChars),
    topicType: post.topicType,
  };
  // Google ignores the button URL on offers, and a CALL button uses the profile's phone number.
  if (post.callToAction && post.topicType !== "OFFER") {
    body.callToAction = post.callToAction.actionType === "CALL" ? { actionType: "CALL" } : post.callToAction;
  }
  if (post.photoUrl) body.media = [{ mediaFormat: "PHOTO", sourceUrl: post.photoUrl }];
  if ((post.topicType === "EVENT" || post.topicType === "OFFER") && post.event) {
    body.event = { title: post.event.title, schedule: { startDate: toGoogleDate(post.event.startDate), endDate: toGoogleDate(post.event.endDate) } };
  }
  if (post.topicType === "OFFER" && post.offer) body.offer = post.offer;

  const data = await gbpFetch<{ name: string; searchUrl?: string; state?: string }>(accessToken, `${V4}/${resource}/localPosts`, {
    method: "POST",
    body: JSON.stringify(body),
  });
  return { name: data.name, searchUrl: data.searchUrl ?? null, state: data.state ?? null };
}

// ─── Photos & videos (v4 media) ──────────────────────────────────────────────

export const GBP_MEDIA_CATEGORIES = ["COVER", "PROFILE", "EXTERIOR", "INTERIOR", "PRODUCT", "AT_WORK", "FOOD_AND_DRINK", "MENU", "COMMON_AREA", "ROOMS", "TEAMS", "ADDITIONAL"] as const;
export type GbpMediaCategory = (typeof GBP_MEDIA_CATEGORIES)[number];

export async function createGbpMedia(
  accessToken: string,
  resource: string,
  item: { format: "PHOTO" | "VIDEO"; category: GbpMediaCategory; sourceUrl: string; description?: string },
): Promise<{ name: string; googleUrl: string | null }> {
  const data = await gbpFetch<{ name: string; googleUrl?: string }>(accessToken, `${V4}/${resource}/media`, {
    method: "POST",
    body: JSON.stringify({
      mediaFormat: item.format,
      locationAssociation: { category: item.category },
      sourceUrl: item.sourceUrl,
      ...(item.description ? { description: item.description } : {}),
    }),
  });
  return { name: data.name, googleUrl: data.googleUrl ?? null };
}

/** Photo + video counts on the profile. Best effort: zeros if Google won't say. */
export async function fetchGbpMediaCounts(accessToken: string, resource: string): Promise<{ photos: number; videos: number; total: number }> {
  try {
    let photos = 0;
    let videos = 0;
    let total = 0;
    let pageToken = "";
    let pages = 0;
    do {
      const data = await gbpFetch<{ mediaItems?: Array<{ mediaFormat?: string }>; totalMediaItemCount?: number; nextPageToken?: string }>(
        accessToken,
        `${V4}/${resource}/media?pageSize=100${pageToken ? `&pageToken=${encodeURIComponent(pageToken)}` : ""}`,
      );
      total = data.totalMediaItemCount ?? total;
      for (const m of data.mediaItems ?? []) {
        if (m.mediaFormat === "VIDEO") videos += 1;
        else photos += 1;
      }
      pageToken = data.nextPageToken ?? "";
      pages += 1;
    } while (pageToken && pages < 5);
    return { photos, videos, total: total || photos + videos };
  } catch {
    return { photos: 0, videos: 0, total: 0 };
  }
}

// ─── Performance (v1) ────────────────────────────────────────────────────────

export const GBP_DAILY_METRICS = [
  "BUSINESS_IMPRESSIONS_DESKTOP_MAPS",
  "BUSINESS_IMPRESSIONS_MOBILE_MAPS",
  "BUSINESS_IMPRESSIONS_DESKTOP_SEARCH",
  "BUSINESS_IMPRESSIONS_MOBILE_SEARCH",
  "CALL_CLICKS",
  "WEBSITE_CLICKS",
  "BUSINESS_DIRECTION_REQUESTS",
] as const;
export type GbpDailyMetric = (typeof GBP_DAILY_METRICS)[number];

export interface GbpPerformance {
  startDate: string;
  endDate: string;
  totals: Record<GbpDailyMetric, number>;
  daily: Array<{ date: string } & Record<GbpDailyMetric, number>>;
}

function isoDaysAgo(days: number): string {
  return new Date(Date.now() - days * 86_400_000).toISOString().slice(0, 10);
}

/** Daily profile views and actions. Google's numbers run a few days behind. */
export async function fetchGbpPerformance(accessToken: string, resource: string, startDate: string, endDate: string): Promise<GbpPerformance> {
  const params = new URLSearchParams();
  for (const m of GBP_DAILY_METRICS) params.append("dailyMetrics", m);
  const [sy, sm, sd] = startDate.split("-").map(Number);
  const [ey, em, ed] = endDate.split("-").map(Number);
  params.set("dailyRange.start_date.year", String(sy));
  params.set("dailyRange.start_date.month", String(sm));
  params.set("dailyRange.start_date.day", String(sd));
  params.set("dailyRange.end_date.year", String(ey));
  params.set("dailyRange.end_date.month", String(em));
  params.set("dailyRange.end_date.day", String(ed));

  const data = await gbpFetch<{
    multiDailyMetricTimeSeries?: Array<{
      dailyMetricTimeSeries?: Array<{ dailyMetric?: string; timeSeries?: { datedValues?: Array<{ date?: { year: number; month: number; day: number }; value?: string }> } }>;
    }>;
  }>(accessToken, `${PERF_API}/${v1LocationName(resource)}:fetchMultiDailyMetricsTimeSeries?${params.toString()}`);

  const totals = Object.fromEntries(GBP_DAILY_METRICS.map((m) => [m, 0])) as Record<GbpDailyMetric, number>;
  const byDate = new Map<string, { date: string } & Record<GbpDailyMetric, number>>();
  for (const group of data.multiDailyMetricTimeSeries ?? []) {
    for (const series of group.dailyMetricTimeSeries ?? []) {
      const metric = series.dailyMetric as GbpDailyMetric;
      if (!GBP_DAILY_METRICS.includes(metric)) continue;
      for (const point of series.timeSeries?.datedValues ?? []) {
        if (!point.date) continue;
        const date = `${point.date.year}-${String(point.date.month).padStart(2, "0")}-${String(point.date.day).padStart(2, "0")}`;
        const value = Number(point.value ?? 0) || 0;
        totals[metric] += value;
        const row = byDate.get(date) ?? ({ date, ...Object.fromEntries(GBP_DAILY_METRICS.map((m) => [m, 0])) } as { date: string } & Record<GbpDailyMetric, number>);
        row[metric] += value;
        byDate.set(date, row);
      }
    }
  }
  return { startDate, endDate, totals, daily: [...byDate.values()].sort((a, b) => a.date.localeCompare(b.date)) };
}

/** Last full month's searches that showed the profile. Values under Google's privacy threshold come back as "<N". */
export async function fetchGbpSearchKeywords(accessToken: string, resource: string): Promise<{ month: string; keywords: Array<{ keyword: string; value: number; belowThreshold: boolean }> }> {
  const now = new Date();
  const last = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 1, 1));
  const y = last.getUTCFullYear();
  const m = last.getUTCMonth() + 1;
  const params = new URLSearchParams({
    "monthlyRange.start_month.year": String(y),
    "monthlyRange.start_month.month": String(m),
    "monthlyRange.end_month.year": String(y),
    "monthlyRange.end_month.month": String(m),
    pageSize: "100",
  });
  const data = await gbpFetch<{ searchKeywordsCounts?: Array<{ searchKeyword?: string; insightsValue?: { value?: string; threshold?: string } }> }>(
    accessToken,
    `${PERF_API}/${v1LocationName(resource)}/searchkeywords/impressions/monthly?${params.toString()}`,
  );
  const keywords = (data.searchKeywordsCounts ?? [])
    .map((k) => ({
      keyword: k.searchKeyword ?? "",
      value: Number(k.insightsValue?.value ?? k.insightsValue?.threshold ?? 0) || 0,
      belowThreshold: !k.insightsValue?.value && !!k.insightsValue?.threshold,
    }))
    .filter((k) => k.keyword)
    .sort((a, b) => b.value - a.value);
  return { month: `${y}-${String(m).padStart(2, "0")}`, keywords };
}

export { isoDaysAgo as gbpIsoDaysAgo };
