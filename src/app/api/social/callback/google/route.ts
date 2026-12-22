import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { appUrl } from "@/lib/http/publicUrl";
import { createAdminClient } from "@/lib/supabase/admin";
import { exchangeGoogleCode, getYoutubeChannel, getGoogleUserEmail } from "@/lib/social/google";
import { parseOAuthState, OAUTH_NONCE_COOKIE } from "@/lib/social/oauthState";
import { checkOAuthCallback } from "@/lib/social/oauthCallback";

export async function GET(request: NextRequest) {
  const code = request.nextUrl.searchParams.get("code");
  const stateParam = request.nextUrl.searchParams.get("state");
  const errorParam = request.nextUrl.searchParams.get("error");

  const backTo = stateParam && parseOAuthState(stateParam)?.flow === "analytics" ? "/website" : "/social-accounts";
  if (errorParam) return NextResponse.redirect(appUrl(`${backTo}?error=${encodeURIComponent(errorParam)}`, request));
  if (!code || !stateParam) return NextResponse.redirect(appUrl(`${backTo}?error=missing_code`, request));

  // Genuine, fresh state for this flow; same signed-in person; still owner/admin of the business.
  const check = await checkOAuthCallback(request, ["google_ads", "analytics"]);
  if (!check.ok) return NextResponse.redirect(appUrl(`${backTo}?error=${check.error}`, request));
  const { state } = check;

  // Website & Tracking → Connect Google shares this callback URL (so no new
  // redirect URI has to be registered in Google Cloud); its state says so.
  if (state.flow === "analytics") {
    try {
      const redirectUri = `${process.env.NEXT_PUBLIC_APP_URL}/api/social/callback/google`;
      const tokens = await exchangeGoogleCode(code, redirectUri);
      const email = await getGoogleUserEmail(tokens.access_token);
      const admin = createAdminClient();
      await admin.from("social_accounts").upsert(
        {
          org_id: state.orgId,
          platform: "google_analytics",
          account_id: "google_analytics",
          account_name: "Google Analytics, Search Console & Tag Manager",
          account_username: email,
          account_avatar: null,
          account_type: "analytics",
          access_token: tokens.access_token,
          refresh_token: tokens.refresh_token ?? null,
          token_expires_at: new Date(Date.now() + tokens.expires_in * 1000).toISOString(),
          scopes: (tokens.scope ?? "").split(" ").filter(Boolean),
          is_active: true,
          last_synced_at: new Date().toISOString(),
          follower_count: 0,
          following_count: 0,
          post_count: 0,
        },
        { onConflict: "org_id,platform,account_id" },
      );
      const response = NextResponse.redirect(appUrl("/website?connected=google", request));
      response.cookies.delete(OAUTH_NONCE_COOKIE);
      return response;
    } catch (err) {
      const message = err instanceof Error ? err.message : "connection_failed";
      return NextResponse.redirect(appUrl(`/website?error=${encodeURIComponent(message)}`, request));
    }
  }

  try {
    const redirectUri = `${process.env.NEXT_PUBLIC_APP_URL}/api/social/callback/google`;
    const tokens = await exchangeGoogleCode(code, redirectUri);
    const channel = await getYoutubeChannel(tokens.access_token);

    const admin = createAdminClient();

    // Always store a "google_ads" row (this OAuth grant also carries the
    // adwords scope, used by the Ads Manager's Google Ads launch flow) even
    // if there's no YouTube channel on this account.
    await admin.from("social_accounts").upsert(
      {
        org_id: state.orgId,
        platform: "google_ads",
        account_id: "google_ads",
        account_name: "Google Ads",
        account_username: null,
        account_avatar: null,
        account_type: "ads",
        access_token: tokens.access_token,
        refresh_token: tokens.refresh_token ?? null,
        token_expires_at: new Date(Date.now() + tokens.expires_in * 1000).toISOString(),
        scopes: ["adwords"],
        is_active: true,
        last_synced_at: new Date().toISOString(),
        follower_count: 0,
        following_count: 0,
        post_count: 0,
      },
      { onConflict: "org_id,platform,account_id" },
    );

    if (channel) {
      await admin.from("social_accounts").upsert(
        {
          org_id: state.orgId,
          platform: "youtube",
          account_id: channel.id,
          account_name: channel.title,
          account_username: null,
          account_avatar: null,
          account_type: "channel",
          access_token: tokens.access_token,
          refresh_token: tokens.refresh_token ?? null,
          token_expires_at: new Date(Date.now() + tokens.expires_in * 1000).toISOString(),
          scopes: ["youtube.upload"],
          is_active: true,
          last_synced_at: new Date().toISOString(),
          follower_count: 0,
          following_count: 0,
          post_count: 0,
        },
        { onConflict: "org_id,platform,account_id" },
      );
    }

    const response = NextResponse.redirect(appUrl("/social-accounts?connected=google", request));
    response.cookies.delete(OAUTH_NONCE_COOKIE);
    return response;
  } catch (err) {
    const message = err instanceof Error ? err.message : "connection_failed";
    return NextResponse.redirect(appUrl(`/social-accounts?error=${encodeURIComponent(message)}`, request));
  }
}
