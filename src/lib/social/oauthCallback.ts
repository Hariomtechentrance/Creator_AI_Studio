import type { NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { requireOrgAccess, ADMIN_ROLES } from "@/lib/supabase/orgAccess";
import { parseOAuthState, OAUTH_NONCE_COOKIE, type OAuthFlow, type OAuthState } from "@/lib/social/oauthState";

/** Error codes the pages turn into plain messages. */
export type OAuthCallbackError = "invalid_state" | "signed_out" | "not_allowed";

/**
 * Everything an OAuth callback checks before it saves any token for a business:
 * the state is genuine, fresh and from one of `flows`, the nonce cookie matches,
 * the person is still signed in as whoever started it, and they still have the
 * role connecting accounts needs. Tokens are written with the service-role
 * client afterwards, so this is the only gate.
 */
export async function checkOAuthCallback(request: NextRequest, flows: OAuthFlow[]): Promise<{ ok: true; state: OAuthState } | { ok: false; error: OAuthCallbackError }> {
  const stateParam = request.nextUrl.searchParams.get("state");
  const state = stateParam ? parseOAuthState(stateParam) : null;
  const cookieNonce = request.cookies.get(OAUTH_NONCE_COOKIE)?.value;
  if (!state || !flows.includes(state.flow) || !cookieNonce || state.nonce !== cookieNonce) return { ok: false, error: "invalid_state" };

  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { ok: false, error: "signed_out" };
  if (user.id !== state.userId) return { ok: false, error: "invalid_state" };

  const access = await requireOrgAccess(state.orgId, ADMIN_ROLES);
  if (!access.ok) return { ok: false, error: "not_allowed" };
  return { ok: true, state };
}
