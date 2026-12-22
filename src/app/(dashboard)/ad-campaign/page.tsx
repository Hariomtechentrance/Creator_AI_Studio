import AdCampaignTabs from "@/components/ad-campaign/AdCampaignTabs";
import { createClient } from "@/lib/supabase/server";
import { getUserOrgs } from "@/lib/supabase/organizations";
import { resolveActiveOrg } from "@/lib/supabase/activeOrg";
import type { SocialAccount } from "@/types/database";
import type { LandingPageOption } from "@/components/ad-campaign/GoogleSearchBuilder";

interface PageData {
  orgId: string | null;
  connectedPlatforms: SocialAccount["platform"][];
  landingPages: LandingPageOption[];
  website: string | null;
}

const EMPTY: PageData = { orgId: null, connectedPlatforms: [], landingPages: [], website: null };

async function getPageData(): Promise<PageData> {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
  if (!supabaseUrl.startsWith("http")) return EMPTY;

  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return EMPTY;

  const orgs = await getUserOrgs(supabase, user.id);
  const org = await resolveActiveOrg(orgs);
  if (!org) return EMPTY;

  const [{ data: accounts }, { data: pages }] = await Promise.all([
    supabase.from("social_accounts").select("platform").eq("org_id", org.id).eq("is_active", true),
    supabase.from("landing_pages").select("id, title, slug").eq("org_id", org.id).eq("status", "published").order("created_at", { ascending: false }),
  ]);
  return {
    orgId: org.id,
    connectedPlatforms: (accounts ?? []).map((a) => a.platform),
    landingPages: pages ?? [],
    website: org.website,
  };
}

export default async function AdCampaignPage() {
  const data = await getPageData();
  return <AdCampaignTabs {...data} />;
}
