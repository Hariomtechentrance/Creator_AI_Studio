import type { Json } from "@/types/database";
import type { CampaignSummary, RecommendationDraft } from "@/lib/ads/performance";

// Autopilot: lets the daily review apply a few safe changes without waiting
// for a click. Off by default. Even when on, it may only:
//   - pause a Meta ad the automatic check caught spending with no leads, and
//     only while another ad in the same campaign keeps running;
//   - raise a budget by the rule's 20% step, never above the owner's daily
//     cap, and at most once per campaign every 3 days.
// It never acts on an AI suggestion, never pauses or starts a whole
// campaign, never creates one, and does at most 3 things per business a day.
// Everything it does is logged as a recommendation marked "autopilot",
// notified, and checked for its outcome like any other change.

export interface AutopilotSettings {
  enabled: boolean;
  pauseLosingAds: boolean;
  budgetSteps: boolean;
  /** Required for budgetSteps: no campaign is raised above this per day. */
  maxDailyBudgetInr: number | null;
}

export const AUTOPILOT_MAX_ACTIONS_PER_DAY = 3;
export const AUTOPILOT_BUDGET_STEP = 1.2;
const BUDGET_COOLDOWN_MS = 3 * 86_400_000;

export const AUTOPILOT_OFF: AutopilotSettings = { enabled: false, pauseLosingAds: false, budgetSteps: false, maxDailyBudgetInr: null };

export function parseAutopilot(value: Json | null | undefined): AutopilotSettings {
  if (!value || typeof value !== "object" || Array.isArray(value)) return AUTOPILOT_OFF;
  const v = value as Record<string, unknown>;
  const cap = Number(v.maxDailyBudgetInr);
  return {
    enabled: v.enabled === true,
    pauseLosingAds: v.pauseLosingAds === true,
    budgetSteps: v.budgetSteps === true,
    maxDailyBudgetInr: Number.isFinite(cap) && cap >= 100 ? Math.round(cap) : null,
  };
}

export interface AutopilotContext {
  settings: AutopilotSettings;
  summary: CampaignSummary | undefined;
  /** When this campaign's budget was last changed by an applied recommendation, ISO. */
  lastBudgetChangeAt: string | null;
  now: Date;
  /** Ads already stopped: paused earlier in this run or by an approved "pause this ad". They don't keep a campaign running. */
  stoppedAdIds?: ReadonlySet<string>;
}

/** Whether autopilot may apply this draft on its own, and why not when it may not. */
export function autopilotDecision(draft: RecommendationDraft, ctx: AutopilotContext): { apply: boolean; reason: string } {
  const { settings, summary } = ctx;
  if (!settings.enabled) return { apply: false, reason: "autopilot is off" };
  if (draft.source !== "rule") return { apply: false, reason: "only automatic checks, never AI suggestions" };
  if (!summary) return { apply: false, reason: "campaign not found" };

  if (draft.action === "pause_ad") {
    if (!settings.pauseLosingAds) return { apply: false, reason: "pausing ads is off" };
    if (draft.platform !== "meta" || !draft.targetExternalId) return { apply: false, reason: "only Meta ads" };
    const othersRunning = summary.entities.filter((e) => e.externalId !== draft.targetExternalId && e.last7.spend > 0 && !ctx.stoppedAdIds?.has(e.externalId));
    if (othersRunning.length === 0) return { apply: false, reason: "it's the campaign's only running ad" };
    return { apply: true, reason: `another ${othersRunning.length === 1 ? "ad keeps" : `${othersRunning.length} ads keep`} the campaign running` };
  }

  if (draft.action === "change_budget") {
    if (!settings.budgetSteps) return { apply: false, reason: "budget changes are off" };
    if (!settings.maxDailyBudgetInr) return { apply: false, reason: "no daily budget cap set" };
    const next = Number(draft.params.new_daily_budget);
    const current = summary.dailyBudget;
    if (!current || !next || next <= current) return { apply: false, reason: "only budget increases from the 20% rule" };
    if (next > Math.ceil(current * AUTOPILOT_BUDGET_STEP)) return { apply: false, reason: "more than a 20% step" };
    if (next > settings.maxDailyBudgetInr) return { apply: false, reason: `above the ₹${settings.maxDailyBudgetInr}/day cap` };
    if (ctx.lastBudgetChangeAt && ctx.now.getTime() - new Date(ctx.lastBudgetChangeAt).getTime() < BUDGET_COOLDOWN_MS) {
      return { apply: false, reason: "budget changed in the last 3 days" };
    }
    return { apply: true, reason: `within the ₹${settings.maxDailyBudgetInr}/day cap` };
  }

  return { apply: false, reason: "this kind of change always needs a person" };
}
