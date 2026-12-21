import type { SupabaseClient } from "@supabase/supabase-js";
import { getAnthropicClient, CLAUDE_MODEL, isAnthropicConfigured } from "@/lib/ai/anthropic";
import { getMetaAdDailyInsights, getMetaCampaignInsights, getMetaDeliveryStatus, listActiveMetaAdIds, setMetaCampaignDelivery, updateMetaAdStatus, updateMetaCampaignStatus, updateMetaAdSetBudget } from "@/lib/ads/metaAds";
import { switchOnWithRunWindow } from "@/lib/ads/runWindow";
import { getGoogleCampaignDailyMetrics, setGoogleCampaignStatus, setGoogleCampaignBudget, isGoogleAdsConfigured } from "@/lib/ads/googleAds";
import { getGoogleAccount, getFreshGoogleAccessToken } from "@/lib/google/tokens";
import { isUnqualifiedLead } from "@/lib/leads/qualification";
import { notifyOrgMembers } from "@/lib/supabase/notifications-server";
import { deliveryCheckIsMoot, deliveryRecommendations, type DeliveryCheckInput } from "@/lib/ads/delivery";
import { AUTOPILOT_MAX_ACTIONS_PER_DAY, autopilotDecision, parseAutopilot } from "@/lib/ads/autopilot";
import { evaluateDueOutcomes, loadLearnings, loadRecentDecisions } from "@/lib/ads/learningLoop";
import type { AdPlatform, AdRecommendation, AdRecommendationAction, BrandLearning, Campaign, Database, Json } from "@/types/database";

// The daily ad review:
//   1. sync     — pull per-ad, per-day results from Meta and Google Ads into ad_insights_daily
//   2. outcomes — changes applied 8+ days ago are judged before/after and become learnings
//   3. score    — compare the last 7 days with the 7 before, against the campaign's target cost per lead
//   4. rules    — fixed checks that always run (money spent with no leads, CPL spikes, tracking gaps,
//                 and whether each campaign is actually switched on and delivering)
//   5. AI       — Claude reads the same numbers, the business's learnings and its own past
//                 suggestions with their outcomes, and adds judgement the rules can't
//   6. act      — recommendations wait for a person to approve; only autopilot (off by default,
//                 rule findings only, see autopilot.ts) may apply a few safe ones by itself

type Admin = SupabaseClient<Database>;

interface CampaignPerformance {
  launched_platform?: string;
  campaign_id?: string;
  ad_set_id?: string;
  ad_id?: string;
  customer_id?: string;
  campaign_resource?: string;
  budget_resource?: string;
}

function perf(campaign: Campaign): CampaignPerformance {
  return (campaign.performance ?? {}) as unknown as CampaignPerformance;
}

function platformOf(campaign: Campaign): AdPlatform | null {
  const p = perf(campaign).launched_platform;
  return p === "facebook" ? "meta" : p === "google_ads" ? "google" : null;
}

/** YYYY-MM-DD in India time, `offset` days from today. */
export function istDate(offset = 0): string {
  const d = new Date(Date.now() + offset * 86_400_000);
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit" }).format(d);
}

async function launchedCampaigns(admin: Admin, orgId: string): Promise<Campaign[]> {
  const { data } = await admin.from("campaigns").select("*").eq("org_id", orgId).in("performance->>launched_platform", ["facebook", "google_ads"]);
  return (data ?? []).filter((c) => !!perf(c).campaign_id);
}

// ─── 1. Sync ─────────────────────────────────────────────────────────────────

export async function syncOrgAdInsights(admin: Admin, orgId: string, days = 14): Promise<{ rows: number; errors: string[] }> {
  const campaigns = await launchedCampaigns(admin, orgId);
  const since = istDate(-days);
  const until = istDate(-1);
  const errors: string[] = [];
  let rows = 0;

  const { data: metaAccounts } = await admin.from("social_accounts").select("*").eq("org_id", orgId).eq("platform", "meta_ads").eq("is_active", true);
  const metaToken = metaAccounts?.[0]?.access_token ?? null;

  let googleToken: string | null = null;
  if (campaigns.some((c) => platformOf(c) === "google") && isGoogleAdsConfigured()) {
    const account = await getGoogleAccount(admin, orgId, "google_ads");
    if (account) {
      try {
        googleToken = await getFreshGoogleAccessToken(admin, account);
      } catch (err) {
        errors.push(err instanceof Error ? err.message : "Google connection expired");
      }
    }
  }

  for (const campaign of campaigns) {
    const p = perf(campaign);
    try {
      let inserts: Database["public"]["Tables"]["ad_insights_daily"]["Insert"][] = [];
      if (platformOf(campaign) === "meta") {
        if (!metaToken) {
          errors.push(`${campaign.name}: Meta isn't connected`);
          continue;
        }
        const daily = await getMetaAdDailyInsights(metaToken, p.campaign_id as string, since, until);
        inserts = daily.map((r) => ({
          org_id: orgId,
          campaign_id: campaign.id,
          platform: "meta",
          level: "ad",
          external_id: r.adId,
          external_name: r.adName,
          parent_external_id: r.adSetId,
          date: r.date,
          impressions: r.impressions,
          clicks: r.clicks,
          spend: r.spend,
          reach: r.reach,
          leads: r.metaLeads,
          landing_page_views: r.landingPageViews,
          conversions: r.metaLeads,
          raw: { frequency: r.frequency } as Json,
        }));
      } else if (platformOf(campaign) === "google") {
        if (!googleToken || !p.customer_id) {
          errors.push(`${campaign.name}: Google Ads isn't connected`);
          continue;
        }
        const daily = await getGoogleCampaignDailyMetrics(googleToken, p.customer_id, p.campaign_id as string, since, until);
        inserts = daily.map((r) => ({
          org_id: orgId,
          campaign_id: campaign.id,
          platform: "google",
          level: "ad_group",
          external_id: r.adGroupId,
          external_name: r.adGroupName,
          parent_external_id: p.campaign_id ?? null,
          date: r.date,
          impressions: r.impressions,
          clicks: r.clicks,
          spend: r.cost,
          reach: 0,
          leads: Math.round(r.conversions),
          landing_page_views: 0,
          conversions: r.conversions,
        }));
      }
      if (inserts.length) {
        const { error } = await admin.from("ad_insights_daily").upsert(inserts, { onConflict: "platform,level,external_id,date" });
        if (error) throw new Error(error.message);
        rows += inserts.length;
      }
    } catch (err) {
      errors.push(`${campaign.name}: ${err instanceof Error ? err.message : "sync failed"}`);
    }
  }
  return { rows, errors };
}

// ─── 2. Score ────────────────────────────────────────────────────────────────

export interface Window {
  spend: number;
  impressions: number;
  clicks: number;
  leads: number;
  landingPageViews: number;
  activeDays: number;
}

export interface EntitySummary {
  externalId: string;
  name: string;
  parentId: string | null;
  last7: Window;
  prev7: Window;
}

export interface CampaignSummary {
  campaignId: string;
  name: string;
  platform: AdPlatform;
  goal: string;
  status: string;
  dailyBudget: number;
  targetCpl: number | null;
  last7: Window;
  prev7: Window;
  appLeads: { last7: number; qualifiedLast7: number; prev7: number; qualifiedPrev7: number };
  entities: EntitySummary[];
}

function emptyWindow(): Window {
  return { spend: 0, impressions: 0, clicks: 0, leads: 0, landingPageViews: 0, activeDays: 0 };
}

function addRow(w: Window, r: { spend: number; impressions: number; clicks: number; leads: number; landing_page_views: number }) {
  w.spend += Number(r.spend);
  w.impressions += Number(r.impressions);
  w.clicks += Number(r.clicks);
  w.leads += Number(r.leads);
  w.landingPageViews += Number(r.landing_page_views);
  if (Number(r.spend) > 0) w.activeDays += 1;
}

export const cpl = (w: Window): number | null => (w.leads > 0 ? w.spend / w.leads : null);
export const ctr = (w: Window): number | null => (w.impressions > 0 ? (w.clicks / w.impressions) * 100 : null);

export async function buildPerformanceSummaries(admin: Admin, orgId: string): Promise<CampaignSummary[]> {
  const campaigns = await launchedCampaigns(admin, orgId);
  if (campaigns.length === 0) return [];
  const lastStart = istDate(-7);
  const prevStart = istDate(-14);

  const [{ data: insightRows }, { data: leadRows }] = await Promise.all([
    admin.from("ad_insights_daily").select("*").eq("org_id", orgId).gte("date", prevStart).lte("date", istDate(-1)),
    admin
      .from("leads")
      .select("source_campaign_id, tags, created_at")
      .eq("org_id", orgId)
      .in("source_campaign_id", campaigns.map((c) => c.id))
      .gte("created_at", `${prevStart}T00:00:00+05:30`),
  ]);

  return campaigns.map((campaign) => {
    const platform = platformOf(campaign) as AdPlatform;
    const summary: CampaignSummary = {
      campaignId: campaign.id,
      name: campaign.name,
      platform,
      goal: campaign.goal,
      status: campaign.status,
      dailyBudget: Number(campaign.budget ?? 0),
      targetCpl: campaign.target_cpl != null ? Number(campaign.target_cpl) : null,
      last7: emptyWindow(),
      prev7: emptyWindow(),
      appLeads: { last7: 0, qualifiedLast7: 0, prev7: 0, qualifiedPrev7: 0 },
      entities: [],
    };

    const entities = new Map<string, EntitySummary>();
    for (const r of (insightRows ?? []).filter((row) => row.campaign_id === campaign.id)) {
      const inLast = r.date >= lastStart;
      addRow(inLast ? summary.last7 : summary.prev7, r);
      const e = entities.get(r.external_id) ?? { externalId: r.external_id, name: r.external_name ?? r.external_id, parentId: r.parent_external_id, last7: emptyWindow(), prev7: emptyWindow() };
      addRow(inLast ? e.last7 : e.prev7, r);
      entities.set(r.external_id, e);
    }
    summary.entities = [...entities.values()].sort((a, b) => b.last7.spend - a.last7.spend).slice(0, 25);

    for (const lead of (leadRows ?? []).filter((l) => l.source_campaign_id === campaign.id)) {
      const day = istDateOf(lead.created_at);
      const qualified = !isUnqualifiedLead(lead.tags);
      if (day >= lastStart) {
        summary.appLeads.last7 += 1;
        if (qualified) summary.appLeads.qualifiedLast7 += 1;
      } else {
        summary.appLeads.prev7 += 1;
        if (qualified) summary.appLeads.qualifiedPrev7 += 1;
      }
    }
    return summary;
  });
}

function istDateOf(iso: string): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(iso));
}

// ─── 3. Rules ────────────────────────────────────────────────────────────────

export interface RecommendationDraft {
  campaignId: string;
  platform: AdPlatform;
  action: AdRecommendationAction;
  targetExternalId: string | null;
  targetName: string | null;
  severity: "info" | "warning" | "critical";
  title: string;
  detail: string;
  params: Record<string, unknown>;
  source: "ai" | "rule";
}

const inr = (n: number) => `₹${Math.round(n).toLocaleString("en-IN")}`;
const LEAD_GOALS = new Set(["leads", "sales"]);
/** Below this much spend, a week's numbers are noise. */
const MIN_SPEND_TO_JUDGE = 500;

export function ruleRecommendations(summaries: CampaignSummary[]): RecommendationDraft[] {
  const recs: RecommendationDraft[] = [];

  for (const s of summaries) {
    const wantsLeads = LEAD_GOALS.has(s.goal);
    const last = s.last7;
    const lastCpl = cpl(last);
    const prevCpl = cpl(s.prev7);
    const benchmark = s.targetCpl ?? lastCpl ?? prevCpl;

    // Money spent, nothing back — the most expensive problem, checked per ad.
    if (wantsLeads) {
      const threshold = Math.max(MIN_SPEND_TO_JUDGE * 2, (benchmark ?? 0) * 2);
      for (const e of s.entities) {
        if (e.last7.spend >= threshold && e.last7.leads === 0) {
          recs.push({
            campaignId: s.campaignId,
            platform: s.platform,
            action: s.platform === "meta" ? "pause_ad" : "review_targeting",
            targetExternalId: e.externalId,
            targetName: e.name,
            severity: "warning",
            title: `${s.platform === "meta" ? "Ad" : "Ad group"} "${e.name}" spent ${inr(e.last7.spend)} with no leads`,
            detail: `${inr(e.last7.spend)} over the last 7 days, ${e.last7.clicks} clicks, 0 leads${benchmark ? ` (a lead normally costs about ${inr(benchmark)})` : ""}. ${s.platform === "meta" ? "Pausing it moves budget to the ads that do convert." : "Check its keywords' search terms for irrelevant searches."}`,
            params: { spend_7d: Math.round(e.last7.spend), clicks_7d: e.last7.clicks },
            source: "rule",
          });
        }
      }
    }

    // Cost per lead jumped week over week.
    if (wantsLeads && lastCpl && prevCpl && last.leads >= 3 && s.prev7.leads >= 3 && lastCpl > prevCpl * 1.5) {
      recs.push({
        campaignId: s.campaignId,
        platform: s.platform,
        action: "review_targeting",
        targetExternalId: null,
        targetName: s.name,
        severity: "warning",
        title: `Cost per lead rose ${Math.round((lastCpl / prevCpl - 1) * 100)}% in a week`,
        detail: `${inr(lastCpl)} per lead in the last 7 days vs ${inr(prevCpl)} the week before (${last.leads} vs ${s.prev7.leads} leads). Usually ad fatigue, a new competitor, or audience saturation.`,
        params: { cpl_7d: Math.round(lastCpl), cpl_prev_7d: Math.round(prevCpl) },
        source: "rule",
      });
    }

    // Above target.
    if (wantsLeads && s.targetCpl && lastCpl && last.leads >= 3 && lastCpl > s.targetCpl * 1.3) {
      recs.push({
        campaignId: s.campaignId,
        platform: s.platform,
        action: "review_targeting",
        targetExternalId: null,
        targetName: s.name,
        severity: "warning",
        title: `Leads cost ${inr(lastCpl)}, above your ${inr(s.targetCpl)} target`,
        detail: `${last.leads} leads for ${inr(last.spend)} in the last 7 days — ${Math.round((lastCpl / s.targetCpl - 1) * 100)}% over target.`,
        params: { cpl_7d: Math.round(lastCpl), target_cpl: s.targetCpl },
        source: "rule",
      });
    }

    // Well under target and using the whole budget — room to grow.
    if (wantsLeads && s.targetCpl && lastCpl && last.leads >= 5 && lastCpl < s.targetCpl * 0.7 && s.dailyBudget > 0 && last.spend / 7 >= s.dailyBudget * 0.9) {
      const newBudget = Math.round(s.dailyBudget * 1.2);
      recs.push({
        campaignId: s.campaignId,
        platform: s.platform,
        action: "change_budget",
        targetExternalId: null,
        targetName: s.name,
        severity: "info",
        title: `Raise the budget to ${inr(newBudget)}/day — leads are ${Math.round((1 - lastCpl / s.targetCpl) * 100)}% under target`,
        detail: `${last.leads} leads at ${inr(lastCpl)} each vs a ${inr(s.targetCpl)} target, and the campaign is spending its full ${inr(s.dailyBudget)}/day. A 20% step keeps Meta/Google out of a new learning phase.`,
        params: { new_daily_budget: newBudget, current_daily_budget: s.dailyBudget },
        source: "rule",
      });
    }

    // Platform counts leads but none reach the app — tracking or form broken, or junk.
    if (wantsLeads && last.leads >= 5 && s.appLeads.last7 === 0) {
      recs.push({
        campaignId: s.campaignId,
        platform: s.platform,
        action: "fix_tracking",
        targetExternalId: null,
        targetName: s.name,
        severity: "critical",
        title: `${s.platform === "meta" ? "Meta" : "Google"} reports ${last.leads} leads, but none arrived here`,
        detail: "The ad platform is counting conversions that never reached your lead list. Check the landing page form, that the destination URL is right, and that the conversion event only fires on a real submission.",
        params: { platform_leads_7d: last.leads, app_leads_7d: 0 },
        source: "rule",
      });
    }

    // Many leads, few qualified — optimising toward junk.
    if (wantsLeads && s.appLeads.last7 >= 5 && s.appLeads.qualifiedLast7 / s.appLeads.last7 < 0.4) {
      recs.push({
        campaignId: s.campaignId,
        platform: s.platform,
        action: "review_targeting",
        targetExternalId: null,
        targetName: s.name,
        severity: "warning",
        title: `Only ${s.appLeads.qualifiedLast7} of ${s.appLeads.last7} leads were qualified`,
        detail: "Most leads this week failed the landing page's qualifying questions. Tighten targeting or the ad copy so it's clear who the offer is for.",
        params: { app_leads_7d: s.appLeads.last7, qualified_7d: s.appLeads.qualifiedLast7 },
        source: "rule",
      });
    }

    // Creative fatigue on Meta.
    if (s.platform === "meta") {
      for (const e of s.entities) {
        const c = ctr(e.last7);
        if (c !== null && e.last7.impressions >= 3000 && c < 0.6) {
          recs.push({
            campaignId: s.campaignId,
            platform: s.platform,
            action: "refresh_creative",
            targetExternalId: e.externalId,
            targetName: e.name,
            severity: "info",
            title: `"${e.name}" has a ${c.toFixed(2)}% click-through rate`,
            detail: `${e.last7.impressions.toLocaleString("en-IN")} impressions, ${e.last7.clicks} clicks in 7 days. Below ~0.8% people are scrolling past — try a new image/video or a sharper first line.`,
            params: { ctr_7d: Number(c.toFixed(2)), impressions_7d: e.last7.impressions },
            source: "rule",
          });
        }
      }
    }
  }
  return recs;
}

// ─── 4. AI review ────────────────────────────────────────────────────────────

// resume_campaign and launch_campaign come from the delivery checks and the weekly planner, not the AI review.
const ACTIONS: AdRecommendationAction[] = ["pause_ad", "pause_campaign", "change_budget", "refresh_creative", "review_targeting", "fix_tracking", "other"];

const REVIEW_SCHEMA = {
  type: "object",
  properties: {
    summary: { type: "string" },
    recommendations: {
      type: "array",
      items: {
        type: "object",
        properties: {
          campaign_id: { type: "string" },
          action: { type: "string", enum: ACTIONS },
          target_external_id: { type: "string" },
          severity: { type: "string", enum: ["info", "warning", "critical"] },
          title: { type: "string" },
          detail: { type: "string" },
          new_daily_budget: { type: "number" },
        },
        required: ["campaign_id", "action", "target_external_id", "severity", "title", "detail", "new_daily_budget"],
        additionalProperties: false,
      },
    },
  },
  required: ["summary", "recommendations"],
  additionalProperties: false,
};

const REVIEW_PROMPT = `You are a senior performance marketer reviewing one Indian business's Meta and Google Ads results for the last 7 days against the 7 days before. Currency is INR.

You get per-campaign and per-ad (Meta) / per-ad-group (Google) numbers, the leads that actually reached the business's lead list ("app_leads", of which "qualified" passed the landing page's questions), each campaign's target cost per lead if set, and the findings automatic rules already raised.

Write:
- summary: 3-5 plain sentences for the business owner: what's working, what's wasting money, what to do first. Quote the real numbers.
- recommendations: at most 5 NEW actions the rules didn't already cover. Return [] if the data is too thin (little spend or few days) — say so in the summary instead.

Rules for recommendations:
- campaign_id must be one of the given campaign ids. target_external_id must be one of that campaign's entity ids for pause_ad, otherwise "".
- pause_ad is only for Meta ads. pause_campaign only when the whole campaign is clearly losing money.
- change_budget: set new_daily_budget between 0.7x and 1.3x the current daily budget; otherwise set new_daily_budget to 0.
- Judge lead quality by app_leads and qualified, not only platform-reported leads.
- Never invent numbers. Don't repeat a rule finding.

You also get this business's memory:
- "learnings": what its past campaigns and changes taught. Apply them; don't suggest something a learning says failed unless the numbers have clearly changed, and say why.
- "recent_decisions": your recent suggestions, what the person decided, and how applied ones turned out ("outcome_verdict"). Don't re-suggest something dismissed in the last 14 days. If a change made things worse, consider undoing it.`;

export interface ReviewMemory {
  learnings: Pick<BrandLearning, "topic" | "statement" | "confidence">[];
  decisions: Awaited<ReturnType<typeof loadRecentDecisions>>;
}

export async function aiPerformanceReview(
  summaries: CampaignSummary[],
  rules: RecommendationDraft[],
  context: { businessName: string; industry: string | null; primaryGoal: string | null },
  memory: ReviewMemory = { learnings: [], decisions: [] },
): Promise<{ summary: string; recommendations: RecommendationDraft[]; model: string; provider: string }> {
  const input = {
    business: context,
    learnings: memory.learnings.map((l) => ({ topic: l.topic, lesson: l.statement, confidence: l.confidence })),
    recent_decisions: memory.decisions.map((d) => ({
      campaign_id: d.campaign_id,
      action: d.action,
      target: d.target_name,
      suggestion: d.title,
      decision: d.status,
      by: d.decided_via,
      decided_on: d.decided_at?.slice(0, 10) ?? null,
      outcome_verdict: d.outcome_verdict,
      outcome: d.outcome_summary,
    })),
    campaigns: summaries.map((s) => ({
      campaign_id: s.campaignId,
      name: s.name,
      platform: s.platform,
      goal: s.goal,
      status: s.status,
      daily_budget: s.dailyBudget,
      target_cpl: s.targetCpl,
      last_7_days: { ...s.last7, cpl: cpl(s.last7), ctr: ctr(s.last7) },
      previous_7_days: { ...s.prev7, cpl: cpl(s.prev7), ctr: ctr(s.prev7) },
      app_leads: s.appLeads,
      entities: s.entities.map((e) => ({ id: e.externalId, name: e.name, last_7_days: { ...e.last7, cpl: cpl(e.last7), ctr: ctr(e.last7) }, previous_7_days: { spend: e.prev7.spend, leads: e.prev7.leads, clicks: e.prev7.clicks } })),
    })),
    rule_findings: rules.map((r) => ({ campaign_id: r.campaignId, action: r.action, target: r.targetName, title: r.title })),
  };

  const client = getAnthropicClient();
  const response = await client.messages.create({
    model: CLAUDE_MODEL,
    max_tokens: 4096,
    system: REVIEW_PROMPT,
    output_config: { format: { type: "json_schema", schema: REVIEW_SCHEMA } },
    messages: [{ role: "user", content: JSON.stringify(input) }],
  });

  const parsed = JSON.parse(response.content.map((b) => b.text).join("")) as {
    summary: string;
    recommendations: Array<{ campaign_id: string; action: string; target_external_id: string; severity: string; title: string; detail: string; new_daily_budget: number }>;
  };

  // Claude's suggestions are checked like user input: real campaign, real ad, bounded budget.
  const byId = new Map(summaries.map((s) => [s.campaignId, s]));
  const recommendations: RecommendationDraft[] = [];
  for (const r of (parsed.recommendations ?? []).slice(0, 5)) {
    const s = byId.get(r.campaign_id);
    const action = r.action as AdRecommendationAction;
    if (!s || !ACTIONS.includes(action) || !r.title) continue;
    const entity = s.entities.find((e) => e.externalId === r.target_external_id);
    if (action === "pause_ad" && (s.platform !== "meta" || !entity)) continue;
    const params: Record<string, unknown> = {};
    if (action === "change_budget") {
      const budget = Math.round(Number(r.new_daily_budget));
      if (!s.dailyBudget || !budget || budget < s.dailyBudget * 0.7 || budget > s.dailyBudget * 1.3 || budget < 100) continue;
      params.new_daily_budget = budget;
      params.current_daily_budget = s.dailyBudget;
    }
    recommendations.push({
      campaignId: s.campaignId,
      platform: s.platform,
      action,
      targetExternalId: entity?.externalId ?? null,
      targetName: entity?.name ?? s.name,
      severity: (["info", "warning", "critical"].includes(r.severity) ? r.severity : "info") as RecommendationDraft["severity"],
      title: r.title.slice(0, 200),
      detail: (r.detail ?? "").slice(0, 1000),
      params,
      source: "ai",
    });
  }
  return { summary: parsed.summary ?? "", recommendations, model: response.model, provider: response.provider };
}

// ─── Orchestration ───────────────────────────────────────────────────────────

export interface ReviewResult {
  campaigns: number;
  synced: number;
  syncErrors: string[];
  newRecommendations: number;
  summary: string | null;
  aiError?: string;
  /** Applied changes judged 7 days on, this run. */
  outcomesChecked: number;
  /** Learnings recorded from those outcomes. */
  learned: number;
  /** Changes autopilot applied by itself, this run. */
  autopilotApplied: number;
}

/** Live on/off state of each Meta campaign, so a campaign that's built but never running gets flagged. */
async function deliveryChecks(admin: Admin, orgId: string, summaries: CampaignSummary[]): Promise<RecommendationDraft[]> {
  const metaSummaries = summaries.filter((s) => s.platform === "meta");
  if (metaSummaries.length === 0) return [];
  const { data: accounts } = await admin.from("social_accounts").select("access_token").eq("org_id", orgId).eq("platform", "meta_ads").eq("is_active", true).limit(1);
  const token = accounts?.[0]?.access_token;
  if (!token) return [];

  const campaigns = await launchedCampaigns(admin, orgId);
  const now = new Date();
  const toCheck = metaSummaries
    .map((s) => ({ s, campaign: campaigns.find((c) => c.id === s.campaignId) }))
    .filter((x): x is { s: CampaignSummary; campaign: Campaign } => !!x.campaign && !!perf(x.campaign).campaign_id && !deliveryCheckIsMoot(x.campaign, x.s, now));

  const items: DeliveryCheckInput[] = [];
  // A few at a time: one-by-one is slow for a business with many campaigns, all at once trips Meta's rate limit.
  for (let i = 0; i < toCheck.length; i += 4) {
    const batch = await Promise.all(
      toCheck.slice(i, i + 4).map(async ({ s, campaign }): Promise<DeliveryCheckInput | null> => {
        const p = perf(campaign);
        try {
          const status = await getMetaDeliveryStatus(token, { campaignId: p.campaign_id as string, adSetId: p.ad_set_id, adId: p.ad_id });
          const recent = s.last7.spend + s.prev7.spend;
          // Only ask Meta for lifetime spend when the last 14 days show none: "never ran" vs "ran, then paused".
          const lifetimeSpend = recent > 0 ? recent : (await getMetaCampaignInsights(token, p.campaign_id as string)).spend;
          return { summary: s, status, lifetimeSpend, createdAt: campaign.created_at, now };
        } catch {
          return null; // Deleted on Meta or the connection lapsed: the sync step already reports that.
        }
      }),
    );
    items.push(...batch.filter((x): x is DeliveryCheckInput => !!x));
  }
  return deliveryRecommendations(items);
}

const recKey = (campaignId: string | null, action: string, target: string | null) => `${campaignId}|${action}|${target ?? ""}`;
// Actions added by migration 023. On a database without it they're saved as "other" so the review still runs.
const ACTIONS_FROM_023 = new Set<AdRecommendationAction>(["resume_campaign", "launch_campaign"]);

export async function runOrgPerformanceReview(admin: Admin, orgId: string): Promise<ReviewResult> {
  const sync = await syncOrgAdInsights(admin, orgId);
  const outcomes = await evaluateDueOutcomes(admin, orgId).catch(() => ({ checked: 0, learned: 0 }));
  const summaries = await buildPerformanceSummaries(admin, orgId);
  const base = { synced: sync.rows, syncErrors: sync.errors, outcomesChecked: outcomes.checked, learned: outcomes.learned };
  if (summaries.length === 0) return { ...base, campaigns: 0, newRecommendations: 0, summary: null, autopilotApplied: 0 };

  const rules = [...ruleRecommendations(summaries), ...(await deliveryChecks(admin, orgId, summaries))];
  const [learnings, decisions] = await Promise.all([loadLearnings(admin, orgId, 25), loadRecentDecisions(admin, orgId)]);

  let ai: Awaited<ReturnType<typeof aiPerformanceReview>> | null = null;
  let aiError: string | undefined;
  const totalSpend = summaries.reduce((sum, s) => sum + s.last7.spend, 0);
  if (totalSpend > 0 && isAnthropicConfigured()) {
    const { data: org } = await admin.from("organizations").select("name, industry").eq("id", orgId).single();
    const { data: brand } = await admin.from("brand_profiles").select("primary_goal").eq("org_id", orgId).maybeSingle();
    try {
      ai = await aiPerformanceReview(summaries, rules, { businessName: org?.name ?? "", industry: org?.industry ?? null, primaryGoal: brand?.primary_goal ?? null }, { learnings, decisions });
    } catch (err) {
      aiError = err instanceof Error ? err.message : "AI review failed";
    }
  }

  // Skip anything already waiting for a decision or dismissed in the last 14 days:
  // a daily run shouldn't pile up duplicates or keep re-asking what was turned down.
  const dismissedSince = new Date(Date.now() - 14 * 86_400_000).toISOString();
  const [{ data: pending }, { data: dismissed }] = await Promise.all([
    admin.from("ad_recommendations").select("campaign_id, action, target_external_id").eq("org_id", orgId).eq("status", "pending"),
    admin.from("ad_recommendations").select("campaign_id, action, target_external_id").eq("org_id", orgId).eq("status", "dismissed").gte("decided_at", dismissedSince),
  ]);
  const seen = new Set([...(pending ?? []), ...(dismissed ?? [])].map((p) => recKey(p.campaign_id, p.action, p.target_external_id)));
  const drafts = [...rules, ...(ai?.recommendations ?? [])].filter((r) => {
    const k = recKey(r.campaignId, r.action, r.targetExternalId);
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });

  let inserted: AdRecommendation[] = [];
  if (drafts.length) {
    const rows = (legacy: boolean) =>
      drafts.map((r) => ({
        org_id: orgId,
        campaign_id: r.campaignId,
        platform: r.platform,
        action: legacy && ACTIONS_FROM_023.has(r.action) ? ("other" as const) : r.action,
        target_external_id: r.targetExternalId,
        target_name: r.targetName,
        severity: r.severity,
        title: r.title,
        detail: r.detail,
        params: r.params as Json,
        source: r.source,
        analysis_date: istDate(0),
      }));
    let { data, error } = await admin.from("ad_recommendations").insert(rows(false)).select("*");
    if (error?.code === "23514") ({ data, error } = await admin.from("ad_recommendations").insert(rows(true)).select("*"));
    if (error) throw new Error(`Couldn't save the review's suggestions: ${error.message}`);
    inserted = data ?? [];
  }

  const autopiloted = await runAutopilot(admin, orgId, inserted, summaries);
  const autopilotedIds = new Set(autopiloted.map((r) => r.id));

  const summaryText = ai?.summary || (totalSpend === 0 ? "No ad spend in the last 7 days, so there's nothing to judge yet." : null);
  await admin.from("ai_reports").insert({
    org_id: orgId,
    report_type: "campaign",
    period_start: istDate(-7),
    period_end: istDate(-1),
    insights: [{ title: "Ad performance summary", detail: summaryText ?? "Rules-only review (AI unavailable)." }] as unknown as Json[],
    recommendations: drafts.map((d) => ({ title: d.title, detail: d.detail })) as unknown as Json[],
    red_flags: drafts.filter((d) => d.severity !== "info").map((d) => ({ title: d.title, detail: d.detail })) as unknown as Json[],
    opportunities: drafts.filter((d) => d.action === "change_budget").map((d) => ({ title: d.title, detail: d.detail })) as unknown as Json[],
    generated_by: ai ? `${ai.provider}:${ai.model}` : "rules",
  });

  const urgent = inserted.filter((d) => d.severity !== "info" && !autopilotedIds.has(d.id));
  if (urgent.length) {
    await notifyOrgMembers(orgId, {
      type: "ai_warning",
      title: `Ad review: ${urgent.length} thing${urgent.length === 1 ? "" : "s"} need${urgent.length === 1 ? "s" : ""} your decision`,
      body: urgent[0].title,
      data: { link: "/performance" } as Json,
    });
  }
  if (autopiloted.length) {
    await notifyOrgMembers(orgId, {
      type: "ai_warning",
      title: `Autopilot made ${autopiloted.length} change${autopiloted.length === 1 ? "" : "s"} to your ads`,
      body: autopiloted.map((r) => r.result ?? r.title).join(" "),
      data: { link: "/performance" } as Json,
    });
  }

  return { ...base, campaigns: summaries.length, newRecommendations: drafts.length, summary: summaryText, aiError, autopilotApplied: autopiloted.length };
}

/** Applies the rule findings autopilot is allowed to (see autopilot.ts). Off unless the business switched it on. */
async function runAutopilot(admin: Admin, orgId: string, inserted: AdRecommendation[], summaries: CampaignSummary[]): Promise<AdRecommendation[]> {
  if (inserted.length === 0) return [];
  const { data: org, error } = await admin.from("organizations").select("autopilot").eq("id", orgId).single();
  if (error) return []; // No autopilot column before migration 023: treat as off.
  const settings = parseAutopilot(org?.autopilot);
  if (!settings.enabled) return [];

  const [{ count: doneToday }, { data: budgetChanges }, { data: pausedAds }, campaigns, { data: metaAccounts }] = await Promise.all([
    admin.from("ad_recommendations").select("id", { count: "exact", head: true }).eq("org_id", orgId).eq("decided_via", "autopilot").gte("decided_at", `${istDate(0)}T00:00:00+05:30`),
    admin.from("ad_recommendations").select("campaign_id, decided_at").eq("org_id", orgId).eq("action", "change_budget").eq("status", "applied").order("decided_at", { ascending: false }).limit(50),
    admin.from("ad_recommendations").select("target_external_id").eq("org_id", orgId).eq("action", "pause_ad").eq("status", "applied"),
    launchedCampaigns(admin, orgId),
    admin.from("social_accounts").select("access_token").eq("org_id", orgId).eq("platform", "meta_ads").eq("is_active", true).limit(1),
  ]);
  let left = AUTOPILOT_MAX_ACTIONS_PER_DAY - (doneToday ?? 0);
  const now = new Date();
  const applied: AdRecommendation[] = [];
  const stoppedAdIds = new Set((pausedAds ?? []).map((r) => r.target_external_id).filter((id): id is string => !!id));
  const metaToken = metaAccounts?.[0]?.access_token ?? null;

  for (const rec of inserted) {
    if (left <= 0) break;
    const draft: RecommendationDraft = {
      campaignId: rec.campaign_id ?? "",
      platform: rec.platform,
      action: rec.action,
      targetExternalId: rec.target_external_id,
      targetName: rec.target_name,
      severity: rec.severity,
      title: rec.title,
      detail: rec.detail,
      params: (rec.params ?? {}) as Record<string, unknown>,
      source: rec.source,
    };
    const decision = autopilotDecision(draft, {
      settings,
      summary: summaries.find((s) => s.campaignId === rec.campaign_id),
      lastBudgetChangeAt: budgetChanges?.find((b) => b.campaign_id === rec.campaign_id)?.decided_at ?? null,
      now,
      stoppedAdIds,
    });
    if (!decision.apply) continue;

    // Last week's spend can be stale (an ad paused by hand since), so ask Meta which ads are live right now.
    // If that can't be confirmed, leave it for a person.
    if (rec.action === "pause_ad") {
      const campaign = campaigns.find((c) => c.id === rec.campaign_id);
      const metaCampaignId = campaign ? perf(campaign).campaign_id : null;
      if (!metaToken || !metaCampaignId) continue;
      const live = await listActiveMetaAdIds(metaToken, metaCampaignId).catch(() => null);
      if (!live || !live.some((id) => id !== rec.target_external_id && !stoppedAdIds.has(id))) continue;
    }

    // Claimed exactly like a person's click, so it can't also be approved by hand.
    const { data: claimed } = await admin
      .from("ad_recommendations")
      .update({ status: "applied", decided_via: "autopilot", decided_at: now.toISOString() })
      .eq("id", rec.id)
      .eq("status", "pending")
      .select("id");
    if (!claimed?.length) continue;
    left -= 1;
    try {
      const result = `Autopilot: ${await applyRecommendation(admin, rec)}`;
      await admin.from("ad_recommendations").update({ result }).eq("id", rec.id);
      applied.push({ ...rec, status: "applied", decided_via: "autopilot", result });
      if (rec.action === "pause_ad" && rec.target_external_id) stoppedAdIds.add(rec.target_external_id);
    } catch (err) {
      await admin.from("ad_recommendations").update({ status: "failed", result: `Autopilot couldn't apply it: ${err instanceof Error ? err.message : "unknown error"}` }).eq("id", rec.id);
    }
  }
  return applied;
}

// ─── 7. Act ──────────────────────────────────────────────────────────────────

/** Carries out an approved recommendation on the ad platform. Returns a human-readable result. */
export async function applyRecommendation(admin: Admin, rec: AdRecommendation): Promise<string> {
  if (rec.action === "launch_campaign") throw new Error("Open the campaign builder from this suggestion to build it. Nothing is launched without you.");
  if (!["pause_ad", "pause_campaign", "change_budget", "resume_campaign"].includes(rec.action)) return "Marked as done.";
  if (!rec.campaign_id) throw new Error("This recommendation isn't linked to a campaign");

  const { data: campaign } = await admin.from("campaigns").select("*").eq("id", rec.campaign_id).single();
  if (!campaign) throw new Error("The campaign no longer exists");
  const p = perf(campaign);
  const params = (rec.params ?? {}) as { new_daily_budget?: number };

  if (rec.platform === "meta") {
    const { data: accounts } = await admin.from("social_accounts").select("*").eq("org_id", rec.org_id).eq("platform", "meta_ads").eq("is_active", true);
    const token = accounts?.[0]?.access_token;
    if (!token) throw new Error("Meta isn't connected");

    if (rec.action === "resume_campaign") {
      if (!p.campaign_id) throw new Error("Missing the Meta campaign id");
      const keepAdPaused = await adWasPausedOnPurpose(admin, rec.org_id, p.ad_id);
      const metaCampaignId = p.campaign_id;
      const endsAt = await switchOnWithRunWindow(admin, token, campaign, () =>
        setMetaCampaignDelivery(token, { campaignId: metaCampaignId, adSetId: p.ad_set_id, adId: p.ad_id }, "ACTIVE", { keepAdPaused }),
      );
      await admin.from("campaigns").update({ status: "active" }).eq("id", campaign.id);
      return `Switched on "${campaign.name}" on Meta (campaign, ad set${keepAdPaused ? "" : " and ad"})${endsAt ? `; it stops by itself on ${endsAt.toLocaleDateString("en-IN", { timeZone: "Asia/Kolkata", day: "numeric", month: "short" })}` : ""}.`;
    }
    if (rec.action === "pause_ad") {
      if (!rec.target_external_id) throw new Error("No ad to pause");
      await updateMetaAdStatus(token, rec.target_external_id, "PAUSED");
      return `Paused ad "${rec.target_name ?? rec.target_external_id}" on Meta.`;
    }
    if (rec.action === "pause_campaign") {
      await updateMetaCampaignStatus(token, p.campaign_id as string, "PAUSED");
      await admin.from("campaigns").update({ status: "paused" }).eq("id", campaign.id);
      return `Paused campaign "${campaign.name}" on Meta.`;
    }
    const budget = Number(params.new_daily_budget);
    if (!p.ad_set_id || !budget) throw new Error("No ad set or budget to change");
    await updateMetaAdSetBudget(token, p.ad_set_id, budget);
    await admin.from("campaigns").update({ budget }).eq("id", campaign.id);
    return `Daily budget set to ₹${budget} on Meta.`;
  }

  const account = await getGoogleAccount(admin, rec.org_id, "google_ads");
  if (!account) throw new Error("Google Ads isn't connected");
  const token = await getFreshGoogleAccessToken(admin, account);
  if (!p.customer_id) throw new Error("Missing Google Ads account for this campaign");

  if (rec.action === "pause_campaign" || rec.action === "resume_campaign") {
    const on = rec.action === "resume_campaign";
    await setGoogleCampaignStatus(token, p.customer_id, p.campaign_resource as string, on ? "ENABLED" : "PAUSED");
    await admin.from("campaigns").update({ status: on ? "active" : "paused" }).eq("id", campaign.id);
    return `${on ? "Switched on" : "Paused"} campaign "${campaign.name}" on Google Ads.`;
  }
  if (rec.action === "change_budget") {
    const budget = Number(params.new_daily_budget);
    if (!p.budget_resource || !budget) throw new Error("No budget to change");
    await setGoogleCampaignBudget(token, p.customer_id, p.budget_resource, budget);
    await admin.from("campaigns").update({ budget }).eq("id", campaign.id);
    return `Daily budget set to ${budget} on Google Ads.`;
  }
  throw new Error("Google Ads ad groups can't be paused from here yet — do it in Google Ads");
}

/** True if an approved "pause this ad" stopped this ad: switching the campaign back on must not undo that. */
export async function adWasPausedOnPurpose(admin: Admin, orgId: string, adId: string | null | undefined): Promise<boolean> {
  if (!adId) return false;
  const { data } = await admin.from("ad_recommendations").select("id").eq("org_id", orgId).eq("action", "pause_ad").eq("status", "applied").eq("target_external_id", adId).limit(1);
  return !!data?.length;
}
