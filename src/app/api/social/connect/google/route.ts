import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { requireOrgAccess, ADMIN_ROLES } from "@/lib/supabase/orgAccess";
import { getGoogleAuthUrl, isGoogleConfigured } from "@/lib/social/google";
import { createOAuthState, OAUTH_NONCE_COOKIE } from "@/lib/social/oauthState";

export async function GET(request: NextRequest) {
  const orgId = request.nextUrl.searchParams.get("orgId");
  if (!orgId) return NextResponse.redirect(new URL("/social-accounts?error=missing_org", request.url));

  if (!isGoogleConfigured()) {
    return NextResponse.redirect(new URL("/social-accounts?error=google_not_configured", request.url));
  }

  // Connecting hands the business's ad/social accounts to this workspace, so only owners and admins can.
  const access = await requireOrgAccess(orgId, ADMIN_ROLES);
  if (!access.ok) {
    if (access.response.status === 401) return NextResponse.redirect(new URL("/auth/login", request.url));
    return NextResponse.redirect(new URL("/social-accounts?error=not_allowed", request.url));
  }

  const { state, nonce } = createOAuthState(orgId, "google_ads", access.userId);
  const redirectUri = `${process.env.NEXT_PUBLIC_APP_URL}/api/social/callback/google`;
  const authUrl = getGoogleAuthUrl(redirectUri, state);

  const response = NextResponse.redirect(authUrl);
  response.cookies.set(OAUTH_NONCE_COOKIE, nonce, { path: "/", maxAge: 600, httpOnly: true, sameSite: "lax" });
  return response;
}
