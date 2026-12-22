import type { NextRequest } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { requireOrgAccess, ADMIN_ROLES } from "@/lib/supabase/orgAccess";
import { getGoogleAccount, getFreshGoogleAccessToken } from "@/lib/google/tokens";
import { describeGoogleAdsCustomers, isGoogleAdsConfigured } from "@/lib/ads/googleAds";

/** Google Ads accounts this org's Google login can reach, and which one campaigns go to. */
export async function GET(request: NextRequest) {
  const orgId = request.nextUrl.searchParams.get("orgId");
  const access = await requireOrgAccess(orgId);
  if (!access.ok) return access.response;

  const admin = createAdminClient();
  const { data: org } = await admin.from("organizations").select("google_ads_customer_id, google_ads_conversion_send_to").eq("id", orgId as string).single();
  if (!isGoogleAdsConfigured()) return Response.json({ configured: false, connected: false, accounts: [] });

  const account = await getGoogleAccount(admin, orgId as string, "google_ads");
  if (!account) return Response.json({ configured: true, connected: false, accounts: [] });

  try {
    const token = await getFreshGoogleAccessToken(admin, account);
    const accounts = await describeGoogleAdsCustomers(token);
    return Response.json({
      configured: true,
      connected: true,
      accounts,
      selected: org?.google_ads_customer_id ?? null,
      conversionTracking: !!org?.google_ads_conversion_send_to,
    });
  } catch (err) {
    return Response.json({ configured: true, connected: true, accounts: [], error: err instanceof Error ? err.message : "Couldn't list Google Ads accounts" });
  }
}

export async function POST(request: NextRequest) {
  let body: { orgId?: string; customerId?: string };
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "Invalid request body" }, { status: 400 });
  }
  const access = await requireOrgAccess(body.orgId, ADMIN_ROLES);
  if (!access.ok) return access.response;
  const customerId = (body.customerId ?? "").replace(/-/g, "");
  if (!/^\d{6,12}$/.test(customerId)) return Response.json({ error: "Invalid Google Ads account" }, { status: 400 });

  const admin = createAdminClient();
  // A different account has its own conversion action; forget the old one so it's recreated there.
  const { error } = await admin
    .from("organizations")
    .update({ google_ads_customer_id: customerId, google_ads_conversion_action: null, google_ads_conversion_send_to: null })
    .eq("id", body.orgId as string);
  if (error) return Response.json({ error: error.message }, { status: 500 });
  return Response.json({ success: true });
}
