import { createHmac, randomBytes, timingSafeEqual } from "crypto";

/** Which connect flow started the sign-in. Each callback accepts only its own. */
export type OAuthFlow = "google_ads" | "analytics" | "gbp" | "meta" | "linkedin";
const FLOWS: readonly OAuthFlow[] = ["google_ads", "analytics", "gbp", "meta", "linkedin"];

export interface OAuthState {
  orgId: string;
  nonce: string;
  flow: OAuthFlow;
  /** The signed-in user who started it; the callback must be the same person. */
  userId: string;
  /** When it was made, ms since epoch. */
  issuedAt: number;
}

export const OAUTH_NONCE_COOKIE = "oauth_nonce";
/** A sign-in that takes longer than this has to start again. Matches the nonce cookie's life, with slack. */
export const OAUTH_STATE_MAX_AGE_MS = 15 * 60_000;

/**
 * The state is signed so nothing in it can be edited between connect and
 * callback: the callbacks save tokens with the service-role client for
 * state.orgId. It also expires and names the flow and the user who started it,
 * so an old state (say, kept by someone since removed from the business) can't
 * be replayed later or at another flow's callback. The nonce cookie only stops
 * cross-site forgery; the user controls their own cookie.
 */
function signingKey(): string {
  const key = process.env.OAUTH_STATE_SECRET || process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!key) throw new Error("OAUTH_STATE_SECRET (or SUPABASE_SERVICE_ROLE_KEY) must be set");
  return key;
}

function sign(payload: string): string {
  return createHmac("sha256", signingKey()).update(`oauth-state:${payload}`).digest("base64url");
}

export function createOAuthState(orgId: string, flow: OAuthFlow, userId: string, now = Date.now()): { state: string; nonce: string } {
  const nonce = randomBytes(16).toString("hex");
  const payload = Buffer.from(JSON.stringify({ orgId, nonce, flow, uid: userId, iat: now })).toString("base64url");
  return { state: `${payload}.${sign(payload)}`, nonce };
}

/** The state if it is genuine, complete and not expired; otherwise null. */
export function parseOAuthState(state: string, now = Date.now()): OAuthState | null {
  try {
    const [payload, signature, extra] = state.split(".");
    if (!payload || !signature || extra !== undefined) return null;
    const expected = Buffer.from(sign(payload));
    const given = Buffer.from(signature);
    if (given.length !== expected.length || !timingSafeEqual(given, expected)) return null;

    const p = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
    if (typeof p.orgId !== "string" || typeof p.nonce !== "string" || typeof p.uid !== "string" || typeof p.iat !== "number") return null;
    if (!FLOWS.includes(p.flow)) return null;
    if (now - p.iat > OAUTH_STATE_MAX_AGE_MS || p.iat - now > 60_000) return null;
    return { orgId: p.orgId, nonce: p.nonce, flow: p.flow, userId: p.uid, issuedAt: p.iat };
  } catch {
    return null;
  }
}
