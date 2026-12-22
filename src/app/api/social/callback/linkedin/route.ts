import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { appUrl } from "@/lib/http/publicUrl";
import { createAdminClient } from "@/lib/supabase/admin";
import { exchangeLinkedInCode, getLinkedInProfile } from "@/lib/social/linkedin";
import { OAUTH_NONCE_COOKIE } from "@/lib/social/oauthState";
import { checkOAuthCallback } from "@/lib/social/oauthCallback";

export async function GET(request: NextRequest) {
  const code = request.nextUrl.searchParams.get("code");
  const stateParam = request.nextUrl.searchParams.get("state");
  const errorParam = request.nextUrl.searchParams.get("error");

  if (errorParam) return NextResponse.redirect(appUrl(`/social-accounts?error=${encodeURIComponent(errorParam)}`, request));
  if (!code || !stateParam) return NextResponse.redirect(appUrl("/social-accounts?error=missing_code", request));

  // Genuine, fresh state for this flow; same signed-in person; still owner/admin of the business.
  const check = await checkOAuthCallback(request, ["linkedin"]);
  if (!check.ok) return NextResponse.redirect(appUrl(`/social-accounts?error=${check.error}`, request));
  const { state } = check;

  try {
    const redirectUri = `${process.env.NEXT_PUBLIC_APP_URL}/api/social/callback/linkedin`;
    const accessToken = await exchangeLinkedInCode(code, redirectUri);
    const profile = await getLinkedInProfile(accessToken);

    const admin = createAdminClient();
    await admin.from("social_accounts").upsert(
      {
        org_id: state.orgId,
        platform: "linkedin",
        account_id: profile.sub,
        account_name: profile.name,
        account_username: null,
        account_avatar: null,
        account_type: "member",
        access_token: accessToken,
        refresh_token: null,
        token_expires_at: null,
        scopes: ["w_member_social"],
        is_active: true,
        last_synced_at: new Date().toISOString(),
        follower_count: 0,
        following_count: 0,
        post_count: 0,
      },
      { onConflict: "org_id,platform,account_id" },
    );

    const response = NextResponse.redirect(appUrl("/social-accounts?connected=linkedin", request));
    response.cookies.delete(OAUTH_NONCE_COOKIE);
    return response;
  } catch (err) {
    const message = err instanceof Error ? err.message : "connection_failed";
    return NextResponse.redirect(appUrl(`/social-accounts?error=${encodeURIComponent(message)}`, request));
  }
}
