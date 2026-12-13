import type { NextRequest } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { requireOrgAccess } from "@/lib/supabase/orgAccess";
import { getGoogleAccount, getFreshGoogleAccessToken } from "@/lib/google/tokens";
import { listGa4Properties, listSearchConsoleSites, matchesDomain } from "@/lib/google/analytics";
import { listGtmContainers } from "@/lib/google/tagManager";

export const maxDuration = 60;

/**
 * What the connected Google account can see — GA4 properties, Search Console
 * sites, GTM containers — each with a suggested match for the website's domain.
 */
export async function GET(request: NextRequest) {
  const orgId = request.nextUrl.searchParams.get("orgId");
  const websiteId = request.nextUrl.searchParams.get("websiteId");
  const access = await requireOrgAccess(orgId);
  if (!access.ok) return access.response;

  const admin = createAdminClient();
  const account = await getGoogleAccount(admin, orgId as string, "google_analytics");
  if (!account) return Response.json({ connected: false });

  let domain = "";
  let gtmPublicId = "";
  if (websiteId) {
    const { data: website } = await access.supabase.from("org_websites").select("domain, gtm_public_id").eq("id", websiteId).eq("org_id", orgId as string).maybeSingle();
    domain = website?.domain ?? "";
    gtmPublicId = website?.gtm_public_id ?? "";
  }

  let token: string;
  try {
    token = await getFreshGoogleAccessToken(admin, account);
  } catch (err) {
    return Response.json({ connected: true, email: account.account_username, error: err instanceof Error ? err.message : "Google connection expired" });
  }

  const settle = async <T,>(fn: () => Promise<T>): Promise<{ items: T | []; error?: string }> => {
    try {
      return { items: await fn() };
    } catch (err) {
      return { items: [], error: err instanceof Error ? err.message : "Request failed" };
    }
  };

  const [ga4, gsc, gtm] = await Promise.all([settle(() => listGa4Properties(token)), settle(() => listSearchConsoleSites(token)), settle(() => listGtmContainers(token))]);

  const ga4Items = ga4.items as Awaited<ReturnType<typeof listGa4Properties>>;
  const gscItems = gsc.items as Awaited<ReturnType<typeof listSearchConsoleSites>>;
  const gtmItems = gtm.items as Awaited<ReturnType<typeof listGtmContainers>>;

  return Response.json({
    connected: true,
    email: account.account_username,
    ga4: { properties: ga4Items, error: ga4.error, suggested: domain ? ga4Items.find((p) => p.websiteUrls.some((u) => matchesDomain(u, domain)))?.propertyId ?? null : null },
    searchConsole: {
      sites: gscItems,
      error: gsc.error,
      // Prefer the whole-domain property over a single URL prefix.
      suggested: domain ? (gscItems.find((s) => s.siteUrl === `sc-domain:${domain}`) ?? gscItems.find((s) => matchesDomain(s.siteUrl, domain)))?.siteUrl ?? null : null,
    },
    tagManager: {
      containers: gtmItems,
      error: gtm.error,
      suggested: (gtmPublicId ? gtmItems.find((c) => c.publicId === gtmPublicId) : domain ? gtmItems.find((c) => c.domains.some((d) => matchesDomain(d, domain))) : undefined)?.path ?? null,
    },
  });
}
