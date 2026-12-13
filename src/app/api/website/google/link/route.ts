import type { NextRequest } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { requireOrgAccess, MARKETING_ROLES } from "@/lib/supabase/orgAccess";

/** Saves which GA4 property, Search Console site and GTM container belong to this website. */
export async function POST(request: NextRequest) {
  let body: {
    orgId?: string;
    websiteId?: string;
    ga4PropertyId?: string | null;
    ga4PropertyName?: string | null;
    gscSiteUrl?: string | null;
    gtmContainerPath?: string | null;
    gtmPublicId?: string | null;
  };
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "Invalid request body" }, { status: 400 });
  }
  const access = await requireOrgAccess(body.orgId, MARKETING_ROLES);
  if (!access.ok) return access.response;
  if (!body.websiteId) return Response.json({ error: "websiteId is required" }, { status: 400 });

  if (body.ga4PropertyId && !/^\d{5,15}$/.test(body.ga4PropertyId)) return Response.json({ error: "Invalid GA4 property" }, { status: 400 });
  if (body.gtmContainerPath && !/^accounts\/\d+\/containers\/\d+$/.test(body.gtmContainerPath)) return Response.json({ error: "Invalid GTM container" }, { status: 400 });

  const admin = createAdminClient();
  const { data, error } = await admin
    .from("org_websites")
    .update({
      ga4_property_id: body.ga4PropertyId || null,
      ga4_property_name: body.ga4PropertyName || null,
      gsc_site_url: body.gscSiteUrl || null,
      gtm_container_path: body.gtmContainerPath || null,
      ...(body.gtmPublicId ? { gtm_public_id: body.gtmPublicId } : {}),
      updated_at: new Date().toISOString(),
    })
    .eq("id", body.websiteId)
    .eq("org_id", body.orgId as string)
    .select("*")
    .single();
  if (error) return Response.json({ error: error.message }, { status: 500 });
  return Response.json({ website: data });
}
