import BusinessProfileView from "@/components/business-profile/BusinessProfileView";
import { createClient } from "@/lib/supabase/server";
import { getUserOrgs } from "@/lib/supabase/organizations";
import { resolveActiveOrg } from "@/lib/supabase/activeOrg";

export interface GbpAccountOption {
  id: string;
  name: string;
  address: string | null;
}

async function getPageData(): Promise<{ orgId: string | null; accounts: GbpAccountOption[] }> {
  if (!(process.env.NEXT_PUBLIC_SUPABASE_URL ?? "").startsWith("http")) return { orgId: null, accounts: [] };
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { orgId: null, accounts: [] };
  const orgs = await getUserOrgs(supabase, user.id);
  const org = await resolveActiveOrg(orgs);
  if (!org) return { orgId: null, accounts: [] };

  const { data } = await supabase
    .from("social_accounts")
    .select("id, account_name, account_username")
    .eq("org_id", org.id)
    .eq("platform", "google_business")
    .eq("is_active", true)
    .order("created_at");
  return { orgId: org.id, accounts: (data ?? []).map((a) => ({ id: a.id, name: a.account_name ?? "Business Profile", address: a.account_username })) };
}

export default async function BusinessProfilePage({ searchParams }: { searchParams: Promise<{ tab?: string; account?: string; connected?: string; error?: string }> }) {
  const [data, params] = await Promise.all([getPageData(), searchParams]);
  return (
    <BusinessProfileView
      {...data}
      initialTab={params.tab ?? "overview"}
      initialAccountId={params.account ?? null}
      connectedNotice={params.connected === "1"}
      errorNotice={params.error ?? null}
    />
  );
}
