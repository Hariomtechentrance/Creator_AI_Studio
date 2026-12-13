import PerformanceView from "@/components/performance/PerformanceView";
import { createClient } from "@/lib/supabase/server";
import { getUserOrgs } from "@/lib/supabase/organizations";
import { resolveActiveOrg } from "@/lib/supabase/activeOrg";
import { getLatestReport } from "@/lib/supabase/aiReports";
import { buildPerformanceSummaries, type CampaignSummary } from "@/lib/ads/performance";
import type { AdRecommendation, AIReport } from "@/types/database";

export interface PerformancePageData {
  orgId: string | null;
  summaries: CampaignSummary[];
  recommendations: AdRecommendation[];
  latestReview: AIReport | null;
  lastSyncedDate: string | null;
  setupError: string | null;
}

const EMPTY: PerformancePageData = { orgId: null, summaries: [], recommendations: [], latestReview: null, lastSyncedDate: null, setupError: null };

async function getPageData(): Promise<PerformancePageData> {
  if (!(process.env.NEXT_PUBLIC_SUPABASE_URL ?? "").startsWith("http")) return EMPTY;

  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return EMPTY;

  const orgs = await getUserOrgs(supabase, user.id);
  const org = await resolveActiveOrg(orgs);
  if (!org) return EMPTY;

  // Read with the signed-in user's client: RLS limits every table to this org's members.
  const [summaries, recs, latestReview, lastRow] = await Promise.all([
    buildPerformanceSummaries(supabase, org.id).catch(() => [] as CampaignSummary[]),
    supabase.from("ad_recommendations").select("*").eq("org_id", org.id).order("created_at", { ascending: false }).limit(60),
    getLatestReport(supabase, org.id, ["campaign"]),
    supabase.from("ad_insights_daily").select("date").eq("org_id", org.id).order("date", { ascending: false }).limit(1).maybeSingle(),
  ]);

  return {
    orgId: org.id,
    summaries,
    recommendations: recs.data ?? [],
    latestReview,
    lastSyncedDate: lastRow.data?.date ?? null,
    // Most likely cause: migration 019 hasn't been applied yet.
    setupError: recs.error ? recs.error.message : null,
  };
}

export default async function PerformancePage() {
  const data = await getPageData();
  return <PerformanceView {...data} />;
}
