import type { NextRequest } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { requireOrgAccess } from "@/lib/supabase/orgAccess";
import { getGoogleAccount, getFreshGoogleAccessToken } from "@/lib/google/tokens";
import { runGa4Report, querySearchConsole } from "@/lib/google/analytics";
import { auditGtmContainer } from "@/lib/google/tagManager";

export const maxDuration = 60;

/** Live website report: GA4 traffic, Search Console search performance, and a GTM audit. Each part fails on its own. */
export async function GET(request: NextRequest) {
  const orgId = request.nextUrl.searchParams.get("orgId");
  const websiteId = request.nextUrl.searchParams.get("websiteId");
  const days = Math.min(90, Math.max(7, Number(request.nextUrl.searchParams.get("days") ?? 28) || 28));
  const access = await requireOrgAccess(orgId);
  if (!access.ok) return access.response;
  if (!websiteId) return Response.json({ error: "websiteId is required" }, { status: 400 });

  const { data: website } = await access.supabase.from("org_websites").select("*").eq("id", websiteId).eq("org_id", orgId as string).maybeSingle();
  if (!website) return Response.json({ error: "Website not found" }, { status: 404 });

  const admin = createAdminClient();
  const account = await getGoogleAccount(admin, orgId as string, "google_analytics");
  if (!account) return Response.json({ connected: false });

  let token: string;
  try {
    token = await getFreshGoogleAccessToken(admin, account);
  } catch (err) {
    return Response.json({ connected: true, error: err instanceof Error ? err.message : "Google connection expired" });
  }

  const run = async <T,>(enabled: boolean, fn: () => Promise<T>): Promise<{ data: T | null; error?: string }> => {
    if (!enabled) return { data: null };
    try {
      return { data: await fn() };
    } catch (err) {
      return { data: null, error: err instanceof Error ? err.message : "Request failed" };
    }
  };

  const [ga4, searchConsole, tagManager] = await Promise.all([
    run(!!website.ga4_property_id, () => runGa4Report(token, website.ga4_property_id as string, days)),
    run(!!website.gsc_site_url, () => querySearchConsole(token, website.gsc_site_url as string, days)),
    run(!!website.gtm_container_path, () => auditGtmContainer(token, website.gtm_container_path as string)),
  ]);

  return Response.json({ connected: true, days, ga4, searchConsole, tagManager });
}
