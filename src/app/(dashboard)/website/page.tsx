import WebsiteView from "@/components/website/WebsiteView";
import { createClient } from "@/lib/supabase/server";
import { getUserOrgs } from "@/lib/supabase/organizations";
import { resolveActiveOrg } from "@/lib/supabase/activeOrg";
import type { OrgWebsite } from "@/types/database";

export interface WebsitePageData {
  orgId: string | null;
  businessName: string;
  websites: OrgWebsite[];
  setupError: string | null;
  googleConnected: boolean;
  googleEmail: string | null;
  configured: { ga4: string | null; gtm: string | null; pixel: string | null; googleAdsSendTo: string | null };
  competitors: Array<{ name: string; website?: string }>;
}

const EMPTY: WebsitePageData = {
  orgId: null,
  businessName: "",
  websites: [],
  setupError: null,
  googleConnected: false,
  googleEmail: null,
  configured: { ga4: null, gtm: null, pixel: null, googleAdsSendTo: null },
  competitors: [],
};

async function getPageData(): Promise<WebsitePageData> {
  if (!(process.env.NEXT_PUBLIC_SUPABASE_URL ?? "").startsWith("http")) return EMPTY;

  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return EMPTY;

  const orgs = await getUserOrgs(supabase, user.id);
  const org = await resolveActiveOrg(orgs);
  if (!org) return EMPTY;

  const [websites, google, brand] = await Promise.all([
    supabase.from("org_websites").select("*").eq("org_id", org.id).order("created_at"),
    supabase.from("social_accounts").select("account_username").eq("org_id", org.id).eq("platform", "google_analytics").eq("is_active", true).maybeSingle(),
    supabase.from("brand_profiles").select("competitors").eq("org_id", org.id).maybeSingle(),
  ]);

  return {
    orgId: org.id,
    businessName: org.name,
    websites: websites.data ?? [],
    // Most likely cause: migration 019 hasn't been applied yet.
    setupError: websites.error ? websites.error.message : null,
    googleConnected: !!google.data,
    googleEmail: google.data?.account_username ?? null,
    configured: {
      ga4: org.ga4_measurement_id ?? null,
      gtm: org.gtm_container_id ?? null,
      pixel: org.meta_pixel_id ?? null,
      googleAdsSendTo: org.google_ads_conversion_send_to ?? null,
    },
    competitors: (brand.data?.competitors ?? []).filter((c) => c?.name).map((c) => ({ name: c.name, website: c.website || undefined })),
  };
}

export default async function WebsitePage({ searchParams }: { searchParams: Promise<{ connected?: string; error?: string }> }) {
  const [data, params] = await Promise.all([getPageData(), searchParams]);
  return <WebsiteView {...data} connectedNotice={params.connected === "google"} errorNotice={params.error ?? null} />;
}
