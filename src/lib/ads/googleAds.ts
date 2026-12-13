// Google Ads API (REST). Version-pinned: Google releases a new major version
// about every 3 months and turns each off about a year later. v26 was the
// latest on 2026-12-13 and is supported until November 2027; if calls start
// failing with "version not supported", bump GOOGLE_ADS_API_VERSION and
// check https://developers.google.com/google-ads/api/docs/sunset-dates.
const GOOGLE_ADS_API_VERSION = "v26";
const BASE_URL = `https://googleads.googleapis.com/${GOOGLE_ADS_API_VERSION}`;

/** India — used when a plan names no cities Google recognises. */
export const GEO_INDIA = "geoTargetConstants/2356";
export const LANGUAGE_ENGLISH = "languageConstants/1000";
export const LEAD_CONVERSION_NAME = "Qualified lead (Deployra)";

export function isGoogleAdsConfigured(): boolean {
  const token = process.env.GOOGLE_ADS_DEVELOPER_TOKEN;
  return !!token && !token.startsWith("your_");
}

function cleanId(id: string | null | undefined): string {
  return (id ?? "").replace(/-/g, "").trim();
}

function managerId(): string {
  const id = cleanId(process.env.GOOGLE_ADS_LOGIN_CUSTOMER_ID);
  return id && !id.startsWith("your_") ? id : "";
}

function headers(accessToken: string, loginCustomerId?: string): Record<string, string> {
  const h: Record<string, string> = {
    Authorization: `Bearer ${accessToken}`,
    "developer-token": process.env.GOOGLE_ADS_DEVELOPER_TOKEN as string,
    "Content-Type": "application/json",
  };
  // Only when reaching a client account through a manager (MCC) account.
  const login = cleanId(loginCustomerId) || managerId();
  if (login) h["login-customer-id"] = login;
  return h;
}

interface GoogleAdsErrorBody {
  error?: { message?: string; details?: Array<{ errors?: Array<{ message?: string; trigger?: { stringValue?: string } }> }> };
}

function errorMessage(data: GoogleAdsErrorBody, status: number): string {
  const detail = data.error?.details?.flatMap((d) => d.errors ?? [])[0];
  if (detail?.message) return detail.trigger?.stringValue ? `${detail.message} ("${detail.trigger.stringValue}")` : detail.message;
  return data.error?.message ?? `Google Ads API error (${status})`;
}

async function adsPost<T>(accessToken: string, path: string, body: unknown, loginCustomerId?: string): Promise<T> {
  const res = await fetch(`${BASE_URL}/${path}`, { method: "POST", headers: headers(accessToken, loginCustomerId), body: JSON.stringify(body) });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(errorMessage(data, res.status));
  return data as T;
}

/** Runs a GAQL query, following every page. */
export async function searchGaql<T = Record<string, unknown>>(accessToken: string, customerId: string, query: string, loginCustomerId?: string): Promise<T[]> {
  const rows: T[] = [];
  let pageToken: string | undefined;
  do {
    const data = await adsPost<{ results?: T[]; nextPageToken?: string }>(
      accessToken,
      `customers/${cleanId(customerId)}/googleAds:search`,
      pageToken ? { query, pageToken } : { query },
      loginCustomerId,
    );
    rows.push(...(data.results ?? []));
    pageToken = data.nextPageToken;
  } while (pageToken);
  return rows;
}

// ─── Accounts ────────────────────────────────────────────────────────────────

export async function listAccessibleGoogleAdsCustomers(accessToken: string): Promise<string[]> {
  const res = await fetch(`${BASE_URL}/customers:listAccessibleCustomers`, { headers: headers(accessToken) });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(errorMessage(data, res.status));
  return (data.resourceNames ?? []).map((r: string) => r.replace("customers/", ""));
}

export interface GoogleAdsCustomer {
  id: string;
  name: string;
  manager: boolean;
  currency: string;
  timeZone: string;
  testAccount: boolean;
}

export async function describeGoogleAdsCustomers(accessToken: string): Promise<GoogleAdsCustomer[]> {
  const ids = (await listAccessibleGoogleAdsCustomers(accessToken)).slice(0, 25);
  const described = await Promise.all(
    ids.map(async (id): Promise<GoogleAdsCustomer | null> => {
      try {
        const [row] = await searchGaql<{ customer?: { id?: string; descriptiveName?: string; manager?: boolean; currencyCode?: string; timeZone?: string; testAccount?: boolean } }>(
          accessToken,
          id,
          "SELECT customer.id, customer.descriptive_name, customer.manager, customer.currency_code, customer.time_zone, customer.test_account FROM customer LIMIT 1",
          managerId() || id,
        );
        const c = row?.customer;
        return { id, name: c?.descriptiveName || `Account ${id}`, manager: !!c?.manager, currency: c?.currencyCode ?? "INR", timeZone: c?.timeZone ?? "", testAccount: !!c?.testAccount };
      } catch {
        return null;
      }
    }),
  );
  return described.filter((c): c is GoogleAdsCustomer => c !== null);
}

// ─── Planning helpers ────────────────────────────────────────────────────────

/** Turns city/state names into Google location targets, e.g. "Pune" → geoTargetConstants/1007788. */
export async function suggestGeoTargets(accessToken: string, names: string[], countryCode = "IN"): Promise<Array<{ name: string; resourceName: string }>> {
  if (names.length === 0) return [];
  const data = await adsPost<{
    geoTargetConstantSuggestions?: Array<{ searchTerm?: string; geoTargetConstant?: { resourceName?: string; name?: string; status?: string; countryCode?: string; targetType?: string } }>;
  }>(accessToken, "geoTargetConstants:suggest", { locale: "en", countryCode, locationNames: { names: names.slice(0, 25) } });

  const picked = new Map<string, { name: string; resourceName: string }>();
  for (const s of data.geoTargetConstantSuggestions ?? []) {
    const g = s.geoTargetConstant;
    const term = (s.searchTerm ?? "").toLowerCase();
    if (!g?.resourceName || g.status !== "ENABLED" || g.countryCode !== countryCode || picked.has(term)) continue;
    picked.set(term, { name: g.name ?? term, resourceName: g.resourceName });
  }
  return [...new Map([...picked.values()].map((v) => [v.resourceName, v])).values()];
}

export interface KeywordIdea {
  text: string;
  avgMonthlySearches: number;
  competition: string;
  lowBid: number;
  highBid: number;
}

/** Keyword Planner ideas with search volume. Needs a developer token with Basic access or higher. */
export async function generateKeywordIdeas(
  accessToken: string,
  customerId: string,
  seeds: string[],
  options: { url?: string; geoTargets?: string[] } = {},
): Promise<KeywordIdea[]> {
  const keywords = seeds.map((s) => s.trim()).filter(Boolean).slice(0, 20);
  const seed = options.url && keywords.length ? { keywordAndUrlSeed: { url: options.url, keywords } } : options.url ? { urlSeed: { url: options.url } } : { keywordSeed: { keywords } };
  const data = await adsPost<{
    results?: Array<{ text?: string; keywordIdeaMetrics?: { avgMonthlySearches?: string; competition?: string; lowTopOfPageBidMicros?: string; highTopOfPageBidMicros?: string } }>;
  }>(accessToken, `customers/${cleanId(customerId)}:generateKeywordIdeas`, {
    language: LANGUAGE_ENGLISH,
    geoTargetConstants: options.geoTargets?.length ? options.geoTargets : [GEO_INDIA],
    keywordPlanNetwork: "GOOGLE_SEARCH",
    includeAdultKeywords: false,
    ...seed,
  });
  return (data.results ?? []).map((r) => ({
    text: r.text ?? "",
    avgMonthlySearches: Number(r.keywordIdeaMetrics?.avgMonthlySearches ?? 0),
    competition: r.keywordIdeaMetrics?.competition ?? "UNSPECIFIED",
    lowBid: Number(r.keywordIdeaMetrics?.lowTopOfPageBidMicros ?? 0) / 1e6,
    highBid: Number(r.keywordIdeaMetrics?.highTopOfPageBidMicros ?? 0) / 1e6,
  }));
}

// ─── Conversion tracking ─────────────────────────────────────────────────────

export interface LeadConversion {
  resourceName: string;
  /** e.g. "AW-123456789/AbC-dEfGhIjK" — what gtag sends the conversion to. */
  sendTo: string | null;
}

function parseSendTo(snippets: Array<{ eventSnippet?: string; globalSiteTag?: string }> | undefined): string | null {
  for (const s of snippets ?? []) {
    const m = (s.eventSnippet ?? "").match(/send_to['"]?\s*:\s*['"](AW-\d+\/[\w-]+)['"]/);
    if (m) return m[1];
  }
  return null;
}

/**
 * The website conversion action that qualified landing-page leads are
 * reported to (same "qualified only" rule as the Meta Lead event), created on
 * first use. Google Ads bids for these instead of raw clicks.
 */
export async function ensureLeadConversionAction(accessToken: string, customerId: string): Promise<LeadConversion> {
  const find = async () => {
    const rows = await searchGaql<{ conversionAction?: { resourceName?: string; tagSnippets?: Array<{ eventSnippet?: string }> } }>(
      accessToken,
      customerId,
      `SELECT conversion_action.resource_name, conversion_action.tag_snippets FROM conversion_action WHERE conversion_action.name = '${LEAD_CONVERSION_NAME}' AND conversion_action.status != 'REMOVED'`,
    );
    const ca = rows[0]?.conversionAction;
    return ca?.resourceName ? { resourceName: ca.resourceName, sendTo: parseSendTo(ca.tagSnippets) } : null;
  };

  const existing = await find();
  if (existing) return existing;

  await adsPost(accessToken, `customers/${cleanId(customerId)}/conversionActions:mutate`, {
    operations: [
      {
        create: {
          name: LEAD_CONVERSION_NAME,
          type: "WEBPAGE",
          category: "SUBMIT_LEAD_FORM",
          status: "ENABLED",
          countingType: "ONE_PER_CLICK",
          valueSettings: { defaultValue: 1, alwaysUseDefaultValue: true },
        },
      },
    ],
  });
  const created = await find();
  if (!created) throw new Error("Created the conversion action but couldn't read it back");
  return created;
}

// ─── Campaign creation ───────────────────────────────────────────────────────

export interface GoogleSearchCampaignInput {
  accessToken: string;
  customerId: string;
  name: string;
  /** In the account's currency. */
  dailyBudget: number;
  finalUrl: string;
  headlines: string[];
  descriptions: string[];
  path1?: string;
  path2?: string;
  keywords: string[];
  negativeKeywords: string[];
  geoTargets: string[];
  languages?: string[];
  /** Bid for conversions when the lead conversion action exists; otherwise manual CPC at this max bid. */
  biddingForConversions: boolean;
  maxCpc?: number;
}

export interface GoogleSearchCampaignResult {
  campaignResourceName: string;
  campaignId: string;
  budgetResourceName: string;
  adGroupResourceName: string;
}

export const RSA_LIMITS = { headline: 30, description: 90, path: 15, keyword: 80, minHeadlines: 3, maxHeadlines: 15, minDescriptions: 2, maxDescriptions: 4 };

/**
 * Creates a complete Search campaign in one atomic request — budget,
 * campaign, locations, language, negative keywords, ad group, keywords and a
 * responsive search ad. All or nothing: a rejected keyword or headline fails
 * the whole request instead of leaving half a campaign behind. The campaign
 * is created PAUSED; nothing spends until someone turns it on.
 */
export async function createGoogleSearchCampaign(input: GoogleSearchCampaignInput): Promise<GoogleSearchCampaignResult> {
  const cid = cleanId(input.customerId);
  const budgetRn = `customers/${cid}/campaignBudgets/-1`;
  const campaignRn = `customers/${cid}/campaigns/-2`;
  const adGroupRn = `customers/${cid}/adGroups/-3`;

  const headlines = input.headlines.filter((h) => h.length <= RSA_LIMITS.headline).slice(0, RSA_LIMITS.maxHeadlines);
  const descriptions = input.descriptions.filter((d) => d.length <= RSA_LIMITS.description).slice(0, RSA_LIMITS.maxDescriptions);
  if (headlines.length < RSA_LIMITS.minHeadlines) throw new Error("A search ad needs at least 3 headlines of 30 characters or fewer");
  if (descriptions.length < RSA_LIMITS.minDescriptions) throw new Error("A search ad needs at least 2 descriptions of 90 characters or fewer");
  if (input.keywords.length === 0) throw new Error("A search campaign needs at least one keyword");

  const maxCpcMicros = String(Math.round(Math.max(1, input.maxCpc ?? 30) * 1e6));
  const mutateOperations: unknown[] = [
    {
      campaignBudgetOperation: {
        create: {
          resourceName: budgetRn,
          name: `${input.name} budget ${Date.now()}`,
          amountMicros: String(Math.round(input.dailyBudget * 1e6)),
          deliveryMethod: "STANDARD",
          explicitlyShared: false,
        },
      },
    },
    {
      campaignOperation: {
        create: {
          resourceName: campaignRn,
          name: input.name,
          status: "PAUSED",
          advertisingChannelType: "SEARCH",
          campaignBudget: budgetRn,
          networkSettings: { targetGoogleSearch: true, targetSearchNetwork: false, targetContentNetwork: false, targetPartnerSearchNetwork: false },
          // People in the targeted cities, not people merely interested in them — same lead-quality rule as the Meta targeting.
          geoTargetTypeSetting: { positiveGeoTargetType: "PRESENCE" },
          containsEuPoliticalAdvertising: "DOES_NOT_CONTAIN_EU_POLITICAL_ADVERTISING",
          ...(input.biddingForConversions ? { maximizeConversions: {} } : { manualCpc: { enhancedCpcEnabled: false } }),
        },
      },
    },
    ...(input.geoTargets.length ? input.geoTargets : [GEO_INDIA]).map((geoTargetConstant) => ({
      campaignCriterionOperation: { create: { campaign: campaignRn, location: { geoTargetConstant } } },
    })),
    ...(input.languages?.length ? input.languages : [LANGUAGE_ENGLISH]).map((languageConstant) => ({
      campaignCriterionOperation: { create: { campaign: campaignRn, language: { languageConstant } } },
    })),
    ...input.negativeKeywords.map((text) => ({
      campaignCriterionOperation: { create: { campaign: campaignRn, negative: true, keyword: { text, matchType: "PHRASE" } } },
    })),
    {
      adGroupOperation: {
        create: {
          resourceName: adGroupRn,
          name: `${input.name} - main`,
          campaign: campaignRn,
          status: "ENABLED",
          type: "SEARCH_STANDARD",
          ...(input.biddingForConversions ? {} : { cpcBidMicros: maxCpcMicros }),
        },
      },
    },
    ...input.keywords.map((text) => ({
      adGroupCriterionOperation: { create: { adGroup: adGroupRn, status: "ENABLED", keyword: { text, matchType: "PHRASE" } } },
    })),
    {
      adGroupAdOperation: {
        create: {
          adGroup: adGroupRn,
          status: "ENABLED",
          ad: {
            finalUrls: [input.finalUrl],
            responsiveSearchAd: {
              headlines: headlines.map((text) => ({ text })),
              descriptions: descriptions.map((text) => ({ text })),
              ...(input.path1 ? { path1: input.path1 } : {}),
              ...(input.path1 && input.path2 ? { path2: input.path2 } : {}),
            },
          },
        },
      },
    },
  ];

  const data = await adsPost<{ mutateOperationResponses?: Array<Record<string, { resourceName?: string } | undefined>> }>(
    input.accessToken,
    `customers/${cid}/googleAds:mutate`,
    { mutateOperations },
  );

  const find = (key: string) => data.mutateOperationResponses?.find((r) => r[key]?.resourceName)?.[key]?.resourceName ?? "";
  const campaignResourceName = find("campaignResult");
  if (!campaignResourceName) throw new Error("Google Ads didn't return the new campaign");
  return {
    campaignResourceName,
    campaignId: campaignResourceName.split("/").pop() ?? "",
    budgetResourceName: find("campaignBudgetResult"),
    adGroupResourceName: find("adGroupResult"),
  };
}

// ─── Changes after launch ────────────────────────────────────────────────────

export async function setGoogleCampaignStatus(accessToken: string, customerId: string, campaignResourceName: string, status: "ENABLED" | "PAUSED"): Promise<void> {
  await adsPost(accessToken, `customers/${cleanId(customerId)}/campaigns:mutate`, {
    operations: [{ update: { resourceName: campaignResourceName, status }, updateMask: "status" }],
  });
}

export async function setGoogleCampaignBudget(accessToken: string, customerId: string, budgetResourceName: string, dailyBudget: number): Promise<void> {
  await adsPost(accessToken, `customers/${cleanId(customerId)}/campaignBudgets:mutate`, {
    operations: [{ update: { resourceName: budgetResourceName, amountMicros: String(Math.round(dailyBudget * 1e6)) }, updateMask: "amountMicros" }],
  });
}

// ─── Reporting ───────────────────────────────────────────────────────────────

export interface GoogleAdGroupDailyRow {
  adGroupId: string;
  adGroupName: string;
  date: string;
  impressions: number;
  clicks: number;
  cost: number;
  conversions: number;
}

/** Per-day, per-ad-group metrics for one campaign. Dates are YYYY-MM-DD in the account's time zone. */
export async function getGoogleCampaignDailyMetrics(accessToken: string, customerId: string, campaignId: string, since: string, until: string): Promise<GoogleAdGroupDailyRow[]> {
  if (!/^\d+$/.test(campaignId) || !/^\d{4}-\d{2}-\d{2}$/.test(since) || !/^\d{4}-\d{2}-\d{2}$/.test(until)) throw new Error("Invalid campaign or date range");
  const rows = await searchGaql<{
    adGroup?: { id?: string; name?: string };
    segments?: { date?: string };
    metrics?: { impressions?: string; clicks?: string; costMicros?: string; conversions?: number };
  }>(
    accessToken,
    customerId,
    `SELECT ad_group.id, ad_group.name, segments.date, metrics.impressions, metrics.clicks, metrics.cost_micros, metrics.conversions FROM ad_group WHERE campaign.id = ${campaignId} AND segments.date BETWEEN '${since}' AND '${until}'`,
  );
  return rows.map((r) => ({
    adGroupId: r.adGroup?.id ?? "",
    adGroupName: r.adGroup?.name ?? "",
    date: r.segments?.date ?? "",
    impressions: Number(r.metrics?.impressions ?? 0),
    clicks: Number(r.metrics?.clicks ?? 0),
    cost: Number(r.metrics?.costMicros ?? 0) / 1e6,
    conversions: Number(r.metrics?.conversions ?? 0),
  }));
}
