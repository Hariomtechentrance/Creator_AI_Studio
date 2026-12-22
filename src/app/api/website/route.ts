import type { NextRequest } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { requireOrgAccess, MARKETING_ROLES } from "@/lib/supabase/orgAccess";
import { scanWebsite } from "@/lib/web/siteScan";
import { normalizeWebsiteUrl, domainOf, UnsafeUrlError } from "@/lib/web/safeFetch";
import type { Json } from "@/types/database";

export const maxDuration = 60;

/** The org's connected websites. */
export async function GET(request: NextRequest) {
  const orgId = request.nextUrl.searchParams.get("orgId");
  const access = await requireOrgAccess(orgId);
  if (!access.ok) return access.response;

  const { data, error } = await access.supabase.from("org_websites").select("*").eq("org_id", orgId as string).order("created_at");
  if (error) return Response.json({ error: error.message }, { status: 500 });
  return Response.json({ websites: data ?? [] });
}

/** Connects a website (or rescans it): reads the live site and records which tracking tags really fire. */
export async function POST(request: NextRequest) {
  let body: { orgId?: string; url?: string };
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "Invalid request body" }, { status: 400 });
  }

  const access = await requireOrgAccess(body.orgId, MARKETING_ROLES);
  if (!access.ok) return access.response;
  const orgId = body.orgId as string;

  let url: URL;
  try {
    url = normalizeWebsiteUrl(body.url ?? "");
  } catch (err) {
    return Response.json({ error: err instanceof Error ? err.message : "Invalid website address" }, { status: 400 });
  }

  const admin = createAdminClient();
  const [{ data: org }, { count: metaCampaigns }, { count: googleCampaigns }] = await Promise.all([
    admin.from("organizations").select("*").eq("id", orgId).single(),
    admin.from("campaigns").select("id", { count: "exact", head: true }).eq("org_id", orgId).eq("performance->>launched_platform", "facebook"),
    admin.from("campaigns").select("id", { count: "exact", head: true }).eq("org_id", orgId).eq("performance->>launched_platform", "google_ads"),
  ]);
  if (!org) return Response.json({ error: "Business not found" }, { status: 404 });

  try {
    const scan = await scanWebsite(url.toString(), {
      ga4MeasurementId: org.ga4_measurement_id,
      metaPixelId: org.meta_pixel_id,
      gtmContainerId: org.gtm_container_id,
      googleAdsSendTo: org.google_ads_conversion_send_to,
      runsMetaAds: (metaCampaigns ?? 0) > 0,
      runsGoogleAds: (googleCampaigns ?? 0) > 0,
    });
    const finalUrl = new URL(scan.finalUrl);
    const domain = domainOf(finalUrl);

    const { data: website, error } = await admin
      .from("org_websites")
      .upsert(
        {
          org_id: orgId,
          url: `${finalUrl.protocol}//${finalUrl.host}/`,
          domain,
          scan: scan as unknown as Json,
          scanned_at: scan.fetchedAt,
          gtm_public_id: scan.tracking.gtm[0] ?? null,
          created_by: access.userId,
          updated_at: new Date().toISOString(),
        },
        { onConflict: "org_id,domain" },
      )
      .select("*")
      .single();
    if (error) return Response.json({ error: error.message }, { status: 500 });

    if (!org.website) await admin.from("organizations").update({ website: `${finalUrl.protocol}//${finalUrl.host}` }).eq("id", orgId);

    return Response.json({ website });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Couldn't read the website";
    return Response.json({ error: err instanceof UnsafeUrlError ? message : `Couldn't read ${url.hostname}: ${message}` }, { status: 400 });
  }
}

export async function DELETE(request: NextRequest) {
  const orgId = request.nextUrl.searchParams.get("orgId");
  const id = request.nextUrl.searchParams.get("id");
  const access = await requireOrgAccess(orgId, MARKETING_ROLES);
  if (!access.ok) return access.response;
  if (!id) return Response.json({ error: "id is required" }, { status: 400 });

  const admin = createAdminClient();
  const { error } = await admin.from("org_websites").delete().eq("id", id).eq("org_id", orgId as string);
  if (error) return Response.json({ error: error.message }, { status: 500 });
  return Response.json({ success: true });
}
