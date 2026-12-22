const GRAPH_VERSION = "v21.0";
const GRAPH_URL = `https://graph.facebook.com/${GRAPH_VERSION}`;

export async function listMetaAdAccounts(accessToken: string): Promise<Array<{ id: string; name: string }>> {
  const res = await fetch(`${GRAPH_URL}/me/adaccounts?fields=id,name&access_token=${accessToken}`);
  const data = await res.json();
  if (!res.ok) throw new Error(data.error?.message ?? "Couldn't list Meta ad accounts");
  return data.data ?? [];
}

export interface MetaCityResult {
  key: string;
  name: string;
  region: string | null;
  countryCode: string | null;
}

export interface MetaInterestResult {
  id: string;
  name: string;
  audienceSizeLowerBound?: number;
  audienceSizeUpperBound?: number;
  topic?: string;
}

/** Resolves a typed query to Meta's interest targeting items (e.g. "Auto mechanic", "Car parts", "Fleet management"). */
export async function searchMetaInterests(accessToken: string, query: string): Promise<MetaInterestResult[]> {
  const params = new URLSearchParams({
    type: "adinterest",
    q: query,
    access_token: accessToken,
  });
  const res = await fetch(`${GRAPH_URL}/search?${params.toString()}`);
  const data = await res.json();
  if (!res.ok) throw new Error(data.error?.message ?? "Couldn't search interests");
  interface RawInterest {
    id: string | number;
    name: string;
    audience_size_lower_bound?: number;
    audience_size_upper_bound?: number;
    topic?: string;
  }
  return (data.data ?? []).map((i: RawInterest) => ({
    id: String(i.id),
    name: i.name,
    audienceSizeLowerBound: i.audience_size_lower_bound,
    audienceSizeUpperBound: i.audience_size_upper_bound,
    topic: i.topic,
  }));
}

// Meta's interest search mixes pages and media titles into results — "Mechanic"
// can come back as a film. Those never describe a buyer.
const MEDIA_TITLE = /\((film|movie|tv|television|series|show|band|song|album|book|novel|magazine|video game|game|musician|singer|actor|actress|character)\b/i;
const STOPWORDS = new Set(["and", "the", "for", "of", "in", "on", "with", "shop", "store"]);

function stem(word: string): string {
  return word.length > 4 && word.endsWith("s") ? word.slice(0, -1) : word;
}

/**
 * Picks the search result that actually matches the keyword, instead of
 * blindly trusting Meta's first hit. Returns null when nothing is relevant —
 * targeting a wrong interest is worse than targeting none.
 */
export function pickBestInterest(query: string, candidates: MetaInterestResult[]): MetaInterestResult | null {
  const q = query.trim().toLowerCase();
  const qTokens = q.split(/[^a-z0-9]+/).filter((t) => t.length >= 3 && !STOPWORDS.has(t)).map(stem);
  let best: MetaInterestResult | null = null;
  let bestScore = 0;
  for (const c of candidates) {
    if (MEDIA_TITLE.test(c.name)) continue;
    if (c.audienceSizeUpperBound !== undefined && c.audienceSizeUpperBound < 1000) continue;
    const name = c.name.toLowerCase();
    let score = 0;
    if (name === q) score += 10;
    else if (name.includes(q) || q.includes(name)) score += 5;
    const matched = qTokens.filter((t) => name.includes(t)).length;
    score += matched * 2;
    // Sharing one word isn't a match: "Business owner" must not become "Business model".
    if (score < 5 && qTokens.length > 1 && matched * 2 <= qTokens.length) continue;
    if (score === 0) continue;
    const better = score > bestScore || (score === bestScore && (c.audienceSizeLowerBound ?? 0) > (best?.audienceSizeLowerBound ?? 0));
    if (better) {
      best = c;
      bestScore = score;
    }
  }
  return best;
}

/**
 * Meta's "Small business owners" / "Business page admins" behaviours — the
 * closest thing Meta offers to "this person runs a business". Looked up live
 * because Meta renames and removes behaviours and availability varies by country.
 */
export async function findBusinessOwnerBehaviors(accessToken: string): Promise<Array<{ id: string; name: string }>> {
  const params = new URLSearchParams({ type: "adTargetingCategory", class: "behaviors", access_token: accessToken });
  const res = await fetch(`${GRAPH_URL}/search?${params.toString()}`);
  const data = await res.json();
  if (!res.ok || data.error) throw new Error(data.error?.message ?? "Couldn't load Meta behaviours");
  const items = (data.data ?? []) as Array<{ id: string | number; name: string; path?: string[] }>;
  return items
    .filter((b) => /small business owner|business page admin/i.test(`${b.name} ${(b.path ?? []).join(" ")}`))
    .slice(0, 3)
    .map((b) => ({ id: String(b.id), name: b.name }));
}

/** Meta's estimate of how many people a targeting spec reaches, or null if Meta couldn't estimate it. */
export async function estimateMetaReach(
  accessToken: string,
  adAccountId: string,
  targetingSpec: Record<string, unknown>,
): Promise<{ lower: number; upper: number } | null> {
  const params = new URLSearchParams({ targeting_spec: JSON.stringify(targetingSpec), access_token: accessToken });
  const res = await fetch(`${GRAPH_URL}/act_${adAccountId}/reachestimate?${params.toString()}`);
  const data = await res.json();
  if (!res.ok || data.error) return null;
  const row = Array.isArray(data.data) ? data.data[0] : data.data;
  if (!row || typeof row.users_upper_bound !== "number") return null;
  return { lower: Number(row.users_lower_bound ?? 0), upper: Number(row.users_upper_bound) };
}

/** Resolves a typed city name to Meta's internal targeting key — required before it can be used in geo_locations. */
export async function searchMetaCities(accessToken: string, query: string): Promise<MetaCityResult[]> {
  const params = new URLSearchParams({
    type: "adgeolocation",
    q: query,
    location_types: JSON.stringify(["city"]),
    access_token: accessToken,
  });
  const res = await fetch(`${GRAPH_URL}/search?${params.toString()}`);
  const data = await res.json();
  if (!res.ok) throw new Error(data.error?.message ?? "Couldn't search locations");
  return (data.data ?? []).map((c: { key: string; name: string; region?: string; country_code?: string }) => ({
    key: c.key,
    name: c.name,
    region: c.region ?? null,
    countryCode: c.country_code ?? null,
  }));
}

const OBJECTIVE_MAP: Record<string, string> = {
  awareness: "OUTCOME_AWARENESS",
  leads: "OUTCOME_LEADS",
  sales: "OUTCOME_SALES",
  engagement: "OUTCOME_ENGAGEMENT",
  traffic: "OUTCOME_TRAFFIC",
};

/**
 * Creates a PAUSED campaign — deliberately not ACTIVE, so nothing spends
 * until the business owner reviews and activates it in Ads Manager. A real
 * campaign also needs an ad set (budget/targeting) and creative before it
 * can serve; this creates the campaign shell only.
 */
export async function createMetaCampaign(input: {
  accessToken: string;
  adAccountId: string;
  name: string;
  goal: string;
}): Promise<{ campaignId: string }> {
  const { accessToken, adAccountId, name, goal } = input;
  const body = new URLSearchParams({
    name,
    objective: OBJECTIVE_MAP[goal] ?? "OUTCOME_AWARENESS",
    status: "PAUSED",
    special_ad_categories: "[]",
    // Required as of a recent Graph API version (verified live, not in any
    // docs this code was originally written against) — budget lives on the
    // ad set here, not the campaign, so sharing between ad sets is moot;
    // false is the correct value whenever campaign-level budget isn't used.
    is_adset_budget_sharing_enabled: "false",
    access_token: accessToken,
  });
  const res = await fetch(`${GRAPH_URL}/act_${adAccountId}/campaigns`, { method: "POST", body });
  const data = await res.json();
  if (!res.ok || data.error) throw new Error(data.error?.message ?? "Couldn't create the Meta campaign");
  return { campaignId: data.id };
}

/**
 * Objective-appropriate optimization goal — Meta requires one that matches
 * the campaign's objective.
 *
 * LEADS without a pixel: We use LANDING_PAGE_VIEWS rather than raw
 * LINK_CLICKS. LINK_CLICKS counts anyone who taps the link (including
 * accidental and bot-like taps); LANDING_PAGE_VIEWS requires the actual
 * destination page to load, filtering out low-quality clicks and producing
 * meaningfully better lead quality. With a pixel, we upgrade to
 * OFFSITE_CONVERSIONS (handled in createMetaAdSet).
 *
 * SALES: same logic — LANDING_PAGE_VIEWS without pixel,
 * OFFSITE_CONVERSIONS with pixel.
 */
const OPTIMIZATION_GOAL: Record<string, string> = {
  awareness: "REACH",
  traffic: "LINK_CLICKS",
  engagement: "POST_ENGAGEMENT",
  leads: "LANDING_PAGE_VIEWS",
  sales: "LANDING_PAGE_VIEWS",
};

export interface AdSetTargeting {
  cityKeys: string[];
  ageMin: number;
  ageMax: number;
  genders: "all" | "male" | "female";
  interests?: Array<{ id: string; name: string }>;
  /** B2B layer (see findBusinessOwnerBehaviors) — ANDed with the interests, so only interested people who also run a business are reached. */
  businessBehaviors?: Array<{ id: string; name: string }>;
}

/**
 * Tracking tags Meta appends to every ad click. utm_id carries the real Meta
 * campaign id, which /api/public/lead-capture maps back to our campaign row —
 * without it, a lead couldn't be traced to the campaign that paid for it.
 */
export const META_URL_TAGS =
  "utm_source=facebook&utm_medium=paid_social&utm_campaign={{campaign.name}}&utm_id={{campaign.id}}&utm_term={{adset.id}}&utm_content={{ad.id}}";

export function buildMetaTargetingSpec(targeting: AdSetTargeting): Record<string, unknown> {
  // Meta only accepts ["home", "recent"] now (Marketing API v18+) — "lives
  // here only" can't be requested anymore.
  const geo: Record<string, unknown> = {
    location_types: ["home", "recent"],
  };
  if (targeting.cityKeys.length) {
    geo.cities = targeting.cityKeys.map((key) => ({ key, radius: 10, distance_unit: "mile" }));
  } else {
    geo.countries = ["IN"];
  }

  const targetingSpec: Record<string, unknown> = {
    geo_locations: geo,
    age_min: targeting.ageMin,
    age_max: targeting.ageMax,
    // Required as of a recent Graph API version (verified live) — Meta now
    // rejects ad sets without an explicit Advantage+ audience choice.
    // Disabled (0) so geo/age/gender targeting above is honored as-is,
    // instead of Meta silently expanding the audience beyond it.
    targeting_automation: { advantage_audience: 0 },
    // Facebook + Instagram only. Automatic placements also serve on Audience
    // Network (ads inside third-party apps) and Messenger — Audience Network
    // is the biggest source of accidental taps and bot form-fills.
    publisher_platforms: ["facebook", "instagram"],
  };
  if (targeting.genders === "male") targetingSpec.genders = [1];
  if (targeting.genders === "female") targetingSpec.genders = [2];

  // Entries inside one flexible_spec group are OR'd; separate groups are AND'd.
  const flexible: Array<Record<string, unknown>> = [];
  if (targeting.interests && targeting.interests.length > 0) {
    flexible.push({ interests: targeting.interests.map((i) => ({ id: i.id, name: i.name })) });
  }
  if (targeting.businessBehaviors && targeting.businessBehaviors.length > 0) {
    flexible.push({ behaviors: targeting.businessBehaviors.map((b) => ({ id: b.id, name: b.name })) });
  }
  if (flexible.length) targetingSpec.flexible_spec = flexible;
  return targetingSpec;
}

/** Ad set — the layer that actually carries budget, schedule, and targeting (who/where/how much). Always created PAUSED. */
export async function createMetaAdSet(input: {
  accessToken: string;
  adAccountId: string;
  campaignId: string;
  name: string;
  goal: string;
  dailyBudgetInr: number;
  targeting: AdSetTargeting;
  /** When a Meta Pixel is configured and firing real Lead events (see src/lib/social/metaConversions.ts), pass it so leads/sales ad sets optimize toward actual conversions instead of falling back to LINK_CLICKS. */
  pixelId?: string | null;
}): Promise<{ adSetId: string }> {
  const { accessToken, adAccountId, campaignId, name, goal, dailyBudgetInr, targeting, pixelId } = input;
  const canOptimizeForConversions = !!pixelId && (goal === "leads" || goal === "sales");
  const targetingSpec = buildMetaTargetingSpec(targeting);

  const body = new URLSearchParams({
    name,
    campaign_id: campaignId,
    daily_budget: String(Math.round(dailyBudgetInr * 100)), // Meta budgets are in the account currency's minor unit (paise for INR)
    billing_event: "IMPRESSIONS",
    optimization_goal: canOptimizeForConversions ? "OFFSITE_CONVERSIONS" : (OPTIMIZATION_GOAL[goal] ?? "LINK_CLICKS"),
    bid_strategy: "LOWEST_COST_WITHOUT_CAP",
    targeting: JSON.stringify(targetingSpec),
    status: "PAUSED",
    access_token: accessToken,
  });
  if (canOptimizeForConversions) {
    // "Lead" is only fired for submissions that pass the landing page's
    // qualifying questions (see /api/public/lead-capture), so this optimises
    // toward qualified enquiries, not every form-fill.
    body.set("promoted_object", JSON.stringify({ pixel_id: pixelId, custom_event_type: "LEAD" }));
  }
  const res = await fetch(`${GRAPH_URL}/act_${adAccountId}/adsets`, { method: "POST", body });
  const data = await res.json();
  if (!res.ok || data.error) throw new Error(data.error?.message ?? "Couldn't create the ad set");
  return { adSetId: data.id };
}

const CTA_MAP: Record<string, string> = {
  "shop now": "SHOP_NOW",
  "learn more": "LEARN_MORE",
  "sign up": "SIGN_UP",
  "get quote": "GET_QUOTE",
  "contact us": "CONTACT_US",
  "send message": "MESSAGE_PAGE",
  "message us": "MESSAGE_PAGE",
  "book now": "BOOK_TRAVEL",
  "download": "DOWNLOAD",
  "call now": "CALL_NOW",
  "apply now": "APPLY_NOW",
};

function resolveCta(cta: string): string {
  return CTA_MAP[cta.trim().toLowerCase()] ?? "LEARN_MORE";
}

/** The actual ad — creative (headline/body/image/destination) attached to the ad set. Always created PAUSED. */
export async function createMetaAd(input: {
  accessToken: string;
  adAccountId: string;
  adSetId: string;
  pageId: string;
  name: string;
  headline: string;
  primaryText: string;
  cta: string;
  imageUrl: string;
  destinationUrl: string;
}): Promise<{ adId: string }> {
  const { accessToken, adAccountId, adSetId, pageId, name, headline, primaryText, cta, imageUrl, destinationUrl } = input;

  const creative = {
    object_story_spec: {
      page_id: pageId,
      link_data: {
        message: primaryText,
        link: destinationUrl,
        picture: imageUrl,
        name: headline,
        call_to_action: { type: resolveCta(cta), value: { link: destinationUrl } },
      },
    },
    url_tags: META_URL_TAGS,
  };

  const body = new URLSearchParams({
    name,
    adset_id: adSetId,
    status: "PAUSED",
    creative: JSON.stringify(creative),
    access_token: accessToken,
  });
  const res = await fetch(`${GRAPH_URL}/act_${adAccountId}/ads`, { method: "POST", body });
  const data = await res.json();
  if (!res.ok || data.error) throw new Error(data.error?.message ?? "Couldn't create the ad");
  return { adId: data.id };
}

/**
 * Uploads a video to Meta from an already-hosted URL (e.g. Supabase
 * Storage) — Meta fetches it server-side rather than us proxying the
 * bytes. Processing is async: the returned id isn't servable until
 * pollMetaVideoStatus confirms "ready".
 */
export async function uploadMetaVideoFromUrl(input: { accessToken: string; adAccountId: string; videoUrl: string; name: string }): Promise<{ videoId: string }> {
  const { accessToken, adAccountId, videoUrl, name } = input;
  const body = new URLSearchParams({ file_url: videoUrl, name, access_token: accessToken });
  const res = await fetch(`${GRAPH_URL}/act_${adAccountId}/advideos`, { method: "POST", body });
  const data = await res.json();
  if (!res.ok || data.error) throw new Error(data.error?.message ?? "Couldn't upload the video to Meta");
  return { videoId: data.id };
}

/** Polls until Meta finishes transcoding an uploaded video, or gives up after ~2 minutes. */
export async function pollMetaVideoReady(accessToken: string, videoId: string): Promise<boolean> {
  for (let attempt = 0; attempt < 12; attempt++) {
    if (attempt > 0) await new Promise((r) => setTimeout(r, 10_000));
    const res = await fetch(`${GRAPH_URL}/${videoId}?fields=status&access_token=${accessToken}`);
    const data = await res.json();
    if (data.status?.video_status === "ready") return true;
    if (data.status?.video_status === "error") throw new Error("Meta failed to process the uploaded video");
  }
  return false;
}

/** The actual video ad — creative (headline/body/video/thumbnail/destination) attached to the ad set. Always created PAUSED. */
export async function createMetaVideoAd(input: {
  accessToken: string;
  adAccountId: string;
  adSetId: string;
  pageId: string;
  name: string;
  headline: string;
  primaryText: string;
  cta: string;
  videoId: string;
  thumbnailUrl: string;
  destinationUrl: string;
}): Promise<{ adId: string }> {
  const { accessToken, adAccountId, adSetId, pageId, name, headline, primaryText, cta, videoId, thumbnailUrl, destinationUrl } = input;

  const creative = {
    object_story_spec: {
      page_id: pageId,
      video_data: {
        video_id: videoId,
        title: headline,
        message: primaryText,
        image_url: thumbnailUrl,
        call_to_action: { type: resolveCta(cta), value: { link: destinationUrl } },
      },
    },
    url_tags: META_URL_TAGS,
  };

  const body = new URLSearchParams({
    name,
    adset_id: adSetId,
    status: "PAUSED",
    creative: JSON.stringify(creative),
    access_token: accessToken,
  });
  const res = await fetch(`${GRAPH_URL}/act_${adAccountId}/ads`, { method: "POST", body });
  const data = await res.json();
  if (!res.ok || data.error) throw new Error(data.error?.message ?? "Couldn't create the video ad");
  return { adId: data.id };
}

export interface MetaCampaignInsights {
  impressions: number;
  clicks: number;
  spend: number;
  ctr: number;
  reach: number;
  /** Real page loads after a click — far fewer than clicks when traffic is accidental. */
  landingPageViews: number;
  /** Lead events Meta attributed to this campaign (Pixel + Conversions API). */
  metaLeads: number;
  hasData: boolean;
}

function actionValue(actions: Array<{ action_type?: string; value?: string }> | undefined, types: string[]): number {
  let max = 0;
  for (const a of actions ?? []) {
    if (a.action_type && types.includes(a.action_type)) max = Math.max(max, Number(a.value ?? 0));
  }
  return max;
}

/**
 * Real performance data for a campaign via the ads_read permission. A
 * campaign that's never been activated (every campaign this app creates
 * starts PAUSED) legitimately has no insights rows yet — that's not an
 * error, it just means nothing has run. hasData distinguishes "zero
 * activity" from "the call itself failed", so the UI can show an honest
 * "not activated yet" state instead of a misleading all-zero chart.
 */
export async function getMetaCampaignInsights(accessToken: string, campaignId: string): Promise<MetaCampaignInsights> {
  const params = new URLSearchParams({
    fields: "impressions,clicks,spend,ctr,reach,actions",
    // Lifetime, to match the in-app lead counts — Meta's default is only the last 30 days.
    date_preset: "maximum",
    access_token: accessToken,
  });
  const res = await fetch(`${GRAPH_URL}/${campaignId}/insights?${params.toString()}`);
  const data = await res.json();
  if (!res.ok || data.error) throw new Error(data.error?.message ?? "Couldn't fetch campaign insights");

  const row = data.data?.[0];
  if (!row) return { impressions: 0, clicks: 0, spend: 0, ctr: 0, reach: 0, landingPageViews: 0, metaLeads: 0, hasData: false };
  return {
    impressions: Number(row.impressions ?? 0),
    clicks: Number(row.clicks ?? 0),
    spend: Number(row.spend ?? 0),
    ctr: Number(row.ctr ?? 0),
    reach: Number(row.reach ?? 0),
    landingPageViews: actionValue(row.actions, ["landing_page_view", "omni_landing_page_view"]),
    metaLeads: actionValue(row.actions, ["lead", "offsite_conversion.fb_pixel_lead", "onsite_conversion.lead_grouped"]),
    hasData: true,
  };
}

export interface AgeGenderBreakdownRow {
  age: string;
  gender: string;
  clicks: number;
  impressions: number;
  reach: number;
}

export interface RegionBreakdownRow {
  region: string;
  clicks: number;
  impressions: number;
  reach: number;
  spend: number;
}

/**
 * Meta's Insights API never returns who clicked — no names, no identity,
 * by design on every ad platform. This is the most granular legitimate
 * breakdown available: age+gender buckets and region (state-level for
 * India), the same data visible in Ads Manager's "Breakdown" dropdown.
 */
export async function getMetaCampaignAgeGenderBreakdown(accessToken: string, campaignId: string): Promise<AgeGenderBreakdownRow[]> {
  const params = new URLSearchParams({
    fields: "clicks,impressions,reach",
    breakdowns: "age,gender",
    access_token: accessToken,
  });
  const res = await fetch(`${GRAPH_URL}/${campaignId}/insights?${params.toString()}`);
  const data = await res.json();
  if (!res.ok || data.error) throw new Error(data.error?.message ?? "Couldn't fetch the age/gender breakdown");
  return (data.data ?? []).map((row: { age?: string; gender?: string; clicks?: string; impressions?: string; reach?: string }) => ({
    age: row.age ?? "Unknown",
    gender: row.gender ?? "unknown",
    clicks: Number(row.clicks ?? 0),
    impressions: Number(row.impressions ?? 0),
    reach: Number(row.reach ?? 0),
  }));
}

/** Region breakdown paginates on Meta's side for a campaign with many active regions — this follows every page rather than silently returning a partial list. */
export async function getMetaCampaignRegionBreakdown(accessToken: string, campaignId: string): Promise<RegionBreakdownRow[]> {
  const rows: RegionBreakdownRow[] = [];
  let url: string | null =
    `${GRAPH_URL}/${campaignId}/insights?` +
    new URLSearchParams({ fields: "clicks,impressions,reach,spend", breakdowns: "region", access_token: accessToken, limit: "200" }).toString();

  while (url) {
    const res: Response = await fetch(url);
    const data = await res.json();
    if (!res.ok || data.error) throw new Error(data.error?.message ?? "Couldn't fetch the region breakdown");
    for (const row of (data.data ?? []) as Array<{ region?: string; clicks?: string; impressions?: string; reach?: string; spend?: string }>) {
      rows.push({
        region: row.region ?? "Unknown",
        clicks: Number(row.clicks ?? 0),
        impressions: Number(row.impressions ?? 0),
        reach: Number(row.reach ?? 0),
        spend: Number(row.spend ?? 0),
      });
    }
    url = data.paging?.next ?? null;
  }
  return rows;
}

/**
 * Actually starts/stops the real campaign on Meta — this is the piece that
 * was missing: the app's "Pause"/"Activate" button previously only changed
 * our own database label, which could silently diverge from what the
 * campaign was actually doing (and spending) on Meta's side.
 */
export async function updateMetaCampaignStatus(accessToken: string, campaignId: string, status: "ACTIVE" | "PAUSED"): Promise<void> {
  const body = new URLSearchParams({ status, access_token: accessToken });
  const res = await fetch(`${GRAPH_URL}/${campaignId}`, { method: "POST", body });
  const data = await res.json();
  if (!res.ok || data.error) throw new Error(data.error?.message ?? "Couldn't update campaign status on Meta");
}

/**
 * Starts or stops delivery. This app creates the campaign, ad set and ad all
 * PAUSED, so switching only the campaign on leaves the ad set off and nothing
 * runs (what happened to a real campaign in Dec 2026). Starting therefore
 * switches on the ad set and, unless `keepAdPaused`, the ad too. Stopping only
 * needs the campaign.
 */
export async function setMetaCampaignDelivery(
  accessToken: string,
  ids: { campaignId: string; adSetId?: string | null; adId?: string | null },
  status: "ACTIVE" | "PAUSED",
  options: { keepAdPaused?: boolean } = {},
): Promise<void> {
  if (status === "PAUSED") {
    await updateMetaCampaignStatus(accessToken, ids.campaignId, "PAUSED");
    return;
  }
  // Children first, so the campaign never runs with an empty ad set in between.
  if (ids.adId && !options.keepAdPaused) await updateMetaAdStatus(accessToken, ids.adId, "ACTIVE");
  if (ids.adSetId) await updateMetaObjectStatus(accessToken, ids.adSetId, "ACTIVE", "Couldn't switch on the ad set on Meta");
  await updateMetaCampaignStatus(accessToken, ids.campaignId, "ACTIVE");
}

/** Sets when an ad set stops delivering, so a test can't keep spending after its planned days. */
export async function setMetaAdSetEndTime(accessToken: string, adSetId: string, endsAt: Date): Promise<void> {
  const body = new URLSearchParams({ end_time: String(Math.floor(endsAt.getTime() / 1000)), access_token: accessToken });
  const res = await fetch(`${GRAPH_URL}/${adSetId}`, { method: "POST", body });
  const data = await res.json();
  if (!res.ok || data.error) throw new Error(data.error?.message ?? "Couldn't set the ad set's end date on Meta");
}

async function updateMetaObjectStatus(accessToken: string, id: string, status: "ACTIVE" | "PAUSED", failure: string): Promise<void> {
  const body = new URLSearchParams({ status, access_token: accessToken });
  const res = await fetch(`${GRAPH_URL}/${id}`, { method: "POST", body });
  const data = await res.json();
  if (!res.ok || data.error) throw new Error(data.error?.message ?? failure);
}

export interface MetaDeliveryStatus {
  campaign: string | null;
  adSet: string | null;
  ad: string | null;
  /** Meta's reasons when the ad was rejected. */
  adReviewFeedback: string | null;
  /** When the ad set (or campaign) stops, ISO. */
  endsAt: string | null;
  startedAt: string | null;
}

/** Live on/off state of a campaign this app built (effective_status: what Meta is really doing). */
export async function getMetaDeliveryStatus(accessToken: string, ids: { campaignId: string; adSetId?: string | null; adId?: string | null }): Promise<MetaDeliveryStatus> {
  const read = async (id: string, fields: string) => {
    const res = await fetch(`${GRAPH_URL}/${id}?${new URLSearchParams({ fields, access_token: accessToken })}`);
    const data = await res.json();
    if (!res.ok || data.error) throw new Error(data.error?.message ?? "Couldn't read the campaign's status on Meta");
    return data as Record<string, unknown>;
  };
  const [campaign, adSet, ad] = await Promise.all([
    read(ids.campaignId, "effective_status,start_time,stop_time"),
    ids.adSetId ? read(ids.adSetId, "effective_status,start_time,end_time") : Promise.resolve(null),
    ids.adId ? read(ids.adId, "effective_status,ad_review_feedback") : Promise.resolve(null),
  ]);
  const feedback = ad?.ad_review_feedback as { global?: Record<string, string> } | undefined;
  return {
    campaign: (campaign.effective_status as string) ?? null,
    adSet: (adSet?.effective_status as string) ?? null,
    ad: (ad?.effective_status as string) ?? null,
    adReviewFeedback: feedback?.global ? Object.values(feedback.global).join(" ").slice(0, 500) : null,
    endsAt: ((adSet?.end_time ?? campaign.stop_time) as string | undefined) ?? null,
    startedAt: ((adSet?.start_time ?? campaign.start_time) as string | undefined) ?? null,
  };
}

/** IDs of the ads in a Meta campaign that are live right now (effective_status ACTIVE). */
export async function listActiveMetaAdIds(accessToken: string, campaignId: string): Promise<string[]> {
  const params = new URLSearchParams({ fields: "id,effective_status", limit: "200", access_token: accessToken });
  const res = await fetch(`${GRAPH_URL}/${campaignId}/ads?${params}`);
  const data = await res.json();
  if (!res.ok || data.error) throw new Error(data.error?.message ?? "Couldn't list the campaign's ads on Meta");
  return ((data.data ?? []) as Array<{ id: string; effective_status?: string }>).filter((a) => a.effective_status === "ACTIVE").map((a) => a.id);
}

/** Updates the daily budget on the ad set actually carrying it (campaigns created by this app don't use campaign-level budget — see createMetaAdSet). */
export async function updateMetaAdSetBudget(accessToken: string, adSetId: string, dailyBudgetInr: number): Promise<void> {
  const body = new URLSearchParams({ daily_budget: String(Math.round(dailyBudgetInr * 100)), access_token: accessToken });
  const res = await fetch(`${GRAPH_URL}/${adSetId}`, { method: "POST", body });
  const data = await res.json();
  if (!res.ok || data.error) throw new Error(data.error?.message ?? "Couldn't update the budget on Meta");
}

/** Pauses or resumes one ad (not the whole campaign) — used by approved AI recommendations. */
export async function updateMetaAdStatus(accessToken: string, adId: string, status: "ACTIVE" | "PAUSED"): Promise<void> {
  const body = new URLSearchParams({ status, access_token: accessToken });
  const res = await fetch(`${GRAPH_URL}/${adId}`, { method: "POST", body });
  const data = await res.json();
  if (!res.ok || data.error) throw new Error(data.error?.message ?? "Couldn't update the ad on Meta");
}

export interface MetaAdDailyRow {
  adId: string;
  adName: string;
  adSetId: string;
  date: string;
  impressions: number;
  clicks: number;
  spend: number;
  reach: number;
  frequency: number;
  landingPageViews: number;
  metaLeads: number;
}

/**
 * Per-ad, per-day results for one campaign (`since`/`until` are YYYY-MM-DD,
 * in the ad account's time zone). This is what the daily review compares
 * week over week — getMetaCampaignInsights only has lifetime totals.
 */
export async function getMetaAdDailyInsights(accessToken: string, campaignId: string, since: string, until: string): Promise<MetaAdDailyRow[]> {
  const rows: MetaAdDailyRow[] = [];
  let url: string | null =
    `${GRAPH_URL}/${campaignId}/insights?` +
    new URLSearchParams({
      level: "ad",
      time_increment: "1",
      time_range: JSON.stringify({ since, until }),
      fields: "ad_id,ad_name,adset_id,impressions,clicks,spend,reach,frequency,actions",
      limit: "500",
      access_token: accessToken,
    }).toString();

  while (url) {
    const res: Response = await fetch(url);
    const data = await res.json();
    if (!res.ok || data.error) throw new Error(data.error?.message ?? "Couldn't fetch daily ad insights");
    for (const row of (data.data ?? []) as Array<Record<string, unknown>>) {
      const actions = row.actions as Array<{ action_type?: string; value?: string }> | undefined;
      rows.push({
        adId: String(row.ad_id ?? ""),
        adName: String(row.ad_name ?? ""),
        adSetId: String(row.adset_id ?? ""),
        date: String(row.date_start ?? ""),
        impressions: Number(row.impressions ?? 0),
        clicks: Number(row.clicks ?? 0),
        spend: Number(row.spend ?? 0),
        reach: Number(row.reach ?? 0),
        frequency: Number(row.frequency ?? 0),
        landingPageViews: actionValue(actions, ["landing_page_view", "omni_landing_page_view"]),
        metaLeads: actionValue(actions, ["lead", "offsite_conversion.fb_pixel_lead", "onsite_conversion.lead_grouped"]),
      });
    }
    url = data.paging?.next ?? null;
  }
  return rows;
}
