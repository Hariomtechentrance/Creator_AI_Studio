import { fetchPublicPage, normalizeWebsiteUrl, type FetchedPage } from "@/lib/web/safeFetch";

// Reads a client's website the way a browser would see it on first load and
// reports (1) which tracking tags are really installed — directly in the HTML
// or inside their Google Tag Manager container — and (2) what the business
// says about itself, for the AI to turn into a brand profile.
//
// GTM containers are public JavaScript (googletagmanager.com/gtm.js?id=...),
// so the IDs configured inside them (GA4, Google Ads, Meta Pixel) can be read
// without the client granting any access.

export interface TrackingIds {
  gtm: string[];
  ga4: string[];
  googleAds: string[];
  universalAnalytics: string[];
  metaPixel: string[];
  linkedin: string[];
  tiktok: string[];
  clarity: string[];
  hotjar: string[];
}

export interface GtmContainerScan {
  id: string;
  found: boolean;
  ga4: string[];
  googleAds: string[];
  metaPixel: string[];
  universalAnalytics: string[];
  error?: string;
}

export interface ScanIssue {
  severity: "critical" | "warning" | "info";
  title: string;
  detail: string;
}

export interface ScannedPage {
  url: string;
  title: string;
  text: string;
}

export interface SiteScan {
  requestedUrl: string;
  finalUrl: string;
  fetchedAt: string;
  httpStatus: number;
  https: boolean;
  title: string;
  description: string;
  siteName: string;
  ogImage: string;
  themeColor: string;
  lang: string;
  canonical: string;
  noindex: boolean;
  hasViewport: boolean;
  h1: string[];
  structuredData: { types: string[]; name?: string; telephone?: string; address?: string };
  contacts: { phones: string[]; emails: string[] };
  tracking: TrackingIds;
  gtmContainers: GtmContainerScan[];
  /** Union of IDs found in the HTML and inside GTM — what actually fires. */
  effective: Pick<TrackingIds, "ga4" | "googleAds" | "metaPixel" | "universalAnalytics">;
  pages: ScannedPage[];
  issues: ScanIssue[];
}

const MAX_SUBPAGES = 3;
const PAGE_TEXT_LIMIT = 6000;
const SUBPAGE_HINTS = ["about", "service", "product", "solution", "pricing", "price", "plan", "shop", "collection", "menu", "course", "contact", "what-we-do", "offer"];

function uniq(values: string[]): string[] {
  return [...new Set(values.filter(Boolean))];
}

function matchAll(text: string, pattern: RegExp, group = 1): string[] {
  const out: string[] = [];
  for (const m of text.matchAll(pattern)) if (m[group]) out.push(m[group]);
  return uniq(out);
}

export function decodeEntities(text: string): string {
  return text
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)));
}

function attr(tag: string, name: string): string {
  const m = tag.match(new RegExp(`\\b${name}\\s*=\\s*("([^"]*)"|'([^']*)'|([^\\s>]+))`, "i"));
  return decodeEntities((m?.[2] ?? m?.[3] ?? m?.[4] ?? "").trim());
}

function metaContent(html: string, key: string): string {
  for (const m of html.matchAll(/<meta\b[^>]*>/gi)) {
    const tag = m[0];
    const name = (attr(tag, "name") || attr(tag, "property")).toLowerCase();
    if (name === key) return attr(tag, "content");
  }
  return "";
}

/** Visible text of a page: drops scripts/styles/svg, keeps headings and body copy. */
export function extractVisibleText(html: string, limit = PAGE_TEXT_LIMIT): string {
  const body = html
    .replace(/<!--[\s\S]*?-->/g, " ")
    .replace(/<(script|style|noscript|svg|template|iframe|head)\b[\s\S]*?<\/\1>/gi, " ")
    .replace(/<(br|\/p|\/div|\/li|\/h[1-6]|\/section|\/tr)\b[^>]*>/gi, "\n")
    .replace(/<[^>]+>/g, " ");
  const text = decodeEntities(body)
    .split("\n")
    .map((line) => line.replace(/\s+/g, " ").trim())
    .filter((line) => line.length > 1)
    .join("\n");
  return text.length > limit ? `${text.slice(0, limit)}…` : text;
}

/** Tracking IDs in a chunk of HTML or JavaScript. */
export function detectTrackingIds(source: string): TrackingIds {
  return {
    gtm: matchAll(source, /\b(GTM-[A-Z0-9]{4,10})\b/g),
    // Only IDs in a tag-loading context, so "G-SHOCK" in body copy isn't a false positive.
    ga4: matchAll(source, /(?:gtag\/js\?id=|config['"]?\s*,\s*['"]|["'=:\s\\]+)(G-[A-Z0-9]{6,12})\b/g),
    googleAds: uniq([
      ...matchAll(source, /\b(AW-\d{6,12})\b/g),
      // GTM's classic "Google Ads Conversion Tracking" tag stores the bare number.
      ...matchAll(source, /vtp_conversionId\\?"\s*:\s*\\?"(\d{6,12})\\?"/g).map((id) => `AW-${id}`),
    ]),
    universalAnalytics: matchAll(source, /\b(UA-\d{4,10}-\d{1,4})\b/g),
    metaPixel: uniq([
      ...matchAll(source, /fbq\(\s*\\?['"]init\\?['"]\s*,\s*\\?['"](\d{10,20})\\?['"]/g),
      ...matchAll(source, /facebook\.com\/tr\?id=(\d{10,20})/g),
    ]),
    linkedin: matchAll(source, /_linkedin_partner_id\s*=\s*\\?["']?(\d{4,12})/g),
    tiktok: matchAll(source, /ttq\.load\(\s*\\?['"]([A-Z0-9]{10,30})\\?['"]/g),
    clarity: matchAll(source, /clarity\.ms\/tag\/["'+\s]*([a-z0-9]{6,15})/gi),
    hotjar: matchAll(source, /hjid\s*:\s*(\d{5,10})/g),
  };
}

function scriptSources(html: string): string {
  // Inline script bodies + script src URLs + noscript pixels — where tags live.
  const parts: string[] = [];
  for (const m of html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)) {
    parts.push(attr(`<x ${m[1]}>`, "src"), m[2]);
  }
  for (const m of html.matchAll(/<noscript\b[\s\S]*?<\/noscript>/gi)) parts.push(m[0]);
  for (const m of html.matchAll(/<iframe\b[^>]*>/gi)) parts.push(attr(m[0], "src"));
  return parts.join("\n");
}

function parseStructuredData(html: string): SiteScan["structuredData"] {
  const types: string[] = [];
  let name: string | undefined;
  let telephone: string | undefined;
  let address: string | undefined;
  for (const m of html.matchAll(/<script\b[^>]*application\/ld\+json[^>]*>([\s\S]*?)<\/script>/gi)) {
    try {
      const parsed = JSON.parse(m[1].trim());
      const nodes: unknown[] = Array.isArray(parsed) ? parsed : Array.isArray(parsed?.["@graph"]) ? parsed["@graph"] : [parsed];
      for (const node of nodes) {
        if (!node || typeof node !== "object") continue;
        const n = node as Record<string, unknown>;
        const t = n["@type"];
        for (const type of Array.isArray(t) ? t : [t]) if (typeof type === "string") types.push(type);
        if (!name && typeof n.name === "string" && /Organization|Business|Store|Restaurant|Service|Corporation/i.test(String(t))) name = n.name;
        if (!telephone && typeof n.telephone === "string") telephone = n.telephone;
        if (!address && n.address && typeof n.address === "object") {
          const a = n.address as Record<string, unknown>;
          address = [a.streetAddress, a.addressLocality, a.addressRegion, a.postalCode].filter((x) => typeof x === "string").join(", ") || undefined;
        }
      }
    } catch {
      // Malformed JSON-LD is common; skip it.
    }
  }
  return { types: uniq(types).slice(0, 12), name, telephone, address };
}

function pickSubpages(html: string, base: URL): string[] {
  const candidates = new Map<string, number>();
  for (const m of html.matchAll(/<a\b[^>]*>/gi)) {
    const href = attr(m[0], "href");
    if (!href || href.startsWith("#") || /^(mailto|tel|javascript|whatsapp):/i.test(href)) continue;
    let url: URL;
    try {
      url = new URL(href, base);
    } catch {
      continue;
    }
    if (url.hostname.replace(/^www\./, "") !== base.hostname.replace(/^www\./, "")) continue;
    if (/\.(pdf|jpe?g|png|gif|webp|svg|zip|mp4|docx?)$/i.test(url.pathname)) continue;
    url.hash = "";
    url.search = "";
    const path = url.pathname.toLowerCase();
    if (path === "/" || path === base.pathname.toLowerCase()) continue;
    if (/terms|privacy|policy|refund|return|shipping|cookie|login|signin|sign-in|register|cart|checkout|account|career|job/.test(path)) continue;
    const hint = SUBPAGE_HINTS.findIndex((h) => path.includes(h));
    if (hint === -1) continue;
    const key = url.toString();
    const depthPenalty = path.split("/").filter(Boolean).length;
    candidates.set(key, Math.min(candidates.get(key) ?? Infinity, hint * 10 + depthPenalty));
  }
  return [...candidates.entries()].sort((a, b) => a[1] - b[1]).slice(0, MAX_SUBPAGES).map(([url]) => url);
}

async function scanGtmContainer(id: string): Promise<GtmContainerScan> {
  try {
    const page = await fetchPublicPage(`https://www.googletagmanager.com/gtm.js?id=${encodeURIComponent(id)}`, { maxBytes: 4 * 1024 * 1024 });
    if (page.status !== 200) return { id, found: false, ga4: [], googleAds: [], metaPixel: [], universalAnalytics: [], error: `Google returned ${page.status} — this container may not exist or isn't published` };
    const ids = detectTrackingIds(page.body);
    return { id, found: true, ga4: ids.ga4, googleAds: ids.googleAds, metaPixel: ids.metaPixel, universalAnalytics: ids.universalAnalytics };
  } catch (err) {
    return { id, found: false, ga4: [], googleAds: [], metaPixel: [], universalAnalytics: [], error: err instanceof Error ? err.message : "Couldn't load the container" };
  }
}

export interface ExpectedTracking {
  ga4MeasurementId?: string | null;
  metaPixelId?: string | null;
  gtmContainerId?: string | null;
  googleAdsSendTo?: string | null;
  runsMetaAds?: boolean;
  runsGoogleAds?: boolean;
}

export function buildScanIssues(scan: Omit<SiteScan, "issues">, expected: ExpectedTracking = {}): ScanIssue[] {
  const issues: ScanIssue[] = [];
  const { effective } = scan;

  if (scan.httpStatus >= 400) issues.push({ severity: "critical", title: `The site returned HTTP ${scan.httpStatus}`, detail: "Visitors and ad reviewers may be seeing an error page." });
  if (!scan.https) issues.push({ severity: "critical", title: "The site isn't on HTTPS", detail: "Browsers mark it as not secure, and Google Ads and Meta can reject ads that link to it." });
  if (scan.noindex) issues.push({ severity: "critical", title: "Search engines are told not to index this page", detail: "A robots \"noindex\" tag hides the site from Google search results." });

  if (effective.ga4.length === 0) {
    issues.push({
      severity: "critical",
      title: "Google Analytics 4 isn't installed",
      detail: effective.universalAnalytics.length
        ? `Only old Universal Analytics (${effective.universalAnalytics.join(", ")}) was found. Google shut it down in 2024, so no visits are being measured.`
        : "No GA4 measurement ID was found in the page or the GTM container, so website visits and conversions aren't being measured.",
    });
  } else if (effective.ga4.length > 1) {
    issues.push({ severity: "warning", title: `${effective.ga4.length} GA4 IDs fire on the page`, detail: `${effective.ga4.join(", ")} — make sure this is intended; duplicates can double-count visits.` });
  }

  if (effective.metaPixel.length === 0) {
    issues.push({
      severity: expected.runsMetaAds ? "critical" : "warning",
      title: "Meta Pixel isn't installed",
      detail: expected.runsMetaAds
        ? "You run Meta ads, but this site can't report visits or leads back to Meta, so Meta can't optimise for people who actually convert here."
        : "Without the pixel you can't retarget site visitors on Facebook/Instagram or measure ad conversions.",
    });
  }
  if (expected.metaPixelId && effective.metaPixel.length > 0 && !effective.metaPixel.includes(expected.metaPixelId)) {
    issues.push({ severity: "warning", title: "A different Meta Pixel is installed", detail: `The site fires ${effective.metaPixel.join(", ")}, but Settings uses ${expected.metaPixelId}. Conversions may be going to the wrong pixel.` });
  }
  if (expected.ga4MeasurementId && effective.ga4.length > 0 && !effective.ga4.includes(expected.ga4MeasurementId)) {
    issues.push({ severity: "info", title: "Settings use a different GA4 ID", detail: `The site fires ${effective.ga4.join(", ")}, but Settings uses ${expected.ga4MeasurementId}.` });
  }

  if (effective.googleAds.length === 0) {
    issues.push({
      severity: expected.runsGoogleAds ? "critical" : "info",
      title: "No Google Ads tag",
      detail: expected.runsGoogleAds
        ? "You run Google Ads, but this site has no Google Ads tag, so Google can't count conversions or optimise bids."
        : "Needed only if you'll run Google Ads that send people to this website.",
    });
  }

  if (scan.tracking.gtm.length > 1) issues.push({ severity: "warning", title: `${scan.tracking.gtm.length} GTM containers on one page`, detail: `${scan.tracking.gtm.join(", ")} — tags may fire twice.` });
  for (const c of scan.gtmContainers) if (!c.found) issues.push({ severity: "warning", title: `GTM container ${c.id} couldn't be loaded`, detail: c.error ?? "It may be unpublished." });

  if (!scan.title) issues.push({ severity: "warning", title: "Home page has no title", detail: "The title is what shows in Google results and browser tabs." });
  else if (scan.title.length > 65) issues.push({ severity: "info", title: "Home page title is long", detail: `${scan.title.length} characters; Google usually cuts titles off around 60.` });
  if (!scan.description) issues.push({ severity: "warning", title: "No meta description", detail: "Google will pick random text from the page as the search snippet." });
  if (!scan.hasViewport) issues.push({ severity: "warning", title: "Not set up for mobile", detail: "There's no viewport tag, so phones show the desktop layout zoomed out. Most ad clicks are on mobile." });
  if (scan.h1.length === 0) issues.push({ severity: "info", title: "No main heading (H1)", detail: "A clear H1 helps both visitors and search engines understand the page." });
  if (scan.contacts.phones.length === 0 && scan.contacts.emails.length === 0) issues.push({ severity: "info", title: "No clickable phone or email found", detail: "A tap-to-call or email link makes it easier for ad visitors to contact you." });

  return issues;
}

/** Scans the home page plus up to 3 informative subpages (about/services/pricing/contact). */
export async function scanWebsite(input: string, expected: ExpectedTracking = {}): Promise<SiteScan> {
  const start = normalizeWebsiteUrl(input);
  const home: FetchedPage = await fetchPublicPage(start);
  const finalUrl = new URL(home.finalUrl);
  const html = home.body;

  const tracking = detectTrackingIds(scriptSources(html));
  const gtmContainers = await Promise.all(tracking.gtm.slice(0, 3).map(scanGtmContainer));
  const effective = {
    ga4: uniq([...tracking.ga4, ...gtmContainers.flatMap((c) => c.ga4)]),
    googleAds: uniq([...tracking.googleAds, ...gtmContainers.flatMap((c) => c.googleAds)]),
    metaPixel: uniq([...tracking.metaPixel, ...gtmContainers.flatMap((c) => c.metaPixel)]),
    universalAnalytics: uniq([...tracking.universalAnalytics, ...gtmContainers.flatMap((c) => c.universalAnalytics)]),
  };

  const titleMatch = html.match(/<title\b[^>]*>([\s\S]*?)<\/title>/i);
  const title = decodeEntities((titleMatch?.[1] ?? "").replace(/\s+/g, " ").trim());
  const robots = metaContent(html, "robots").toLowerCase();
  const canonicalTag = [...html.matchAll(/<link\b[^>]*>/gi)].map((m) => m[0]).find((t) => attr(t, "rel").toLowerCase() === "canonical");
  const htmlTag = html.match(/<html\b[^>]*>/i)?.[0] ?? "";

  const subpageUrls = pickSubpages(html, finalUrl);
  const subpages = await Promise.all(
    subpageUrls.map(async (url): Promise<ScannedPage | null> => {
      try {
        const page = await fetchPublicPage(url, { timeoutMs: 8000, maxBytes: 2 * 1024 * 1024 });
        if (page.status >= 400 || !/html/i.test(page.contentType)) return null;
        const t = page.body.match(/<title\b[^>]*>([\s\S]*?)<\/title>/i)?.[1] ?? "";
        return { url: page.finalUrl, title: decodeEntities(t.replace(/\s+/g, " ").trim()), text: extractVisibleText(page.body) };
      } catch {
        return null;
      }
    }),
  );

  const allHtml = html;
  const base: Omit<SiteScan, "issues"> = {
    requestedUrl: home.requestedUrl,
    finalUrl: home.finalUrl,
    fetchedAt: new Date().toISOString(),
    httpStatus: home.status,
    https: finalUrl.protocol === "https:",
    title,
    description: metaContent(html, "description") || metaContent(html, "og:description"),
    siteName: metaContent(html, "og:site_name"),
    ogImage: metaContent(html, "og:image"),
    themeColor: metaContent(html, "theme-color"),
    lang: attr(htmlTag, "lang"),
    canonical: canonicalTag ? attr(canonicalTag, "href") : "",
    noindex: robots.includes("noindex"),
    hasViewport: !!metaContent(html, "viewport"),
    h1: [...html.matchAll(/<h1\b[^>]*>([\s\S]*?)<\/h1>/gi)].map((m) => extractVisibleText(m[1], 200)).filter(Boolean).slice(0, 5),
    structuredData: parseStructuredData(html),
    contacts: {
      phones: matchAll(allHtml, /href=["']tel:([+\d\s()-]{7,20})["']/gi).map((p) => p.trim()).slice(0, 5),
      emails: matchAll(allHtml, /href=["']mailto:([^"'?\s]+@[^"'?\s]+)["'?]/gi).slice(0, 5),
    },
    tracking,
    gtmContainers,
    effective,
    pages: [
      { url: home.finalUrl, title, text: extractVisibleText(html) },
      ...subpages.filter((p): p is ScannedPage => p !== null),
    ],
  };

  return { ...base, issues: buildScanIssues(base, expected) };
}
