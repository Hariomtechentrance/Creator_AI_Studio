import AiInsightsView from "@/components/ai-insights/AiInsightsView";
import { createClient } from "@/lib/supabase/server";
import { getUserOrgs } from "@/lib/supabase/organizations";
import { resolveActiveOrg } from "@/lib/supabase/activeOrg";
import { getBrandProfile } from "@/lib/supabase/brand";
import { getLeads } from "@/lib/supabase/leads";
import { getLatestReport } from "@/lib/supabase/aiReports";
import { loadActivePlan } from "@/lib/ads/learningLoop";

async function getPageData() {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
  if (!supabaseUrl.startsWith("http")) {
    return { orgId: null, brandOnboarded: false, leadsCount: 0, brandSummary: null, initialReport: null, plan: null, planReady: false };
  }

  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) {
    return { orgId: null, brandOnboarded: false, leadsCount: 0, brandSummary: null, initialReport: null, plan: null, planReady: false };
  }

  const orgs = await getUserOrgs(supabase, user.id);
  const org = await resolveActiveOrg(orgs);
  if (!org) {
    return { orgId: null, brandOnboarded: false, leadsCount: 0, brandSummary: null, initialReport: null, plan: null, planReady: false };
  }

  const [brandProfile, leads, initialReport, plan, planProbe] = await Promise.all([
    getBrandProfile(supabase, org.id),
    getLeads(supabase, org.id),
    getLatestReport(supabase, org.id, ["on_demand", "monthly"]),
    loadActivePlan(supabase, org.id),
    // Fails until migration 023 is applied; the panel then says what to run.
    supabase.from("marketing_plans").select("id").eq("org_id", org.id).limit(1),
  ]);

  return {
    orgId: org.id,
    brandOnboarded: !!brandProfile,
    leadsCount: leads.length,
    brandSummary: brandProfile?.ai_brand_summary ?? null,
    initialReport,
    plan: plan ? { plan: plan.plan, createdAt: plan.createdAt, generatedBy: plan.generatedBy } : null,
    planReady: !planProbe.error,
  };
}

export default async function AiInsightsPage() {
  const data = await getPageData();

  return <AiInsightsView {...data} />;
}
