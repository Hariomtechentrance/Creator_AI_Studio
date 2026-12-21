import type { SupabaseClient } from "@supabase/supabase-js";
import { setMetaAdSetEndTime } from "@/lib/ads/metaAds";
import { istDateOf } from "@/lib/ads/outcomes";
import type { Campaign, Database, Json } from "@/types/database";

// A campaign built "for 3 days" runs 3 days from the moment it is switched on,
// not from when it was built: the end date is stamped on Meta's ad set at
// switch-on, so it stops by itself even if nobody comes back to it.

export const MAX_RUN_DAYS = 60;

/** Whole days between 1 and 60, or null for "until someone stops it". Pure. */
export function clampRunDays(value: unknown): number | null {
  if (value === null || value === undefined || value === "") return null;
  const n = Math.round(Number(value));
  if (!Number.isFinite(n) || n <= 0) return null;
  return Math.min(MAX_RUN_DAYS, n);
}

/**
 * The run that starts when a campaign is switched on now, or null to leave its
 * end alone: it has no planned length, or it is still inside an earlier run
 * (switched off for a while and back on keeps the original end). Pure.
 */
export function runWindowFor(now: Date, runDays: number | null, currentEndsAt: string | null): { startDate: string; endDate: string; endsAt: Date } | null {
  if (!runDays) return null;
  if (currentEndsAt && new Date(currentEndsAt).getTime() > now.getTime()) return null;
  const endsAt = new Date(now.getTime() + runDays * 86_400_000);
  return { startDate: istDateOf(now.toISOString()), endDate: istDateOf(endsAt.toISOString()), endsAt };
}

/**
 * Switches a Meta campaign on through `activate`, with its planned stop time.
 * The stop time goes on Meta's ad set first, so it can never run without one.
 * It is saved here only once `activate` succeeds: a failed attempt leaves no
 * run behind, and the next try starts a full new run. Returns the stop time, if any.
 */
export async function switchOnWithRunWindow(
  admin: SupabaseClient<Database>,
  accessToken: string,
  campaign: Campaign,
  activate: () => Promise<void>,
  now = new Date(),
): Promise<Date | null> {
  const performance = (campaign.performance ?? {}) as Record<string, unknown>;
  const adSetId = typeof performance.ad_set_id === "string" ? performance.ad_set_id : null;
  const current = typeof performance.run_ends_at === "string" ? performance.run_ends_at : null;
  const window = adSetId ? runWindowFor(now, clampRunDays(performance.run_days), current) : null;

  if (window && adSetId) await setMetaAdSetEndTime(accessToken, adSetId, window.endsAt);
  await activate();
  if (!window) return null;
  await admin
    .from("campaigns")
    .update({ start_date: window.startDate, end_date: window.endDate, performance: { ...performance, run_ends_at: window.endsAt.toISOString() } as unknown as Json })
    .eq("id", campaign.id);
  return window.endsAt;
}
