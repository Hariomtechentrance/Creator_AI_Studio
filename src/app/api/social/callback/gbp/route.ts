import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { appUrl } from "@/lib/http/publicUrl";
import { createAdminClient } from "@/lib/supabase/admin";
import { exchangeGoogleCode } from "@/lib/social/google";
import { listGbpLocations } from "@/lib/social/googleBusinessProfile";
import { OAUTH_NONCE_COOKIE } from "@/lib/social/oauthState";
import { checkOAuthCallback } from "@/lib/social/oauthCallback";

export async function GET(request: NextRequest) {
  const code = request.nextUrl.searchParams.get("code");
  const stateParam = request.nextUrl.searchParams.get("state");
  const errorParam = request.nextUrl.searchParams.get("error");

  if (errorParam) return NextResponse.redirect(appUrl(`/business-profile?error=${encodeURIComponent(errorParam)}`, request));
  if (!code || !stateParam) return NextResponse.redirect(appUrl("/business-profile?error=missing_code", request));

  // Genuine, fresh state for this flow; same signed-in person; still owner/admin of the business.
  const check = await checkOAuthCallback(request, ["gbp"]);
  if (!check.ok) return NextResponse.redirect(appUrl(`/business-profile?error=${check.error}`, request));
  const { state } = check;

  try {
    const redirectUri = `${process.env.NEXT_PUBLIC_APP_URL}/api/social/callback/gbp`;
    // Reuse the shared Google token exchange (same client id/secret as YouTube/Ads).
    const tokens = await exchangeGoogleCode(code, redirectUri);
    const locations = await listGbpLocations(tokens.access_token);

    if (locations.length === 0) {
      return NextResponse.redirect(appUrl("/business-profile?error=gbp_no_locations", request));
    }

    const admin = createAdminClient();
    for (const loc of locations) {
      // account_id stores the full resource name (accounts/{a}/locations/{l}) so
      // later review/SEO calls can use it directly without re-deriving the parent account.
      await admin.from("social_accounts").upsert(
        {
          org_id: state.orgId,
          platform: "google_business",
          account_id: loc.resource,
          account_name: loc.title,
          account_username: loc.address || null,
          account_avatar: null,
          account_type: "location",
          access_token: tokens.access_token,
          refresh_token: tokens.refresh_token ?? null,
          token_expires_at: new Date(Date.now() + tokens.expires_in * 1000).toISOString(),
          scopes: ["business.manage"],
          is_active: true,
          last_synced_at: new Date().toISOString(),
          follower_count: 0,
          following_count: 0,
          post_count: 0,
        },
        { onConflict: "org_id,platform,account_id" },
      );
      // Remember the public review link and place ID straight away.
      const { data: saved } = await admin.from("social_accounts").select("id").eq("org_id", state.orgId).eq("platform", "google_business").eq("account_id", loc.resource).single();
      if (saved) {
        await admin.from("gbp_settings").upsert(
          { social_account_id: saved.id, org_id: state.orgId, place_id: loc.placeId, review_link: loc.newReviewUri, maps_link: loc.mapsUri, updated_at: new Date().toISOString() },
          { onConflict: "social_account_id" },
        );
      }
    }

    const response = NextResponse.redirect(appUrl("/business-profile?connected=1", request));
    response.cookies.delete(OAUTH_NONCE_COOKIE);
    return response;
  } catch (err) {
    const message = err instanceof Error ? err.message : "connection_failed";
    return NextResponse.redirect(appUrl(`/business-profile?error=${encodeURIComponent(message)}`, request));
  }
}
