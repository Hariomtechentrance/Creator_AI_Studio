import { test, expect } from "@playwright/test";
import { judgeOutcome, learningFromOutcome, outcomeWindows, emptyOutcomeWindow, type OutcomeWindow } from "../../src/lib/ads/outcomes";
import { deliveryCheckIsMoot, deliveryRecommendations } from "../../src/lib/ads/delivery";
import { autopilotDecision, parseAutopilot } from "../../src/lib/ads/autopilot";
import { carryOverPhases, normalizePlan, withDailyBudget, type MarketingPlan, type PlanPhase } from "../../src/lib/ai/marketingPlan";
import { normalizeProposals } from "../../src/lib/ai/nextSteps";
import { capConfidence } from "../../src/lib/ai/learnings";
import { clampRunDays, runWindowFor, switchOnWithRunWindow } from "../../src/lib/ads/runWindow";
import { drawableText, plainTypography } from "../../src/lib/ads/typography";
import type { CampaignSummary, RecommendationDraft } from "../../src/lib/ads/performance";
import type { MetaDeliveryStatus } from "../../src/lib/ads/metaAds";
import type { Campaign } from "../../src/types/database";
import { pickBestInterest } from "../../src/lib/ads/metaAds";

// Pure logic of the learning loop. No server or database needed:
//   npx playwright test --config=e2e/playwright.config.ts -g "unit:"

const win = (w: Partial<OutcomeWindow>): OutcomeWindow => ({ ...emptyOutcomeWindow(), ...w });

test.describe("unit: outcome of an applied change", () => {
  test("windows are the 7 days either side, without the decision day", () => {
    expect(outcomeWindows("2026-12-10")).toEqual({ before: { from: "2026-12-03", to: "2026-12-09" }, after: { from: "2026-12-11", to: "2026-12-17" } });
  });

  test("a budget raise that made leads dearer is 'worse'", () => {
    const r = judgeOutcome({
      action: "change_budget",
      title: "Raise the budget",
      targetName: "Dealer Leads",
      params: { current_daily_budget: 500, new_daily_budget: 600 },
      before: win({ spend: 3500, platformLeads: 20, appLeads: 18, qualifiedLeads: 14 }),
      after: win({ spend: 4200, platformLeads: 19, appLeads: 16, qualifiedLeads: 12 }),
    });
    expect(r.measuredOn).toBe("qualified");
    expect(r.verdict).toBe("worse"); // ₹250 → ₹350 per qualified lead
    const lesson = learningFromOutcome({ action: "change_budget", title: "x", targetName: "Dealer Leads", params: { current_daily_budget: 500, new_daily_budget: 600 }, before: win({}), after: win({}) }, r);
    expect(lesson?.topic).toBe("budget");
    expect(lesson?.statement).toContain("₹500 to ₹600");
    expect(lesson?.confidence).toBe("high");
  });

  test("a budget raise that bought more leads at the same price is 'improved'", () => {
    const r = judgeOutcome({ action: "change_budget", title: "", targetName: null, params: {}, before: win({ spend: 3500, platformLeads: 10 }), after: win({ spend: 4200, platformLeads: 13 }) });
    expect(r.measuredOn).toBe("platform");
    expect(r.verdict).toBe("improved");
  });

  test("pausing an ad that brought the campaign's first leads is 'improved'", () => {
    const r = judgeOutcome({ action: "pause_ad", title: "", targetName: null, params: {}, before: win({ spend: 2000 }), after: win({ spend: 1800, platformLeads: 4 }) });
    expect(r.verdict).toBe("improved");
  });

  test("too little spend after the change teaches nothing", () => {
    const input = { action: "refresh_creative" as const, title: "", targetName: null, params: {}, before: win({ spend: 2000, platformLeads: 3 }), after: win({ spend: 120, platformLeads: 1 }) };
    const r = judgeOutcome(input);
    expect(r.verdict).toBe("too_little_data");
    expect(learningFromOutcome(input, r)).toBeNull();
  });

  test("a campaign switched on that still spent nothing is 'worse'", () => {
    expect(judgeOutcome({ action: "resume_campaign", title: "", targetName: null, params: {}, before: win({}), after: win({}) }).verdict).toBe("worse");
  });

  test("pausing a campaign that spent with no leads is 'improved'", () => {
    expect(judgeOutcome({ action: "pause_campaign", title: "", targetName: null, params: {}, before: win({ spend: 3000 }), after: win({}) }).verdict).toBe("improved");
  });
});

const summary = (over: Partial<CampaignSummary> = {}): CampaignSummary => ({
  campaignId: "c1",
  name: "Dealer Leads",
  platform: "meta",
  goal: "leads",
  status: "paused",
  dailyBudget: 500,
  targetCpl: null,
  last7: { spend: 0, impressions: 0, clicks: 0, leads: 0, landingPageViews: 0, activeDays: 0 },
  prev7: { spend: 0, impressions: 0, clicks: 0, leads: 0, landingPageViews: 0, activeDays: 0 },
  appLeads: { last7: 0, qualifiedLast7: 0, prev7: 0, qualifiedPrev7: 0 },
  entities: [],
  ...over,
});
const status = (over: Partial<MetaDeliveryStatus> = {}): MetaDeliveryStatus => ({ campaign: "PAUSED", adSet: "PAUSED", ad: "ADSET_PAUSED", adReviewFeedback: null, endsAt: null, startedAt: "2026-12-05T17:49:19Z", ...over });
const NOW = new Date("2026-12-08T04:00:00Z");

test.describe("unit: is each campaign actually running", () => {
  test("the Dec 2026 case: approved, never switched on, ₹0 spent → ask to switch it on", () => {
    const recs = deliveryRecommendations([{ summary: summary(), status: status({ endsAt: "2026-12-12T17:49:20Z" }), lifetimeSpend: 0, createdAt: "2026-12-05T17:49:17Z", now: NOW }]);
    expect(recs).toHaveLength(1);
    expect(recs[0].action).toBe("resume_campaign");
    expect(recs[0].title).toContain("never switched on");
  });

  test("not flagged once its end date has passed, or while Meta is still reviewing it", () => {
    expect(deliveryRecommendations([{ summary: summary(), status: status({ endsAt: "2026-12-07T00:00:00Z" }), lifetimeSpend: 0, createdAt: "2026-12-05T17:49:17Z", now: NOW }])).toHaveLength(0);
    expect(deliveryRecommendations([{ summary: summary(), status: status({ ad: "PENDING_REVIEW" }), lifetimeSpend: 0, createdAt: "2026-12-05T17:49:17Z", now: NOW }])).toHaveLength(0);
  });

  test("a campaign that ran and was paused later is left alone", () => {
    expect(deliveryRecommendations([{ summary: summary(), status: status(), lifetimeSpend: 2500, createdAt: "2026-11-01T00:00:00Z", now: NOW }])).toHaveLength(0);
  });

  test("a just-built campaign gets a day before it's flagged", () => {
    expect(deliveryRecommendations([{ summary: summary(), status: status(), lifetimeSpend: 0, createdAt: "2026-12-07T20:00:00Z", now: NOW }])).toHaveLength(0);
  });

  test("a rejected ad is urgent", () => {
    const recs = deliveryRecommendations([{ summary: summary(), status: status({ ad: "DISAPPROVED", adReviewFeedback: "Misleading claims." }), lifetimeSpend: 0, createdAt: "2026-12-05T00:00:00Z", now: NOW }]);
    expect(recs[0].severity).toBe("critical");
    expect(recs[0].detail).toContain("Misleading claims.");
  });

  test("switched on for 3+ days but spending nothing is flagged", () => {
    const recs = deliveryRecommendations([{ summary: summary({ status: "active" }), status: status({ campaign: "ACTIVE", adSet: "ACTIVE", ad: "ACTIVE", startedAt: "2026-12-01T00:00:00Z" }), lifetimeSpend: 0, createdAt: "2026-12-01T00:00:00Z", now: NOW }]);
    expect(recs[0].title).toContain("hasn't spent anything");
  });
});

const entity = (id: string, spend: number, leads = 0) => ({ externalId: id, name: id, parentId: null, last7: { spend, impressions: 1000, clicks: 10, leads, landingPageViews: 5, activeDays: 7 }, prev7: { spend: 0, impressions: 0, clicks: 0, leads: 0, landingPageViews: 0, activeDays: 0 } });
const draft = (over: Partial<RecommendationDraft>): RecommendationDraft => ({ campaignId: "c1", platform: "meta", action: "pause_ad", targetExternalId: "ad1", targetName: "ad1", severity: "warning", title: "", detail: "", params: {}, source: "rule", ...over });
const ON = parseAutopilot({ enabled: true, pauseLosingAds: true, budgetSteps: true, maxDailyBudgetInr: 1000 });

test.describe("unit: the daily check skips campaigns that are over", () => {
  const camp = (over: Partial<Campaign>): Pick<Campaign, "created_at" | "end_date" | "status" | "performance"> => ({ created_at: "2026-12-01T00:00:00Z", end_date: null, status: "paused", performance: {}, ...over });
  test("a run that ended, or a 30+ day old campaign never switched on, is skipped", () => {
    expect(deliveryCheckIsMoot(camp({ performance: { run_ends_at: "2026-12-07T00:00:00Z" } }), summary(), NOW)).toBe(true);
    expect(deliveryCheckIsMoot(camp({ end_date: "2026-12-06" }), summary(), NOW)).toBe(true);
    expect(deliveryCheckIsMoot(camp({ created_at: "2026-10-01T00:00:00Z" }), summary(), NOW)).toBe(true);
  });
  test("a recent, running or still-spending campaign is checked", () => {
    expect(deliveryCheckIsMoot(camp({}), summary(), NOW)).toBe(false);
    expect(deliveryCheckIsMoot(camp({ end_date: "2026-12-08" }), summary(), NOW)).toBe(false);
    expect(deliveryCheckIsMoot(camp({ created_at: "2026-10-01T00:00:00Z", status: "active" }), summary(), NOW)).toBe(false);
    expect(deliveryCheckIsMoot(camp({ created_at: "2026-10-01T00:00:00Z" }), summary({ prev7: { ...summary().prev7, spend: 300 } }), NOW)).toBe(false);
  });
});

test.describe("unit: autopilot only does safe things", () => {
  test("off unless switched on; never acts on AI suggestions", () => {
    const s = summary({ entities: [entity("ad1", 1200), entity("ad2", 900, 3)] });
    expect(autopilotDecision(draft({}), { settings: parseAutopilot(null), summary: s, lastBudgetChangeAt: null, now: NOW }).apply).toBe(false);
    expect(autopilotDecision(draft({ source: "ai" }), { settings: ON, summary: s, lastBudgetChangeAt: null, now: NOW }).apply).toBe(false);
  });

  test("pauses a losing ad only while another ad keeps running", () => {
    expect(autopilotDecision(draft({}), { settings: ON, summary: summary({ entities: [entity("ad1", 1200), entity("ad2", 900, 3)] }), lastBudgetChangeAt: null, now: NOW }).apply).toBe(true);
    expect(autopilotDecision(draft({}), { settings: ON, summary: summary({ entities: [entity("ad1", 1200)] }), lastBudgetChangeAt: null, now: NOW }).apply).toBe(false);
  });

  test("two losing ads: once one is paused, the other is the only one left and stays on", () => {
    const s = summary({ entities: [entity("ad1", 1200), entity("ad2", 1100)] });
    expect(autopilotDecision(draft({ targetExternalId: "ad1" }), { settings: ON, summary: s, lastBudgetChangeAt: null, now: NOW, stoppedAdIds: new Set() }).apply).toBe(true);
    expect(autopilotDecision(draft({ targetExternalId: "ad2" }), { settings: ON, summary: s, lastBudgetChangeAt: null, now: NOW, stoppedAdIds: new Set(["ad1"]) }).apply).toBe(false);
  });

  test("raises budgets one 20% step, under the cap, at most every 3 days", () => {
    const s = summary({ dailyBudget: 500 });
    const raise = (n: number) => draft({ action: "change_budget", targetExternalId: null, params: { new_daily_budget: n } });
    expect(autopilotDecision(raise(600), { settings: ON, summary: s, lastBudgetChangeAt: null, now: NOW }).apply).toBe(true);
    expect(autopilotDecision(raise(700), { settings: ON, summary: s, lastBudgetChangeAt: null, now: NOW }).apply).toBe(false);
    expect(autopilotDecision(raise(600), { settings: { ...ON, maxDailyBudgetInr: 550 }, summary: s, lastBudgetChangeAt: null, now: NOW }).apply).toBe(false);
    expect(autopilotDecision(raise(600), { settings: ON, summary: s, lastBudgetChangeAt: "2026-12-07T00:00:00Z", now: NOW }).apply).toBe(false);
    expect(autopilotDecision(raise(600), { settings: { ...ON, maxDailyBudgetInr: null }, summary: s, lastBudgetChangeAt: null, now: NOW }).apply).toBe(false);
  });

  test("never pauses or starts a whole campaign", () => {
    for (const action of ["pause_campaign", "resume_campaign", "launch_campaign", "review_targeting"] as const) {
      expect(autopilotDecision(draft({ action }), { settings: ON, summary: summary(), lastBudgetChangeAt: null, now: NOW }).apply).toBe(false);
    }
  });
});

const connected = { metaAds: true, facebookPage: true, instagram: true, googleAds: false, googleBusiness: false };

test.describe("unit: the marketing plan stays inside the owner's budget", () => {
  test("caps a phase's daily budget to a tenth of the monthly range and flags unconnected channels", () => {
    const plan = normalizePlan(
      {
        summary: "s",
        ideal_customer: "c",
        monthly_budget_inr: 50000,
        target_cpl_inr: 300,
        kpis: [{ name: "Qualified leads", target: "15/month" }],
        phases: [
          { name: "Dealer test", channel: "meta_leads", daily_budget_inr: 2500, duration_days: 5, campaign_prompt: "brief", goal: "g", why: "w", audience: "a", success_metric: "m", if_it_works: "x", if_it_fails: "y" },
          { name: "Search", channel: "google_search", daily_budget_inr: 400, duration_days: 7, campaign_prompt: "", goal: "g", why: "w", audience: "a", success_metric: "m", if_it_works: "x", if_it_fails: "y" },
          { name: "Posts", channel: "organic_social", daily_budget_inr: 900, duration_days: 14, campaign_prompt: "ignored", goal: "g", why: "w", audience: "a", success_metric: "m", if_it_works: "x", if_it_fails: "y" },
          { name: "Bad", channel: "tv_ads", daily_budget_inr: 9000, duration_days: 3 },
        ],
      },
      { budgetRange: "<10k", connected },
    );
    expect(plan.monthly_budget_inr).toBe(10000);
    expect(plan.phases.map((p) => p.key)).toEqual(["p1", "p2", "p3"]);
    expect(plan.phases[0].daily_budget_inr).toBe(1000);
    expect(plan.phases[1].blocked_reason).toContain("Google Ads");
    expect(plan.phases[1].campaign_prompt).not.toBe(""); // rebuilt from goal and audience
    expect(plan.phases[2].daily_budget_inr).toBe(0);
    expect(plan.phases[2].campaign_prompt).toBe("");
    expect(plan.adjustments.length).toBeGreaterThan(0);
  });
});

test.describe("unit: a brief always states the budget it will really get", () => {
  test("replaces the model's figure with the capped one", () => {
    expect(withDailyBudget("Target dealers in Pune. CTA: Book demo. Daily budget ₹1,500.", 1000)).toBe("Target dealers in Pune. CTA: Book demo. Daily budget ₹1,000.");
    expect(withDailyBudget("Target dealers, budget ₹700/day, carousel ad", 500)).toBe("Target dealers, carousel ad. Daily budget ₹500.");
    expect(withDailyBudget("Retarget page visitors. Rs 900 per day.", 300)).toBe("Retarget page visitors. Daily budget ₹300.");
  });
  test("adds the budget when the brief has none and keeps other rupee amounts", () => {
    expect(withDailyBudget("Offer: CRM at ₹999/month for dealers", 400)).toBe("Offer: CRM at ₹999/month for dealers. Daily budget ₹400.");
  });
  test("the plan's capped phase carries the capped figure in its brief", () => {
    const plan = normalizePlan(
      { summary: "", monthly_budget_inr: 9000, target_cpl_inr: 250, kpis: [], phases: [{ name: "Scale", channel: "meta_leads", daily_budget_inr: 1500, duration_days: 30, campaign_prompt: "Same creative as before. Daily budget ₹1,500.", goal: "", why: "", audience: "", success_metric: "", if_it_works: "", if_it_fails: "" }] },
      { budgetRange: "<10k", connected: { metaAds: true, facebookPage: true, instagram: true, googleAds: false, googleBusiness: false } },
    );
    expect(plan.phases[0].daily_budget_inr).toBe(1000);
    expect(plan.phases[0].campaign_prompt).toBe("Same creative as before. Daily budget ₹1,000.");
  });
});

test.describe("unit: next-step proposals stay inside the plan", () => {
  test("paid channels only; budget at most 1.3x the phase's", () => {
    const plan = normalizePlan(
      { summary: "", monthly_budget_inr: 9000, target_cpl_inr: 250, kpis: [], phases: [{ name: "Test", channel: "meta_leads", daily_budget_inr: 500, duration_days: 3, campaign_prompt: "b", goal: "", why: "", audience: "", success_metric: "", if_it_works: "", if_it_fails: "" }] },
      { budgetRange: "<10k", connected },
    );
    const out = normalizeProposals(
      {
        proposals: [
          { phase_key: "p1", channel: "meta_leads", title: "Scale", why: "w", campaign_prompt: "brief", daily_budget_inr: 5000, duration_days: 5, target_cpl_inr: 0 },
          { phase_key: "", channel: "organic_social", title: "Posts", why: "", campaign_prompt: "x", daily_budget_inr: 0, duration_days: 5, target_cpl_inr: 0 },
        ],
      },
      plan,
    );
    expect(out).toHaveLength(1);
    expect(out[0].dailyBudgetInr).toBe(650);
    expect(out[0].targetCplInr).toBe(250);
  });
});

test.describe("unit: lesson confidence follows the money behind it", () => {
  test("a ₹250 test can't produce a high-confidence lesson", () => {
    expect(capConfidence("high", 253, 20)).toBe("low");
    expect(capConfidence("high", 3000, 8)).toBe("medium");
    expect(capConfidence("high", 6000, 25)).toBe("high");
    expect(capConfidence("nonsense", 6000, 25)).toBe("low");
  });
});

test.describe("unit: a test campaign stops by itself", () => {
  const now = new Date("2026-12-21T10:00:00+05:30");
  test("switching on starts an N-day run in Indian dates", () => {
    const w = runWindowFor(now, 3, null);
    expect(w?.startDate).toBe("2026-12-21");
    expect(w?.endDate).toBe("2026-12-24");
    expect(w?.endsAt.toISOString()).toBe("2026-12-24T04:30:00.000Z");
  });
  test("switching back on mid-run keeps the original end; after it ended, a fresh run starts", () => {
    expect(runWindowFor(now, 3, "2026-12-23T04:30:00.000Z")).toBeNull();
    expect(runWindowFor(now, 3, "2026-12-20T04:30:00.000Z")?.endDate).toBe("2026-12-24");
  });
  test("a failed switch-on saves no run, so the next try gets the full length", async () => {
    const realFetch = globalThis.fetch;
    const updates: unknown[] = [];
    const admin = { from: () => ({ update: (v: unknown) => ({ eq: async () => { updates.push(v); return { error: null }; } }) }) } as never;
    const campaign = { id: "c1", performance: { ad_set_id: "as1", run_days: 3 } } as unknown as Campaign;
    globalThis.fetch = (async () => new Response(JSON.stringify({ success: true }))) as typeof fetch;
    try {
      await expect(switchOnWithRunWindow(admin, "t", campaign, async () => { throw new Error("payment failed"); }, now)).rejects.toThrow("payment failed");
      expect(updates).toHaveLength(0);
      expect((await switchOnWithRunWindow(admin, "t", campaign, async () => {}, now))?.toISOString()).toBe("2026-12-24T04:30:00.000Z");
      expect(updates).toHaveLength(1);
    } finally {
      globalThis.fetch = realFetch;
    }
  });
  test("no planned length means no end date", () => {
    expect(runWindowFor(now, null, null)).toBeNull();
    expect(clampRunDays(null)).toBeNull();
    expect(clampRunDays("")).toBeNull();
    expect(clampRunDays(0)).toBeNull();
    expect(clampRunDays(2.6)).toBe(3);
    expect(clampRunDays(400)).toBe(60);
  });
});

test.describe("unit: ad text never prints empty boxes", () => {
  test("look-alike hyphens and spaces become plain ones", () => {
    expect(plainTypography("WhatsApp one\u2011tap, daily follow\u2011ups\u00a0for used\u2011car dealers")).toBe("WhatsApp one-tap, daily follow-ups for used-car dealers");
  });
  test("the image text also drops emoji the font can't draw", () => {
    expect(drawableText("\u{1F697} Free demo \u2705")).toBe("Free demo");
    expect(drawableText("Insurance renewal alerts")).toBe("Insurance renewal alerts");
  });
});

test.describe("unit: an interest must really match its keyword", () => {
  const c = (name: string, size = 1_000_000) => ({ id: name, name, audienceSizeLowerBound: size, audienceSizeUpperBound: size * 1.2 });
  test("one shared word out of two is not a match", () => {
    expect(pickBestInterest("Business owner", [c("business model (business and financial industries)")])).toBeNull();
  });
  test("most of the words, or the whole phrase, is", () => {
    expect(pickBestInterest("Used car dealer", [c("Car dealership (retailer)")])?.name).toBe("Car dealership (retailer)");
    expect(pickBestInterest("Car dealership", [c("Car dealership (retailer)"), c("Car wash")])?.name).toBe("Car dealership (retailer)");
    expect(pickBestInterest("Wholesale", [c("Wholesale (business)")])?.name).toBe("Wholesale (business)");
  });
});

test.describe("unit: rewriting the plan keeps each step's identity", () => {
  const phase = (key: string, name: string, channel: PlanPhase["channel"], over: Partial<PlanPhase> = {}): PlanPhase => ({
    key, name, channel, goal: "", why: "", audience: "", daily_budget_inr: 500, duration_days: 5, success_metric: "", if_it_works: "", if_it_fails: "", campaign_prompt: "", status: "planned", campaign_ids: [], blocked_reason: null, ...over,
  });
  const plan = (phases: PlanPhase[]): MarketingPlan => ({ summary: "", ideal_customer: "", monthly_budget_inr: 10000, target_cpl_inr: null, kpis: [], phases, adjustments: [] });

  test("a step that survives keeps its key and progress; new steps never reuse an old key", () => {
    const before = plan([phase("p1", "Meta dealer test", "meta_leads", { status: "running", campaign_ids: ["c1"] }), phase("p2", "Google Search", "google_search"), phase("p3", "Retargeting", "meta_retargeting")]);
    // The model re-numbers by position: a new first step shifts everything.
    const after = plan([phase("p1", "Fix tracking", "tracking_setup"), phase("p2", "Meta Dealer Test", "meta_leads"), phase("p3", "Google Search", "google_search"), phase("p4", "Business Profile", "google_business_profile")]);
    carryOverPhases(before, after);
    expect(after.phases.map((p) => [p.name, p.key])).toEqual([["Fix tracking", "p4"], ["Meta Dealer Test", "p1"], ["Google Search", "p2"], ["Business Profile", "p5"]]);
    expect(after.phases[1].status).toBe("running");
    expect(after.phases[1].campaign_ids).toEqual(["c1"]);
    expect(new Set(after.phases.map((p) => p.key)).size).toBe(4);
  });
});
