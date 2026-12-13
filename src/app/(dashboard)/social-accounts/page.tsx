import SocialAccountsView from "@/components/social-accounts/SocialAccountsView";
import { createClient } from "@/lib/supabase/server";
import { getUserOrgs } from "@/lib/supabase/organizations";
import { resolveActiveOrg } from "@/lib/supabase/activeOrg";
import type { SocialAccount } from "@/types/database";

async function getPageData(): Promise<{ orgId: string | null; accounts: SocialAccount[] }> {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
  if (!supabaseUrl.startsWith("http")) return { orgId: null, accounts: [] };

  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { orgId: null, accounts: [] };

  const orgs = await getUserOrgs(supabase, user.id);
  const org = await resolveActiveOrg(orgs);
  if (!org) return { orgId: null, accounts: [] };

  // These rows are sent to the browser: never include access_token / refresh_token.
  const { data } = await supabase
    .from("social_accounts")
    .select("id, org_id, platform, account_id, account_name, account_username, account_avatar, account_type, token_expires_at, scopes, is_active, last_synced_at, follower_count, following_count, post_count, is_default, created_at")
    .eq("org_id", org.id)
    .eq("is_active", true);
  return { orgId: org.id, accounts: (data ?? []).map((a) => ({ ...a, access_token: null, refresh_token: null })) };
}

export default async function SocialAccountsPage({ searchParams }: { searchParams: Promise<{ connected?: string; error?: string }> }) {
  const { orgId, accounts } = await getPageData();
  const params = await searchParams;
  return <SocialAccountsView orgId={orgId} initialAccounts={accounts} connected={params.connected ?? null} error={params.error ?? null} />;
}
