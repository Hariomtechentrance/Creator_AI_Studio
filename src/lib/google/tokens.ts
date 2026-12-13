import type { SupabaseClient } from "@supabase/supabase-js";
import { refreshGoogleToken } from "@/lib/social/google";
import type { Database, SocialAccount } from "@/types/database";

// Google access tokens last one hour. Every Google call (Ads, Analytics,
// Search Console, Tag Manager) goes through this so a connection made
// yesterday still works today: refresh shortly before expiry and store the
// new token.

const REFRESH_MARGIN_MS = 2 * 60 * 1000;
const ASSUMED_LIFETIME_MS = 55 * 60 * 1000;

export async function getFreshGoogleAccessToken(admin: SupabaseClient<Database>, account: SocialAccount): Promise<string> {
  const expiresAt = account.token_expires_at ? Date.parse(account.token_expires_at) : 0;
  if (account.access_token && expiresAt - Date.now() > REFRESH_MARGIN_MS) return account.access_token;

  if (!account.refresh_token) {
    throw new Error("The Google connection has expired. Reconnect Google to continue.");
  }

  let accessToken: string;
  try {
    accessToken = await refreshGoogleToken(account.refresh_token);
  } catch (err) {
    const message = err instanceof Error ? err.message : "refresh failed";
    throw new Error(`The Google connection has expired or was revoked (${message}). Reconnect Google to continue.`);
  }

  await admin
    .from("social_accounts")
    .update({ access_token: accessToken, token_expires_at: new Date(Date.now() + ASSUMED_LIFETIME_MS).toISOString() })
    .eq("id", account.id);
  return accessToken;
}

/** The org's active connection for a Google platform, or null. */
export async function getGoogleAccount(
  admin: SupabaseClient<Database>,
  orgId: string,
  platform: "google_ads" | "google_analytics",
): Promise<SocialAccount | null> {
  const { data } = await admin.from("social_accounts").select("*").eq("org_id", orgId).eq("platform", platform).eq("is_active", true);
  const rows = data ?? [];
  return rows.find((r) => r.is_default) ?? rows[0] ?? null;
}
