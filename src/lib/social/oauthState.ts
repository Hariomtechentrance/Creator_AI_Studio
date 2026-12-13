import { createHmac, randomBytes, timingSafeEqual } from "crypto";

export interface OAuthState {
  orgId: string;
  nonce: string;
  /** Which flow started the sign-in when two flows share one callback URL (e.g. Google Ads vs. website analytics). */
  purpose?: string;
}

export const OAUTH_NONCE_COOKIE = "oauth_nonce";

/**
 * The state is signed so its orgId can't be edited between connect and
 * callback. The callbacks save tokens with the service-role client for
 * state.orgId, so an unsigned state let a signed-in user attach their account
 * to any other business. The nonce cookie only stops cross-site forgery; the
 * user controls their own cookie.
 */
function signingKey(): string {
  const key = process.env.OAUTH_STATE_SECRET || process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!key) throw new Error("OAUTH_STATE_SECRET (or SUPABASE_SERVICE_ROLE_KEY) must be set");
  return key;
}

function sign(payload: string): string {
  return createHmac("sha256", signingKey()).update(`oauth-state:${payload}`).digest("base64url");
}

export function createOAuthState(orgId: string, purpose?: string): { state: string; nonce: string } {
  const nonce = randomBytes(16).toString("hex");
  const payload = Buffer.from(JSON.stringify(purpose ? { orgId, nonce, purpose } : { orgId, nonce })).toString("base64url");
  return { state: `${payload}.${sign(payload)}`, nonce };
}

export function parseOAuthState(state: string): OAuthState | null {
  try {
    const [payload, signature, extra] = state.split(".");
    if (!payload || !signature || extra !== undefined) return null;
    const expected = Buffer.from(sign(payload));
    const given = Buffer.from(signature);
    if (given.length !== expected.length || !timingSafeEqual(given, expected)) return null;

    const parsed = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
    if (typeof parsed.orgId === "string" && typeof parsed.nonce === "string") {
      return { orgId: parsed.orgId, nonce: parsed.nonce, purpose: typeof parsed.purpose === "string" ? parsed.purpose : undefined };
    }
    return null;
  } catch {
    return null;
  }
}
