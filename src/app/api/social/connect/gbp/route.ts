import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { requireOrgAccess, ADMIN_ROLES } from "@/lib/supabase/orgAccess";
import { getGbpAuthUrl, isGoogleBusinessConfigured } from "@/lib/social/googleBusinessProfile";
import { createOAuthState, OAUTH_NONCE_COOKIE } from "@/lib/social/oauthState";

export async function GET(request: NextRequest) {
  const orgId = request.nextUrl.searchParams.get("orgId");
  if (!orgId) return NextResponse.redirect(new URL("/business-profile?error=missing_org", request.url));

  if (!isGoogleBusinessConfigured()) {
    return NextResponse.redirect(new URL("/business-profile?error=google_business_not_configured", request.url));
  }

  // Connecting hands this workspace control of the public listing, so only owners/admins can do it.
  const access = await requireOrgAccess(orgId, ADMIN_ROLES);
  if (!access.ok) {
    const { error } = await access.response.json().catch(() => ({ error: "not_allowed" }));
    return NextResponse.redirect(new URL(`/business-profile?error=${encodeURIComponent(error ?? "not_allowed")}`, request.url));
  }

  const { state, nonce } = createOAuthState(orgId, "gbp", access.userId);
  const redirectUri = `${process.env.NEXT_PUBLIC_APP_URL}/api/social/callback/gbp`;
  const authUrl = getGbpAuthUrl(redirectUri, state);

  const response = NextResponse.redirect(authUrl);
  response.cookies.set(OAUTH_NONCE_COOKIE, nonce, { path: "/", maxAge: 600, httpOnly: true, sameSite: "lax" });
  return response;
}
