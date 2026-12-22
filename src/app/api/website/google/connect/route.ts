import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { appUrl } from "@/lib/http/publicUrl";
import { getGoogleAuthUrl, isGoogleConfigured, GOOGLE_ANALYTICS_SCOPES } from "@/lib/social/google";
import { createOAuthState, OAUTH_NONCE_COOKIE } from "@/lib/social/oauthState";
import { requireOrgAccess, ADMIN_ROLES } from "@/lib/supabase/orgAccess";

/** Starts Google sign-in for read-only GA4, Search Console and Tag Manager access. */
export async function GET(request: NextRequest) {
  const orgId = request.nextUrl.searchParams.get("orgId");
  if (!isGoogleConfigured()) return NextResponse.redirect(appUrl("/website?error=google_not_configured", request));

  const access = await requireOrgAccess(orgId, ADMIN_ROLES);
  if (!access.ok) {
    const { error } = await access.response.json();
    return NextResponse.redirect(appUrl(`/website?error=${encodeURIComponent(error ?? "not_allowed")}`, request));
  }

  const { state, nonce } = createOAuthState(orgId as string, "analytics", access.userId);
  const redirectUri = `${process.env.NEXT_PUBLIC_APP_URL}/api/social/callback/google`;
  const response = NextResponse.redirect(getGoogleAuthUrl(redirectUri, state, GOOGLE_ANALYTICS_SCOPES));
  response.cookies.set(OAUTH_NONCE_COOKIE, nonce, { path: "/", maxAge: 600, httpOnly: true, sameSite: "lax" });
  return response;
}
