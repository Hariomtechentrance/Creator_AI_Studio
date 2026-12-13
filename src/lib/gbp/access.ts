import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { requireOrgAccess } from "@/lib/supabase/orgAccess";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database, OrgMemberRole, SocialAccount } from "@/types/database";

export type GbpAccess =
  | { ok: true; account: SocialAccount; orgId: string; userId: string; role: OrgMemberRole; admin: SupabaseClient<Database> }
  | { ok: false; response: Response };

/**
 * A connected Google Business Profile the signed-in user may act on. The row
 * is read with the user's own client, so RLS limits it to their businesses;
 * `roles` then limits who can change things.
 */
export async function requireGbpAccount(accountId: string | null | undefined, roles?: OrgMemberRole[]): Promise<GbpAccess> {
  if (!accountId) return { ok: false, response: Response.json({ error: "accountId is required" }, { status: 400 }) };
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { ok: false, response: Response.json({ error: "Sign in required" }, { status: 401 }) };

  // Tokens aren't readable with the user's client (021_lock_social_tokens), so
  // RLS finds the row and checks membership, and the admin client loads the token.
  const { data: visible } = await supabase.from("social_accounts").select("id, org_id, is_active").eq("id", accountId).eq("platform", "google_business").maybeSingle();
  if (!visible || !visible.org_id) return { ok: false, response: Response.json({ error: "Business Profile not found" }, { status: 404 }) };
  if (!visible.is_active) return { ok: false, response: Response.json({ error: "This Business Profile is disconnected. Reconnect it in Social Accounts." }, { status: 400 }) };

  const access = await requireOrgAccess(visible.org_id, roles);
  if (!access.ok) return access;
  const admin = createAdminClient();
  const { data: account } = await admin.from("social_accounts").select("*").eq("id", visible.id).maybeSingle();
  if (!account) return { ok: false, response: Response.json({ error: "Business Profile not found" }, { status: 404 }) };
  return { ok: true, account, orgId: visible.org_id, userId: access.userId, role: access.role, admin };
}

/** Uploaded files must be this business's own files in our public media bucket (Google fetches them by URL). */
export function isOwnMediaUrl(url: string, orgId: string): boolean {
  const base = (process.env.NEXT_PUBLIC_SUPABASE_URL ?? "").replace(/\/$/, "");
  if (!base) return false;
  try {
    const u = new URL(url);
    return `${u.origin}` === new URL(base).origin && u.pathname.startsWith(`/storage/v1/object/public/content-media/${orgId}/`) && !u.pathname.includes("..");
  } catch {
    return false;
  }
}
