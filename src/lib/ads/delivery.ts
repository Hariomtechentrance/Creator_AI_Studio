import type { MetaDeliveryStatus } from "@/lib/ads/metaAds";
import type { RecommendationDraft, CampaignSummary } from "@/lib/ads/performance";
import type { Campaign } from "@/types/database";

// Is each campaign actually running? A campaign that's built, approved and
// then never switched on costs nothing and teaches nothing. The Dec 2026
// "Dealer Leads" campaign sat like that until its end date, and no other
// check noticed, because every other check looks at spend.

export interface DeliveryCheckInput {
  summary: CampaignSummary;
  status: MetaDeliveryStatus;
  /** Lifetime spend on Meta, to tell "never ran" from "ran, then paused". */
  lifetimeSpend: number;
  /** When the campaign was built in this app, ISO. */
  createdAt: string;
  now: Date;
}

const OFF = new Set(["PAUSED", "CAMPAIGN_PAUSED", "ADSET_PAUSED"]);
const HOUR = 3_600_000;

export function deliveryRecommendations(items: DeliveryCheckInput[]): RecommendationDraft[] {
  const recs: RecommendationDraft[] = [];
  for (const { summary: s, status, lifetimeSpend, createdAt, now } of items) {
    const ended = status.endsAt ? new Date(status.endsAt).getTime() <= now.getTime() : false;
    if (ended) continue;
    const base = { campaignId: s.campaignId, platform: s.platform, targetName: s.name, source: "rule" as const };

    if (status.ad === "DISAPPROVED") {
      recs.push({
        ...base,
        action: "refresh_creative",
        targetExternalId: null,
        severity: "critical",
        title: `Meta rejected the ad in "${s.name}"`,
        detail: `${status.adReviewFeedback ?? "Meta gave no reason."} Nothing will run until the ad is fixed or replaced.`,
        params: {},
      });
      continue;
    }

    const switchedOff = OFF.has(status.campaign ?? "") || OFF.has(status.adSet ?? "");
    const ageHours = (now.getTime() - new Date(createdAt).getTime()) / HOUR;
    if (switchedOff && lifetimeSpend === 0 && ageHours >= 24) {
      const waiting = status.ad === "PENDING_REVIEW" || status.ad === "IN_PROCESS";
      if (waiting) continue; // Meta is still reviewing; switching on now changes nothing.
      recs.push({
        ...base,
        action: "resume_campaign",
        targetExternalId: null,
        severity: "warning",
        title: `"${s.name}" is ready but was never switched on`,
        detail: `Built ${Math.floor(ageHours / 24)} day${ageHours >= 48 ? "s" : ""} ago and still off on Meta (campaign ${label(status.campaign)}, ad set ${label(status.adSet)}). It has spent ₹0, so it can't bring leads or teach anything. Approving switches on the campaign, its ad set and its ad at ₹${s.dailyBudget.toLocaleString("en-IN")}/day.`,
        params: { daily_budget: s.dailyBudget },
      });
      continue;
    }

    const allOn = status.campaign === "ACTIVE" && (status.adSet === null || status.adSet === "ACTIVE") && (status.ad === null || status.ad === "ACTIVE");
    const startedHoursAgo = status.startedAt ? (now.getTime() - new Date(status.startedAt).getTime()) / HOUR : ageHours;
    if (allOn && startedHoursAgo >= 72 && s.last7.spend === 0) {
      recs.push({
        ...base,
        action: "other",
        targetExternalId: null,
        severity: "warning",
        title: `"${s.name}" is on but hasn't spent anything in 7 days`,
        detail: "Usually the audience is too small, the budget too low for the bid, or there's a payment problem on the ad account. Check Delivery in Ads Manager.",
        params: {},
      });
    }
  }
  return recs;
}

function label(status: string | null): string {
  return (status ?? "unknown").toLowerCase().replace(/_/g, " ");
}

/**
 * True when asking Meta about this campaign can't produce anything to act on: its run is over,
 * or it was built over 30 days ago, never switched on here and spent nothing in 14 days.
 */
export function deliveryCheckIsMoot(campaign: Pick<Campaign, "created_at" | "end_date" | "status" | "performance">, s: Pick<CampaignSummary, "last7" | "prev7">, now: Date): boolean {
  const runEndsAt = (campaign.performance as { run_ends_at?: unknown } | null)?.run_ends_at;
  const endedAt = typeof runEndsAt === "string" ? new Date(runEndsAt).getTime() : campaign.end_date ? new Date(`${campaign.end_date}T23:59:59+05:30`).getTime() : null;
  if (endedAt !== null && endedAt < now.getTime()) return true;
  const ageDays = (now.getTime() - new Date(campaign.created_at).getTime()) / 86_400_000;
  return ageDays > 30 && s.last7.spend + s.prev7.spend === 0 && campaign.status !== "active";
}
