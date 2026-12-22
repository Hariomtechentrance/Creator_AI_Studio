import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { appUrl } from "@/lib/http/publicUrl";
import { createAdminClient } from "@/lib/supabase/admin";
import { exchangeMetaCode, getMetaPages, getMetaUser } from "@/lib/social/meta";
import { OAUTH_NONCE_COOKIE } from "@/lib/social/oauthState";
import { checkOAuthCallback } from "@/lib/social/oauthCallback";

export async function GET(request: NextRequest) {
  const code = request.nextUrl.searchParams.get("code");
  const stateParam = request.nextUrl.searchParams.get("state");
  const errorParam = request.nextUrl.searchParams.get("error");

  if (errorParam) {
    return NextResponse.redirect(appUrl(`/social-accounts?error=${encodeURIComponent(errorParam)}`, request));
  }
  if (!code || !stateParam) {
    return NextResponse.redirect(appUrl("/social-accounts?error=missing_code", request));
  }

  // Genuine, fresh state for this flow; same signed-in person; still owner/admin of the business.
  const check = await checkOAuthCallback(request, ["meta"]);
  if (!check.ok) return NextResponse.redirect(appUrl(`/social-accounts?error=${check.error}`, request));
  const { state } = check;

  try {
    const redirectUri = `${process.env.NEXT_PUBLIC_APP_URL}/api/social/callback/meta`;
    const userAccessToken = await exchangeMetaCode(code, redirectUri);
    const pages = await getMetaPages(userAccessToken);
    const metaUser = await getMetaUser(userAccessToken);

    const admin = createAdminClient();

    // Ad-account-level operations (listing ad accounts, creating
    // campaigns/ad sets/ads) need the USER token — the ads_management scope
    // lives on it, not on a per-Page token. Page tokens (stored below) are
    // only good for posting content and referencing a page_id in ad
    // creative, not for calling /act_{id}/... endpoints directly.
    await admin.from("social_accounts").upsert(
      {
        org_id: state.orgId,
        platform: "meta_ads",
        account_id: metaUser.id,
        account_name: metaUser.name,
        account_username: null,
        account_avatar: null,
        account_type: "user",
        access_token: userAccessToken,
        refresh_token: null,
        token_expires_at: null,
        scopes: ["ads_management", "business_management"],
        is_active: true,
        last_synced_at: new Date().toISOString(),
        follower_count: 0,
        following_count: 0,
        post_count: 0,
      },
      { onConflict: "org_id,platform,account_id" },
    );

    for (const page of pages) {
      await admin.from("social_accounts").upsert(
        {
          org_id: state.orgId,
          platform: "facebook",
          account_id: page.pageId,
          account_name: page.pageName,
          account_username: null,
          account_avatar: null,
          account_type: "page",
          access_token: page.pageAccessToken,
          refresh_token: null,
          token_expires_at: null,
          scopes: ["pages_manage_posts", "pages_read_engagement"],
          is_active: true,
          last_synced_at: new Date().toISOString(),
          follower_count: 0,
          following_count: 0,
          post_count: 0,
        },
        { onConflict: "org_id,platform,account_id" },
      );

      if (page.instagramAccountId) {
        await admin.from("social_accounts").upsert(
          {
            org_id: state.orgId,
            platform: "instagram",
            account_id: page.instagramAccountId,
            account_name: page.pageName,
            account_username: page.instagramUsername,
            account_avatar: null,
            account_type: "business",
            access_token: page.pageAccessToken,
            refresh_token: null,
            token_expires_at: null,
            scopes: ["instagram_basic", "pages_manage_posts"],
            is_active: true,
            last_synced_at: new Date().toISOString(),
            follower_count: 0,
            following_count: 0,
            post_count: 0,
          },
          { onConflict: "org_id,platform,account_id" },
        );
      }
    }

    const response = NextResponse.redirect(appUrl("/social-accounts?connected=meta", request));
    response.cookies.delete(OAUTH_NONCE_COOKIE);
    return response;
  } catch (err) {
    const message = err instanceof Error ? err.message : "connection_failed";
    return NextResponse.redirect(appUrl(`/social-accounts?error=${encodeURIComponent(message)}`, request));
  }
}
