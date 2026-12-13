// Google Analytics 4 (Admin + Data APIs) and Search Console, read-only.
// Scopes: analytics.readonly, webmasters.readonly (see GOOGLE_ANALYTICS_SCOPES).

const ADMIN_API = "https://analyticsadmin.googleapis.com/v1beta";
const DATA_API = "https://analyticsdata.googleapis.com/v1beta";
const GSC_API = "https://www.googleapis.com/webmasters/v3";

async function googleJson<T>(url: string, accessToken: string, init: RequestInit = {}): Promise<T> {
  const res = await fetch(url, {
    ...init,
    headers: { Authorization: `Bearer ${accessToken}`, "Content-Type": "application/json", ...(init.headers ?? {}) },
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const message = data?.error?.message ?? `Google API error (${res.status})`;
    throw new Error(message);
  }
  return data as T;
}

// ─── GA4 properties ──────────────────────────────────────────────────────────

export interface Ga4Property {
  propertyId: string;
  name: string;
  account: string;
  measurementIds: string[];
  websiteUrls: string[];
}

export async function listGa4Properties(accessToken: string): Promise<Ga4Property[]> {
  const data = await googleJson<{
    accountSummaries?: Array<{ displayName?: string; propertySummaries?: Array<{ property: string; displayName?: string }> }>;
  }>(`${ADMIN_API}/accountSummaries?pageSize=200`, accessToken);

  const properties: Ga4Property[] = [];
  for (const account of data.accountSummaries ?? []) {
    for (const p of account.propertySummaries ?? []) {
      properties.push({ propertyId: p.property.replace("properties/", ""), name: p.displayName ?? p.property, account: account.displayName ?? "", measurementIds: [], websiteUrls: [] });
    }
  }

  // Web streams carry the G- ID and site URL, which is how a property is matched to the client's website.
  await Promise.all(
    properties.slice(0, 40).map(async (prop) => {
      try {
        const streams = await googleJson<{ dataStreams?: Array<{ webStreamData?: { measurementId?: string; defaultUri?: string } }> }>(
          `${ADMIN_API}/properties/${prop.propertyId}/dataStreams`,
          accessToken,
        );
        for (const s of streams.dataStreams ?? []) {
          if (s.webStreamData?.measurementId) prop.measurementIds.push(s.webStreamData.measurementId);
          if (s.webStreamData?.defaultUri) prop.websiteUrls.push(s.webStreamData.defaultUri);
        }
      } catch {
        // A property the user can see but not read streams for — still selectable.
      }
    }),
  );
  return properties;
}

// ─── GA4 report ──────────────────────────────────────────────────────────────

export interface Ga4Totals {
  activeUsers: number;
  newUsers: number;
  sessions: number;
  engagedSessions: number;
  engagementRate: number;
  averageSessionDuration: number;
  screenPageViews: number;
  keyEvents: number;
}

export interface Ga4Report {
  propertyId: string;
  days: number;
  current: Ga4Totals;
  previous: Ga4Totals;
  daily: Array<{ date: string; activeUsers: number; sessions: number; keyEvents: number }>;
  channels: Array<{ name: string; sessions: number; keyEvents: number; engagementRate: number }>;
  sourceMedium: Array<{ name: string; sessions: number; keyEvents: number }>;
  campaigns: Array<{ name: string; sessions: number; keyEvents: number }>;
  landingPages: Array<{ name: string; sessions: number; keyEvents: number; engagementRate: number }>;
  cities: Array<{ name: string; activeUsers: number }>;
  devices: Array<{ name: string; sessions: number }>;
}

const TOTAL_METRICS = ["activeUsers", "newUsers", "sessions", "engagedSessions", "engagementRate", "averageSessionDuration", "screenPageViews", "keyEvents"] as const;

interface RunReportResponse {
  rows?: Array<{ dimensionValues?: Array<{ value?: string }>; metricValues?: Array<{ value?: string }> }>;
}

function num(v: string | undefined): number {
  const n = Number(v ?? 0);
  return Number.isFinite(n) ? n : 0;
}

function emptyTotals(): Ga4Totals {
  return { activeUsers: 0, newUsers: 0, sessions: 0, engagedSessions: 0, engagementRate: 0, averageSessionDuration: 0, screenPageViews: 0, keyEvents: 0 };
}

function topRows<K extends string>(report: RunReportResponse | undefined, keys: K[]): Array<{ name: string } & Record<K, number>> {
  return (report?.rows ?? []).map((row) => {
    const out = { name: row.dimensionValues?.[0]?.value ?? "(not set)" } as { name: string } & Record<K, number>;
    keys.forEach((k, i) => {
      (out as Record<string, number | string>)[k] = num(row.metricValues?.[i]?.value);
    });
    return out;
  });
}

export async function runGa4Report(accessToken: string, propertyId: string, days = 28): Promise<Ga4Report> {
  const current = { startDate: `${days}daysAgo`, endDate: "yesterday" };
  const previous = { startDate: `${days * 2}daysAgo`, endDate: `${days + 1}daysAgo` };
  const top = (dimension: string, metrics: string[], limit = 10) => ({
    dateRanges: [current],
    dimensions: [{ name: dimension }],
    metrics: metrics.map((name) => ({ name })),
    orderBys: [{ metric: { metricName: metrics[0] }, desc: true }],
    limit,
  });

  const [first, second] = await Promise.all([
    googleJson<{ reports?: RunReportResponse[] }>(`${DATA_API}/properties/${propertyId}:batchRunReports`, accessToken, {
      method: "POST",
      body: JSON.stringify({
        requests: [
          { dateRanges: [current, previous], metrics: TOTAL_METRICS.map((name) => ({ name })) },
          { dateRanges: [current], dimensions: [{ name: "date" }], metrics: [{ name: "activeUsers" }, { name: "sessions" }, { name: "keyEvents" }], orderBys: [{ dimension: { dimensionName: "date" } }], limit: 400 },
          top("sessionDefaultChannelGroup", ["sessions", "keyEvents", "engagementRate"]),
          top("landingPagePlusQueryString", ["sessions", "keyEvents", "engagementRate"]),
          top("city", ["activeUsers"]),
        ],
      }),
    }),
    googleJson<{ reports?: RunReportResponse[] }>(`${DATA_API}/properties/${propertyId}:batchRunReports`, accessToken, {
      method: "POST",
      body: JSON.stringify({
        requests: [top("sessionSourceMedium", ["sessions", "keyEvents"]), top("sessionCampaignName", ["sessions", "keyEvents"]), top("deviceCategory", ["sessions"], 5)],
      }),
    }),
  ]);

  const [totalsReport, dailyReport, channelReport, landingReport, cityReport] = first.reports ?? [];
  const [sourceReport, campaignReport, deviceReport] = second.reports ?? [];

  // With two date ranges and no dimensions, GA4 adds a "date_range_N" dimension to each row.
  const totals = { current: emptyTotals(), previous: emptyTotals() };
  for (const row of totalsReport?.rows ?? []) {
    const range = row.dimensionValues?.[0]?.value === "date_range_1" ? "previous" : "current";
    TOTAL_METRICS.forEach((metric, i) => {
      totals[range][metric] = num(row.metricValues?.[i]?.value);
    });
  }

  return {
    propertyId,
    days,
    current: totals.current,
    previous: totals.previous,
    daily: (dailyReport?.rows ?? []).map((row) => {
      const d = row.dimensionValues?.[0]?.value ?? "";
      return {
        date: d.length === 8 ? `${d.slice(0, 4)}-${d.slice(4, 6)}-${d.slice(6, 8)}` : d,
        activeUsers: num(row.metricValues?.[0]?.value),
        sessions: num(row.metricValues?.[1]?.value),
        keyEvents: num(row.metricValues?.[2]?.value),
      };
    }),
    channels: topRows(channelReport, ["sessions", "keyEvents", "engagementRate"]),
    sourceMedium: topRows(sourceReport, ["sessions", "keyEvents"]),
    campaigns: topRows(campaignReport, ["sessions", "keyEvents"]).filter((c) => c.name !== "(not set)" && c.name !== "(direct)"),
    landingPages: topRows(landingReport, ["sessions", "keyEvents", "engagementRate"]),
    cities: topRows(cityReport, ["activeUsers"]),
    devices: topRows(deviceReport, ["sessions"]),
  };
}

// ─── Search Console ──────────────────────────────────────────────────────────

export interface SearchConsoleSite {
  siteUrl: string;
  permissionLevel: string;
}

export async function listSearchConsoleSites(accessToken: string): Promise<SearchConsoleSite[]> {
  const data = await googleJson<{ siteEntry?: SearchConsoleSite[] }>(`${GSC_API}/sites`, accessToken);
  return (data.siteEntry ?? []).filter((s) => s.permissionLevel !== "siteUnverifiedUser");
}

export interface SearchConsoleReport {
  siteUrl: string;
  startDate: string;
  endDate: string;
  totals: { clicks: number; impressions: number; ctr: number; position: number };
  daily: Array<{ date: string; clicks: number; impressions: number }>;
  queries: Array<{ query: string; clicks: number; impressions: number; ctr: number; position: number }>;
  pages: Array<{ page: string; clicks: number; impressions: number; position: number }>;
}

function isoDaysAgo(days: number): string {
  return new Date(Date.now() - days * 86_400_000).toISOString().slice(0, 10);
}

export async function querySearchConsole(accessToken: string, siteUrl: string, days = 28): Promise<SearchConsoleReport> {
  // Search Console data lands ~2-3 days late, so the window ends 3 days ago.
  const endDate = isoDaysAgo(3);
  const startDate = isoDaysAgo(days + 2);
  const url = `${GSC_API}/sites/${encodeURIComponent(siteUrl)}/searchAnalytics/query`;
  type Rows = { rows?: Array<{ keys?: string[]; clicks?: number; impressions?: number; ctr?: number; position?: number }> };
  const query = (body: Record<string, unknown>) => googleJson<Rows>(url, accessToken, { method: "POST", body: JSON.stringify({ startDate, endDate, ...body }) });

  const [totals, daily, queries, pages] = await Promise.all([
    query({}),
    query({ dimensions: ["date"], rowLimit: 500 }),
    query({ dimensions: ["query"], rowLimit: 15 }),
    query({ dimensions: ["page"], rowLimit: 10 }),
  ]);

  const t = totals.rows?.[0];
  return {
    siteUrl,
    startDate,
    endDate,
    totals: { clicks: t?.clicks ?? 0, impressions: t?.impressions ?? 0, ctr: t?.ctr ?? 0, position: t?.position ?? 0 },
    daily: (daily.rows ?? []).map((r) => ({ date: r.keys?.[0] ?? "", clicks: r.clicks ?? 0, impressions: r.impressions ?? 0 })),
    queries: (queries.rows ?? []).map((r) => ({ query: r.keys?.[0] ?? "", clicks: r.clicks ?? 0, impressions: r.impressions ?? 0, ctr: r.ctr ?? 0, position: r.position ?? 0 })),
    pages: (pages.rows ?? []).map((r) => ({ page: r.keys?.[0] ?? "", clicks: r.clicks ?? 0, impressions: r.impressions ?? 0, position: r.position ?? 0 })),
  };
}

/** Best-guess match of a Google property/site to the client's website domain. */
export function matchesDomain(candidate: string, domain: string): boolean {
  const clean = candidate.toLowerCase().replace(/^sc-domain:/, "").replace(/^https?:\/\//, "").replace(/^www\./, "").replace(/\/.*$/, "");
  return clean === domain || clean.endsWith(`.${domain}`) || domain.endsWith(`.${clean}`);
}
