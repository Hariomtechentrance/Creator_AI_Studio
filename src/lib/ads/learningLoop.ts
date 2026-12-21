import type { SupabaseClient } from "@supabase/supabase-js";
import { getMetaCampaignInsights, getMetaDeliveryStatus } from "@/lib/ads/metaAds";
import { isUnqualifiedLead, parseQualifyingFields } from "@/lib/leads/qualification";
import { judgeOutcome, learningFromOutcome, outcomeWindows, emptyOutcomeWindow, addDays, istDateOf, type OutcomeWindow, type OutcomeInput } from "@/lib/ads/outcomes";
import { extractCampaignLearnings, type CampaignResult, type ExistingLearning } from "@/lib/ai/learnings";
import { carryOverPhases, generateMarketingPlan, parsePlan, type ConnectedChannels, type MarketingPlan, type PhaseStatus } from "@/lib/ai/marketingPlan";
import { proposeNextSteps } from "@/lib/ai/nextSteps";
import type { BrandLearning, Campaign, Database, Json } from "@/types/database";

// The memory around the daily ad review:
//   outcomes   — 7 days after a change, did it work? (evaluateDueOutcomes)
//   learnings  — what this business's campaigns taught (refreshCampaignLearnings)
//   plan       — the staged strategy campaigns are built from (generateAndSavePlan)
//   next steps — what to launch next, proposed weekly (planNextStepsForOrg)
// Every reader here tolerates the tables not existing yet (migration 023), so
// the rest of the app keeps working on a database that hasn't caught up.

type Db = SupabaseClient<Database>;

const PAGE = 1000; // PostgREST's default row cap per request.

/** Reads every row of a query page by page, so a busy business's newest rows aren't silently cut off. */
async function readAllRows<T>(page: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: { message: string } | null }>, maxRows = 50_000): Promise<T[]> {
  const rows: T[] = [];
  for (let from = 0; from < maxRows; from += PAGE) {
    const { data, error } = await page(from, from + PAGE - 1);
    if (error) throw new Error(error.message);
    rows.push(...(data ?? []));
    if (!data || data.length < PAGE) break;
  }
  return rows;
}

/** True for "table/column doesn't exist yet": the migration hasn't been applied. */
export function isMissingSchema(error: { code?: string; message?: string } | null | undefined): boolean {
  return !!error && (error.code === "PGRST205" || error.code === "42P01" || error.code === "42703" || /does not exist|schema cache/i.test(error.message ?? ""));
}

export const LEARNING_LOOP_MIGRATION_HINT = "Run supabase/migrations/023_learning_loop.sql in the Supabase SQL editor first.";

// ─── Learnings ───────────────────────────────────────────────────────────────

export async function loadLearnings(db: Db, orgId: string, limit = 30): Promise<BrandLearning[]> {
  const { data, error } = await db.from("brand_learnings").select("*").eq("org_id", orgId).eq("status", "active").order("created_at", { ascending: false }).limit(limit);
  if (error) return [];
  return data ?? [];
}

export function asExisting(learnings: BrandLearning[]): ExistingLearning[] {
  return learnings.map((l) => ({ id: l.id, topic: l.topic, statement: l.statement, source: l.source, created_at: l.created_at }));
}

/** What was suggested lately, what the person decided, and how it turned out: the review's memory of its own advice. */
export async function loadRecentDecisions(db: Db, orgId: string, days = 30) {
  const since = new Date(Date.now() - days * 86_400_000).toISOString();
  const { data, error } = await db
    .from("ad_recommendations")
    .select("campaign_id, action, target_name, title, status, decided_via, decided_at, outcome_verdict, outcome, created_at")
    .eq("org_id", orgId)
    .neq("status", "pending")
    .gte("created_at", since)
    .order("created_at", { ascending: false })
    .limit(40);
  if (error) {
    // Before migration 023 there are no outcome columns; fall back to the decision alone.
    const { data: basic } = await db.from("ad_recommendations").select("campaign_id, action, target_name, title, status, decided_at, created_at").eq("org_id", orgId).neq("status", "pending").gte("created_at", since).limit(40);
    return (basic ?? []).map((d) => ({ ...d, decided_via: "person", outcome_verdict: null, outcome_summary: null }));
  }
  return (data ?? []).map((d) => ({
    campaign_id: d.campaign_id,
    action: d.action,
    target_name: d.target_name,
    title: d.title,
    status: d.status,
    decided_via: d.decided_via,
    decided_at: d.decided_at,
    created_at: d.created_at,
    outcome_verdict: d.outcome_verdict,
    outcome_summary: (d.outcome as { summary?: string } | null)?.summary ?? null,
  }));
}

// ─── Outcomes ────────────────────────────────────────────────────────────────

/** Judges every change applied at least 8 days ago that hasn't been judged, and records what it taught. */
export async function evaluateDueOutcomes(admin: Db, orgId: string): Promise<{ checked: number; learned: number }> {
  const cutoff = new Date(Date.now() - (7 + 1) * 86_400_000).toISOString();
  const { data: due, error } = await admin
    .from("ad_recommendations")
    .select("*")
    .eq("org_id", orgId)
    .eq("status", "applied")
    .is("outcome_checked_at", null)
    .lte("decided_at", cutoff)
    .neq("action", "launch_campaign")
    .order("decided_at")
    .limit(25);
  if (error || !due?.length) return { checked: 0, learned: 0 };

  let learned = 0;
  for (const rec of due) {
    const checkedAt = new Date().toISOString();
    if (!rec.campaign_id || !rec.decided_at) {
      await admin.from("ad_recommendations").update({ outcome_checked_at: checkedAt, outcome_verdict: "too_little_data" }).eq("id", rec.id);
      continue;
    }
    const windows = outcomeWindows(istDateOf(rec.decided_at));
    const [{ data: rows }, { data: leads }] = await Promise.all([
      admin.from("ad_insights_daily").select("date, spend, impressions, clicks, leads").eq("campaign_id", rec.campaign_id).gte("date", windows.before.from).lte("date", windows.after.to),
      admin.from("leads").select("created_at, tags").eq("source_campaign_id", rec.campaign_id).gte("created_at", `${windows.before.from}T00:00:00+05:30`).lte("created_at", `${windows.after.to}T23:59:59+05:30`),
    ]);
    const before = emptyOutcomeWindow();
    const after = emptyOutcomeWindow();
    const pick = (date: string): OutcomeWindow | null => (date >= windows.before.from && date <= windows.before.to ? before : date >= windows.after.from && date <= windows.after.to ? after : null);
    for (const r of rows ?? []) {
      const w = pick(r.date);
      if (!w) continue;
      w.spend += Number(r.spend);
      w.impressions += Number(r.impressions);
      w.clicks += Number(r.clicks);
      w.platformLeads += Number(r.leads);
    }
    for (const l of leads ?? []) {
      const w = pick(istDateOf(l.created_at));
      if (!w) continue;
      w.appLeads += 1;
      if (!isUnqualifiedLead(l.tags)) w.qualifiedLeads += 1;
    }

    const input: OutcomeInput = { action: rec.action, title: rec.title, targetName: rec.target_name, params: (rec.params ?? {}) as Record<string, unknown>, before, after };
    const outcome = judgeOutcome(input);
    await admin
      .from("ad_recommendations")
      .update({ outcome: { ...outcome, windows } as unknown as Json, outcome_verdict: outcome.verdict, outcome_checked_at: checkedAt })
      .eq("id", rec.id);

    const lesson = learningFromOutcome(input, outcome);
    if (lesson) {
      const { error: insertError } = await admin.from("brand_learnings").insert({
        org_id: orgId,
        campaign_id: rec.campaign_id,
        recommendation_id: rec.id,
        topic: lesson.topic,
        statement: lesson.statement,
        confidence: lesson.confidence,
        evidence: lesson.evidence as Json,
        source: "outcome",
      });
      if (!insertError) learned += 1;
    }
  }
  return { checked: due.length, learned };
}

// ─── Campaign results ────────────────────────────────────────────────────────

interface Perf {
  launched_platform?: string;
  campaign_id?: string;
  ad_set_id?: string;
  ad_id?: string;
  destination_url?: string;
  plan_phase?: string;
}

const perfOf = (c: Campaign) => (c.performance ?? {}) as unknown as Perf;

/** True when the lead answered at least one of the landing page's qualifying questions. */
function answeredScreening(customFields: unknown): boolean {
  if (!customFields || typeof customFields !== "object" || Array.isArray(customFields)) return false;
  return Object.values(customFields).some((v) => typeof v === "string" && v.trim() !== "");
}

function destinationOf(c: Campaign): string | null {
  const p = perfOf(c);
  if (p.destination_url) return p.destination_url;
  return c.ai_strategy?.match(/Destination:\s*(\S+)/)?.[1] ?? null;
}

export async function launchedCampaignsOf(db: Db, orgId: string): Promise<Campaign[]> {
  const { data } = await db.from("campaigns").select("*").eq("org_id", orgId).in("performance->>launched_platform", ["facebook", "google_ads"]).order("created_at");
  return (data ?? []).filter((c) => !!perfOf(c).campaign_id);
}

/**
 * Everything each launched campaign did, for the AI steps. With `liveMeta`,
 * lifetime numbers and on/off state come straight from Meta (works even for
 * campaigns from before the daily sync existed); otherwise from the synced rows.
 */
export async function loadCampaignResults(admin: Db, orgId: string, opts: { liveMeta: boolean }): Promise<CampaignResult[]> {
  const campaigns = await launchedCampaignsOf(admin, orgId);
  if (campaigns.length === 0) return [];

  const firstLaunch = campaigns[0].created_at; // launchedCampaignsOf sorts oldest first
  const [{ data: accounts }, insightRows, leads] = await Promise.all([
    admin.from("social_accounts").select("access_token").eq("org_id", orgId).eq("platform", "meta_ads").eq("is_active", true).limit(1),
    readAllRows((from, to) =>
      admin.from("ad_insights_daily").select("campaign_id, date, spend, impressions, clicks, leads, landing_page_views").eq("org_id", orgId).in("campaign_id", campaigns.map((c) => c.id)).order("date").order("id").range(from, to),
    ),
    readAllRows((from, to) =>
      admin.from("leads").select("created_at, tags, company, status, source_campaign_id, custom_fields").eq("org_id", orgId).gte("created_at", firstLaunch).order("created_at").order("id").range(from, to),
    ),
  ]);
  const metaToken = accounts?.[0]?.access_token ?? null;

  // Leads from before attribution existed carry no campaign. Give one to a
  // campaign only when exactly one in-app landing-page campaign was running then.
  const windows = campaigns.map((c) => {
    const start = new Date(c.created_at).getTime();
    const end = c.end_date ? new Date(`${addDays(c.end_date, 2)}T00:00:00+05:30`).getTime() : start + 30 * 86_400_000;
    return { id: c.id, start, end, usesAppPage: /\/lp\//.test(destinationOf(c) ?? "") };
  });
  const leadsByCampaign = new Map<string, Array<{ tags: string[] | null; company: string | null; status: string; byDate: boolean; screened: boolean }>>();
  for (const l of leads) {
    let id = l.source_campaign_id;
    let byDate = false;
    if (!id) {
      const t = new Date(l.created_at).getTime();
      const matches = windows.filter((w) => w.usesAppPage && t >= w.start && t <= w.end);
      if (matches.length === 1) {
        id = matches[0].id;
        byDate = true;
      }
    }
    if (!id) continue;
    const list = leadsByCampaign.get(id) ?? [];
    list.push({ tags: l.tags, company: l.company, status: l.status, byDate, screened: answeredScreening(l.custom_fields) || !!l.company?.trim() });
    leadsByCampaign.set(id, list);
  }

  const results: CampaignResult[] = [];
  for (const c of campaigns) {
    const p = perfOf(c);
    const platform = p.launched_platform === "google_ads" ? "google" : "meta";
    const rows = insightRows.filter((r) => r.campaign_id === c.id);
    const spentDays = rows.filter((r) => Number(r.spend) > 0).map((r) => r.date).sort();
    let totals = rows.reduce(
      (t, r) => ({ spend: t.spend + Number(r.spend), impressions: t.impressions + Number(r.impressions), clicks: t.clicks + Number(r.clicks), leads: t.leads + Number(r.leads), lpv: t.lpv + Number(r.landing_page_views) }),
      { spend: 0, impressions: 0, clicks: 0, leads: 0, lpv: 0 },
    );
    let hasData = rows.length > 0;
    let deliveryNote: string | null = null;

    if (platform === "meta" && opts.liveMeta && metaToken && p.campaign_id) {
      try {
        const life = await getMetaCampaignInsights(metaToken, p.campaign_id);
        if (life.hasData) {
          totals = { spend: life.spend, impressions: life.impressions, clicks: life.clicks, leads: life.metaLeads, lpv: life.landingPageViews };
          hasData = true;
        } else {
          const status = await getMetaDeliveryStatus(metaToken, { campaignId: p.campaign_id, adSetId: p.ad_set_id, adId: p.ad_id });
          const ended = status.endsAt && new Date(status.endsAt).getTime() < Date.now();
          deliveryNote =
            status.ad === "DISAPPROVED"
              ? `Never shown: Meta rejected the ad. ${status.adReviewFeedback ?? ""}`.trim()
              : ended
                ? `Never shown to anyone: built switched off and never switched on; it reached its end date (${istDateOf(status.endsAt as string)}) with ₹0 spent.`
                : `Never shown yet: still switched off on Meta (campaign ${status.campaign?.toLowerCase()}, ad set ${status.adSet?.toLowerCase()}).`;
        }
      } catch (err) {
        deliveryNote = `Couldn't read results from Meta: ${err instanceof Error ? err.message : "unknown error"}`;
      }
    } else if (!hasData) {
      deliveryNote = "No results synced yet.";
    } else {
      // Synced rows only exist from the first daily sync after launch: say so, rather than let a partial count read as the whole run.
      const firstSynced = rows.map((r) => r.date).sort()[0];
      const launched = istDateOf(c.created_at);
      if (firstSynced && firstSynced > addDays(launched, 1)) deliveryNote = `Partial numbers: they start on ${firstSynced}; days from ${launched} until then weren't synced.`;
    }

    const appLeads = leadsByCampaign.get(c.id) ?? [];
    const byStatus: Record<string, number> = {};
    for (const l of appLeads) byStatus[l.status] = (byStatus[l.status] ?? 0) + 1;
    const disqualified = appLeads.filter((l) => isUnqualifiedLead(l.tags)).length;
    const screened = appLeads.filter((l) => l.screened);
    const destination = destinationOf(c);
    // Meta only counts a page view on a page that carries its pixel, which our
    // own /lp/ pages do. Zero views on any other page means "not measured".
    const pageViewsMeasured = totals.lpv > 0 || /\/lp\//.test(destination ?? "");
    const copy = c.ai_strategy?.split(/\nCTA:/)[0]?.trim() ?? null;

    results.push({
      campaign_id: c.id,
      name: c.name,
      platform,
      objective: c.goal,
      status_in_app: c.status,
      built_on: istDateOf(c.created_at),
      ran_from: spentDays[0] ?? c.start_date,
      ran_to: spentDays[spentDays.length - 1] ?? c.end_date,
      daily_budget_inr: Number(c.budget ?? 0),
      target_cpl_inr: c.target_cpl != null ? Number(c.target_cpl) : null,
      audience: c.target_audience,
      ad_copy: copy ? copy.slice(0, 700) : null,
      destination,
      plan_phase: p.plan_phase ?? null,
      results: hasData
        ? {
            spend_inr: Math.round(totals.spend),
            impressions: totals.impressions,
            clicks: totals.clicks,
            ctr_pct: totals.impressions ? Number(((totals.clicks / totals.impressions) * 100).toFixed(2)) : null,
            landing_page_views: pageViewsMeasured ? totals.lpv : null,
            page_view_rate_pct: pageViewsMeasured && totals.clicks ? Math.round((totals.lpv / totals.clicks) * 100) : null,
            platform_leads: totals.leads,
          }
        : null,
      app_leads: {
        total: appLeads.length,
        passed_screening: screened.filter((l) => !isUnqualifiedLead(l.tags)).length,
        not_screened: appLeads.length - screened.length,
        disqualified_or_spam: disqualified,
        with_company_name: appLeads.filter((l) => !!l.company?.trim()).length,
        by_status: byStatus,
        ...(appLeads.some((l) => l.byDate) ? { matched_by_date: appLeads.filter((l) => l.byDate).length } : {}),
      },
      delivery_note: deliveryNote,
    });
  }
  return results;
}

/** Asks the AI what the campaigns taught, stores new lessons and retires contradicted ones. */
export async function refreshCampaignLearnings(admin: Db, orgId: string): Promise<{ added: number; retired: number; generatedBy: string | null }> {
  const [campaigns, existing, { data: org }, { data: brand }] = await Promise.all([
    loadCampaignResults(admin, orgId, { liveMeta: true }),
    loadLearnings(admin, orgId, 60),
    admin.from("organizations").select("name, industry").eq("id", orgId).single(),
    admin.from("brand_profiles").select("primary_goal").eq("org_id", orgId).maybeSingle(),
  ]);
  if (campaigns.length === 0) return { added: 0, retired: 0, generatedBy: null };

  const result = await extractCampaignLearnings({
    business: { name: org?.name ?? "", industry: org?.industry ?? null, primaryGoal: brand?.primary_goal ?? null },
    campaigns,
    existing: asExisting(existing),
  });

  let added = 0;
  if (result.add.length) {
    const { error } = await admin.from("brand_learnings").insert(
      result.add.map((l) => ({
        org_id: orgId,
        campaign_id: l.campaignId,
        topic: l.topic,
        statement: l.statement,
        confidence: l.confidence,
        source: "campaign_result" as const,
        evidence: { generated_by: result.generatedBy, campaign: campaigns.find((c) => c.campaign_id === l.campaignId) ?? null } as unknown as Json,
      })),
    );
    if (error) throw new Error(isMissingSchema(error) ? LEARNING_LOOP_MIGRATION_HINT : error.message);
    added = result.add.length;
  }
  if (result.retire.length) {
    await admin.from("brand_learnings").update({ status: "retired", updated_at: new Date().toISOString() }).eq("org_id", orgId).in("id", result.retire);
  }
  return { added, retired: result.retire.length, generatedBy: result.generatedBy };
}

// ─── Plan ────────────────────────────────────────────────────────────────────

export async function loadActivePlan(db: Db, orgId: string): Promise<{ id: string; plan: MarketingPlan; createdAt: string; generatedBy: string | null } | null> {
  const { data, error } = await db.from("marketing_plans").select("*").eq("org_id", orgId).eq("status", "active").maybeSingle();
  if (error || !data) return null;
  const plan = parsePlan(data.plan);
  return plan ? { id: data.id, plan, createdAt: data.created_at, generatedBy: data.generated_by } : null;
}

export async function connectedChannels(db: Db, orgId: string): Promise<ConnectedChannels> {
  const { data } = await db.from("social_accounts").select("platform").eq("org_id", orgId).eq("is_active", true);
  const has = (p: string) => (data ?? []).some((a) => a.platform === p);
  return { metaAds: has("meta_ads"), facebookPage: has("facebook"), instagram: has("instagram"), googleAds: has("google_ads"), googleBusiness: has("google_business") };
}

export async function generateAndSavePlan(admin: Db, orgId: string, userId: string | null): Promise<{ id: string; plan: MarketingPlan; generatedBy: string }> {
  const [{ data: org }, { data: brand }, { data: site }, leads, { data: pages }, connected, campaigns, learnings] = await Promise.all([
    admin.from("organizations").select("name, industry, industry_niche, description, website, meta_pixel_id").eq("id", orgId).single(),
    admin.from("brand_profiles").select("*").eq("org_id", orgId).maybeSingle(),
    admin.from("org_websites").select("domain, ai_summary").eq("org_id", orgId).order("created_at").limit(1).maybeSingle(),
    readAllRows((from, to) => admin.from("leads").select("status, source, tags").eq("org_id", orgId).order("id").range(from, to)),
    admin.from("landing_pages").select("slug, title, status, qualifying_fields").eq("org_id", orgId).order("updated_at", { ascending: false }).limit(10),
    connectedChannels(admin, orgId),
    loadCampaignResults(admin, orgId, { liveMeta: true }),
    loadLearnings(admin, orgId, 40),
  ]);
  if (!org) throw new Error("Business not found");

  const byStatus: Record<string, number> = {};
  const bySource: Record<string, number> = {};
  for (const l of leads) {
    byStatus[l.status] = (byStatus[l.status] ?? 0) + 1;
    bySource[l.source] = (bySource[l.source] ?? 0) + 1;
  }

  const { plan, generatedBy } = await generateMarketingPlan({
    business: {
      name: org.name,
      industry: org.industry,
      niche: org.industry_niche,
      description: org.description,
      website: org.website,
      business_type: brand?.business_type ?? null,
      offerings: brand?.offerings ?? [],
      target_audience: brand?.target_audience ?? null,
      unique_selling_points: brand?.unique_selling_points ?? [],
      pain_points_solved: brand?.pain_points_solved ?? [],
      competitors: brand?.competitors ?? [],
      primary_goal: brand?.primary_goal ?? null,
      marketing_experience: brand?.marketing_experience ?? null,
      brand_summary: brand?.ai_brand_summary ?? null,
    },
    website: site ? { domain: site.domain, understanding: site.ai_summary } : null,
    landingPages: (pages ?? []).map((pg) => ({ url_path: `/lp/${pg.slug}`, title: pg.title, status: pg.status, qualifying_questions: parseQualifyingFields(pg.qualifying_fields).map((f) => f.label) })),
    tracking: { meta_pixel_set: !!org.meta_pixel_id },
    leadStats: { total: leads.length, by_status: byStatus, by_source: bySource },
    connected,
    budgetRange: brand?.monthly_budget_range ?? null,
    campaigns,
    learnings: asExisting(learnings),
  });
  if (plan.phases.length === 0) throw new Error("The AI didn't return a usable plan. Try again.");

  const previous = await loadActivePlan(admin, orgId);
  if (previous) carryOverPhases(previous.plan, plan);
  const id = await swapActivePlan(admin, orgId, previous?.id ?? null, { plan: plan as unknown as Json, generated_by: generatedBy, created_by: userId });
  return { id, plan, generatedBy };
}

/**
 * Makes a new plan the active one. It is saved first (as archived), then the old one is retired
 * and the new one switched on, undoing each step on failure: the business never ends up with no plan.
 */
async function swapActivePlan(admin: Db, orgId: string, previousId: string | null, row: { plan: Json; generated_by: string; created_by: string | null }): Promise<string> {
  const now = () => new Date().toISOString();
  const { data: saved, error } = await admin.from("marketing_plans").insert({ org_id: orgId, status: "archived", ...row }).select("id").single();
  if (error || !saved) throw new Error(isMissingSchema(error) ? LEARNING_LOOP_MIGRATION_HINT : error?.message ?? "Couldn't save the plan");

  if (previousId) {
    const { error: retireError } = await admin.from("marketing_plans").update({ status: "archived", updated_at: now() }).eq("id", previousId).eq("status", "active");
    if (retireError) {
      await admin.from("marketing_plans").delete().eq("id", saved.id);
      throw new Error(`Couldn't replace the plan: ${retireError.message}`);
    }
  }
  const { error: activateError } = await admin.from("marketing_plans").update({ status: "active", updated_at: now() }).eq("id", saved.id);
  if (activateError) {
    // Most likely another rewrite finished first (one active plan per business). Put the old plan back if nothing replaced it.
    await admin.from("marketing_plans").delete().eq("id", saved.id);
    if (previousId) {
      const { data: current } = await admin.from("marketing_plans").select("id").eq("org_id", orgId).eq("status", "active").maybeSingle();
      if (!current) await admin.from("marketing_plans").update({ status: "active", updated_at: now() }).eq("id", previousId);
    }
    throw new Error("The plan was being rewritten twice at once. Reload to see the current plan.");
  }
  return saved.id;
}

/** Marks a plan phase as running/done/skipped, and links a campaign built for it. */
export async function updatePlanPhase(admin: Db, orgId: string, phaseKey: string, patch: { status?: PhaseStatus; addCampaignId?: string }): Promise<boolean> {
  const active = await loadActivePlan(admin, orgId);
  const phase = active?.plan.phases.find((p) => p.key === phaseKey);
  if (!active || !phase) return false;
  if (patch.status) phase.status = patch.status;
  if (patch.addCampaignId && !phase.campaign_ids.includes(patch.addCampaignId)) phase.campaign_ids.push(patch.addCampaignId);
  const { error } = await admin.from("marketing_plans").update({ plan: active.plan as unknown as Json, updated_at: new Date().toISOString() }).eq("id", active.id);
  return !error;
}

// ─── Next steps ──────────────────────────────────────────────────────────────

/** True when this business's last weekly review (its "weekly" report) is 7+ days old, or it never had one. */
export async function weeklyReviewDue(admin: Db, orgId: string, now = new Date()): Promise<boolean> {
  const { data } = await admin.from("ai_reports").select("created_at").eq("org_id", orgId).eq("report_type", "weekly").order("created_at", { ascending: false }).limit(1).maybeSingle();
  if (!data) return true;
  return now.getTime() - new Date(data.created_at).getTime() >= 7 * 86_400_000 - 3 * 3_600_000; // a few hours' slack for the cron's start time
}

/** Records a weekly review that ended without proposals (no plan yet, one already waiting), so it isn't redone tomorrow. */
export async function markWeeklyReview(admin: Db, orgId: string, outcome: string): Promise<void> {
  const today = istDateOf(new Date().toISOString());
  await admin.from("ai_reports").insert({
    org_id: orgId,
    report_type: "weekly",
    period_start: addDays(today, -7),
    period_end: today,
    insights: [{ title: "Weekly review", detail: outcome }] as unknown as Json[],
    recommendations: [] as Json[],
    red_flags: [] as Json[],
    opportunities: [] as Json[],
    generated_by: "rules",
  });
}

/** Weekly planner: proposes up to 2 campaigns to launch next, as suggestions that need a person. */
export async function planNextStepsForOrg(admin: Db, orgId: string): Promise<{ summary: string | null; created: number; reason?: string }> {
  const active = await loadActivePlan(admin, orgId);
  if (!active) return { summary: null, created: 0, reason: "No marketing plan yet. Create one on the AI Insights page first." };

  const { data: pending, error: pendingError } = await admin.from("ad_recommendations").select("id").eq("org_id", orgId).eq("action", "launch_campaign").eq("status", "pending").limit(1);
  if (pendingError) return { summary: null, created: 0, reason: isMissingSchema(pendingError) ? LEARNING_LOOP_MIGRATION_HINT : pendingError.message };
  if (pending?.length) return { summary: null, created: 0, reason: "A proposed campaign is already waiting for your decision." };

  const [campaigns, learnings] = await Promise.all([loadCampaignResults(admin, orgId, { liveMeta: true }), loadLearnings(admin, orgId, 40)]);
  const today = istDateOf(new Date().toISOString());
  const { summary, proposals, generatedBy } = await proposeNextSteps({ plan: active.plan, campaigns, learnings: asExisting(learnings), today });

  if (proposals.length) {
    const { error } = await admin.from("ad_recommendations").insert(
      proposals.map((p) => ({
        org_id: orgId,
        campaign_id: null,
        platform: p.channel === "google_search" ? ("google" as const) : ("meta" as const),
        action: "launch_campaign" as const,
        target_external_id: null,
        target_name: p.phaseKey ? active.plan.phases.find((ph) => ph.key === p.phaseKey)?.name ?? null : null,
        severity: "info" as const,
        title: p.title,
        detail: p.why,
        params: { prompt: p.campaignPrompt, phase_key: p.phaseKey, channel: p.channel, daily_budget: p.dailyBudgetInr, duration_days: p.durationDays, target_cpl: p.targetCplInr } as unknown as Json,
        source: "ai" as const,
        analysis_date: today,
      })),
    );
    if (error) throw new Error(isMissingSchema(error) ? LEARNING_LOOP_MIGRATION_HINT : error.message);
  }
  await admin.from("ai_reports").insert({
    org_id: orgId,
    report_type: "weekly",
    period_start: addDays(today, -7),
    period_end: today,
    insights: [{ title: "Where the plan stands", detail: summary }] as unknown as Json[],
    recommendations: proposals.map((p) => ({ title: p.title, detail: p.why })) as unknown as Json[],
    red_flags: [] as Json[],
    opportunities: [] as Json[],
    generated_by: generatedBy,
  });
  return { summary, created: proposals.length };
}
