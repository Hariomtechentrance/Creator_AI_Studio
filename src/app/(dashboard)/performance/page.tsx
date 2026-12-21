import PerformanceView from "@/components/performance/PerformanceView";
import { createClient } from "@/lib/supabase/server";
import { getUserOrgs } from "@/lib/supabase/organizations";
import { resolveActiveOrg } from "@/lib/supabase/activeOrg";
import { getLatestReport } from "@/lib/supabase/aiReports";
import { buildPerformanceSummaries, type CampaignSummary } from "@/lib/ads/performance";
import { parseAutopilot, AUTOPILOT_OFF, type AutopilotSettings } from "@/lib/ads/autopilot";
import { loadActivePlan } from "@/lib/ads/learningLoop";
import type { AdRecommendation, AIReport, BrandLearning } from "@/types/database";

export interface PerformancePageData {
  orgId: string | null;
  summaries: CampaignSummary[];
  recommendations: AdRecommendation[];
  latestReview: AIReport | null;
  lastSyncedDate: string | null;
  setupError: string | null;
  learnings: BrandLearning[];
  autopilot: AutopilotSettings;
  hasPlan: boolean;
  /** False until migration 023 (learnings, plans, autopilot) has been applied. */
  learningLoopReady: boolean;
}

const EMPTY: PerformancePageData = { orgId: null, summaries: [], recommendations: [], latestReview: null, lastSyncedDate: null, setupError: null, learnings: [], autopilot: AUTOPILOT_OFF, hasPlan: false, learningLoopReady: false };

async function getPageData(): Promise<PerformancePageData> {
  if (!(process.env.NEXT_PUBLIC_SUPABASE_URL ?? "").startsWith("http")) return EMPTY;

  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return EMPTY;

  const orgs = await getUserOrgs(supabase, user.id);
  const org = await resolveActiveOrg(orgs);
  if (!org) return EMPTY;

  // Read with the signed-in user's client: RLS limits every table to this org's members.
  const [summaries, recs, latestReview, lastRow, learnings, orgRow, plan] = await Promise.all([
    buildPerformanceSummaries(supabase, org.id).catch(() => [] as CampaignSummary[]),
    supabase.from("ad_recommendations").select("*").eq("org_id", org.id).order("created_at", { ascending: false }).limit(60),
    getLatestReport(supabase, org.id, ["campaign"]),
    supabase.from("ad_insights_daily").select("date").eq("org_id", org.id).order("date", { ascending: false }).limit(1).maybeSingle(),
    supabase.from("brand_learnings").select("*").eq("org_id", org.id).eq("status", "active").order("created_at", { ascending: false }).limit(50),
    supabase.from("organizations").select("autopilot").eq("id", org.id).maybeSingle(),
    loadActivePlan(supabase, org.id),
  ]);

  return {
    orgId: org.id,
    summaries,
    recommendations: recs.data ?? [],
    latestReview,
    lastSyncedDate: lastRow.data?.date ?? null,
    // Most likely cause: migration 019 hasn't been applied yet.
    setupError: recs.error ? recs.error.message : null,
    learnings: learnings.data ?? [],
    autopilot: parseAutopilot(orgRow.data?.autopilot),
    hasPlan: !!plan,
    learningLoopReady: !learnings.error,
  };
}

export default async function PerformancePage() {
  const data = await getPageData();
  return <PerformanceView {...data} />;
}
