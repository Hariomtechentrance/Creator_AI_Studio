import type { AdRecommendationAction, LearningTopic, OutcomeVerdict } from "@/types/database";

// Did an applied suggestion actually help? Seven days after a change, the
// daily review compares the campaign's 7 days before the decision with the 7
// days after (the decision day itself is left out). Pure functions only, so
// the verdicts are unit-tested (e2e/tests/learning-loop.spec.ts).

export interface OutcomeWindow {
  spend: number;
  impressions: number;
  clicks: number;
  /** Leads the ad platform reported. */
  platformLeads: number;
  /** Leads that reached the lead list. */
  appLeads: number;
  /** Of appLeads, those that passed the landing page's questions. */
  qualifiedLeads: number;
}

export interface OutcomeNumbers extends OutcomeWindow {
  /** Cost per counted lead (qualified when leads reach the app, else platform-reported). */
  cpl: number | null;
  leadsPerDay: number;
  ctr: number | null;
}

export interface OutcomeResult {
  verdict: OutcomeVerdict;
  /** One plain sentence for the owner, with the numbers. */
  summary: string;
  /** Which lead count the verdict used. */
  measuredOn: "qualified" | "platform";
  before: OutcomeNumbers;
  after: OutcomeNumbers;
}

export interface OutcomeInput {
  action: AdRecommendationAction;
  title: string;
  targetName: string | null;
  params: Record<string, unknown>;
  before: OutcomeWindow;
  after: OutcomeWindow;
}

/** Below this much spend after the change, a week says nothing. */
export const MIN_SPEND_AFTER = 300;
export const OUTCOME_WINDOW_DAYS = 7;

const inr = (n: number) => `₹${Math.round(n).toLocaleString("en-IN")}`;

export function emptyOutcomeWindow(): OutcomeWindow {
  return { spend: 0, impressions: 0, clicks: 0, platformLeads: 0, appLeads: 0, qualifiedLeads: 0 };
}

function numbers(w: OutcomeWindow, measuredOn: "qualified" | "platform"): OutcomeNumbers {
  const leads = measuredOn === "qualified" ? w.qualifiedLeads : w.platformLeads;
  return {
    ...w,
    cpl: leads > 0 ? Math.round(w.spend / leads) : null,
    leadsPerDay: Number((leads / OUTCOME_WINDOW_DAYS).toFixed(2)),
    ctr: w.impressions > 0 ? Number(((w.clicks / w.impressions) * 100).toFixed(2)) : null,
  };
}

function leadsOf(n: OutcomeNumbers, measuredOn: "qualified" | "platform"): number {
  return measuredOn === "qualified" ? n.qualifiedLeads : n.platformLeads;
}

export function judgeOutcome(input: OutcomeInput): OutcomeResult {
  // Judge on leads the business actually received whenever any reach the app:
  // platform-reported leads can be junk the landing page filtered out.
  const measuredOn = input.before.appLeads + input.after.appLeads > 0 ? "qualified" : "platform";
  const before = numbers(input.before, measuredOn);
  const after = numbers(input.after, measuredOn);
  const bLeads = leadsOf(before, measuredOn);
  const aLeads = leadsOf(after, measuredOn);
  const leadWord = measuredOn === "qualified" ? "qualified leads" : "leads";
  const cplWord = measuredOn === "qualified" ? "cost per qualified lead" : "cost per lead";
  const result = (verdict: OutcomeVerdict, summary: string): OutcomeResult => ({ verdict, summary, measuredOn, before, after });

  if (input.action === "pause_campaign") {
    if (bLeads === 0 && before.spend > 0) return result("improved", `Stopped ${inr(before.spend)} a week that had brought 0 ${leadWord}.`);
    if (before.cpl !== null) return result("no_change", `Paused a campaign that had brought ${bLeads} ${leadWord} at ${inr(before.cpl)} each in its last week.`);
    return result("too_little_data", "The campaign had spent almost nothing before it was paused.");
  }

  if (input.action === "resume_campaign") {
    if (after.spend === 0) return result("worse", "It was switched on, but spent nothing in the following week. Check it's approved and that the ad set and ad are on too.");
    if (aLeads > 0) return result("improved", `Switched on: ${inr(after.spend)} brought ${aLeads} ${leadWord}${after.cpl ? ` at ${inr(after.cpl)} each` : ""}.`);
    if (after.spend < MIN_SPEND_AFTER) return result("too_little_data", `Switched on, but only ${inr(after.spend)} was spent in the week after.`);
    return result("no_change", `Switched on: ${inr(after.spend)} spent with 0 ${leadWord} so far.`);
  }

  if (after.spend < MIN_SPEND_AFTER) {
    return result("too_little_data", `Only ${inr(after.spend)} was spent in the week after, too little to judge.`);
  }

  const cplLine =
    before.cpl !== null && after.cpl !== null
      ? `${cplWord} went ${inr(before.cpl)} → ${inr(after.cpl)}`
      : `${leadWord} went ${bLeads} → ${aLeads}`;
  const perDay = `${leadWord} per day ${before.leadsPerDay} → ${after.leadsPerDay}`;

  // Nothing before, something after: the clearest win. Something before, nothing after: the clearest loss.
  if (bLeads === 0 && aLeads > 0) return result("improved", `${leadWord} went 0 → ${aLeads} (${inr(after.spend)} spent after the change).`);
  if (bLeads > 0 && aLeads === 0) return result("worse", `${leadWord} went ${bLeads} → 0 although ${inr(after.spend)} was spent after the change.`);
  if (bLeads === 0 && aLeads === 0) return result("no_change", `Still 0 ${leadWord}: ${inr(before.spend)} before, ${inr(after.spend)} after.`);

  const cplRatio = (after.cpl as number) / (before.cpl as number);
  if (input.action === "change_budget") {
    // More budget is meant to buy more leads at a similar price.
    const volumeRatio = after.leadsPerDay / before.leadsPerDay;
    if (cplRatio > 1.2) return result("worse", `${cplLine}, more than 20% dearer; ${perDay}.`);
    if (volumeRatio >= 1.15 && cplRatio <= 1.1) return result("improved", `${cplLine} and ${perDay}.`);
    return result("no_change", `${cplLine}; ${perDay}.`);
  }

  if (cplRatio <= 0.85) return result("improved", `${cplLine}; ${perDay}.`);
  if (cplRatio >= 1.2) return result("worse", `${cplLine}; ${perDay}.`);
  return result("no_change", `${cplLine}; ${perDay}.`);
}

const TOPIC_BY_ACTION: Partial<Record<AdRecommendationAction, LearningTopic>> = {
  change_budget: "budget",
  pause_ad: "creative",
  refresh_creative: "creative",
  review_targeting: "audience",
  fix_tracking: "tracking",
  pause_campaign: "channel",
  resume_campaign: "other",
};

export interface LearningDraft {
  topic: LearningTopic;
  statement: string;
  confidence: "low" | "medium" | "high";
  evidence: Record<string, unknown>;
}

/** What a judged change teaches, worded for the next review to read. Null when there's nothing to learn yet. */
export function learningFromOutcome(input: OutcomeInput, outcome: OutcomeResult): LearningDraft | null {
  if (outcome.verdict === "too_little_data") return null;
  const totalLeads = leadsOf(outcome.before, outcome.measuredOn) + leadsOf(outcome.after, outcome.measuredOn);
  const totalSpend = outcome.before.spend + outcome.after.spend;
  const confidence = totalLeads >= 20 && totalSpend >= 5000 ? "high" : totalLeads >= 6 ? "medium" : "low";
  const what = input.action === "change_budget" && typeof input.params.new_daily_budget === "number" && typeof input.params.current_daily_budget === "number"
    ? `Changing the daily budget from ${inr(input.params.current_daily_budget)} to ${inr(input.params.new_daily_budget)}${input.targetName ? ` on "${input.targetName}"` : ""}`
    : `"${input.title}"`;
  const verdictWord = { improved: "It helped", worse: "It made things worse", no_change: "It made no clear difference" }[outcome.verdict];
  return {
    topic: TOPIC_BY_ACTION[input.action] ?? "other",
    statement: `${what}: ${outcome.summary} ${verdictWord}.`.slice(0, 400),
    confidence,
    evidence: { action: input.action, verdict: outcome.verdict, measured_on: outcome.measuredOn, before: outcome.before, after: outcome.after },
  };
}

/** The India-time calendar date (YYYY-MM-DD) of an ISO timestamp. */
export function istDateOf(iso: string): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(iso));
}

/** YYYY-MM-DD plus `days` (calendar arithmetic, no time zone involved). */
export function addDays(date: string, days: number): string {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/** The 7 days before and after a decision made on `decisionDate` (IST), excluding that day. */
export function outcomeWindows(decisionDate: string) {
  return {
    before: { from: addDays(decisionDate, -OUTCOME_WINDOW_DAYS), to: addDays(decisionDate, -1) },
    after: { from: addDays(decisionDate, 1), to: addDays(decisionDate, OUTCOME_WINDOW_DAYS) },
  };
}
