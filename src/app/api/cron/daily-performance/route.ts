import type { NextRequest } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { runOrgPerformanceReview } from "@/lib/ads/performance";
import { refreshCampaignLearnings, planNextStepsForOrg, weeklyReviewDue, markWeeklyReview } from "@/lib/ads/learningLoop";
import { isAnthropicConfigured } from "@/lib/ai/anthropic";

export const maxDuration = 300;

// Daily ad review for every business with a launched campaign: pull
// yesterday's results from Meta/Google, compare week over week, write
// recommendations and notify. Once a week per business (any day it's been 7
// days since its last one, or every business with ?weekly=1), it also records
// what the campaigns taught and proposes the next campaign.
// Runs with the service-role client, so it MUST be protected by CRON_SECRET
// (same scheme as /api/social/publish-scheduled).

const TIME_BUDGET_MS = 240_000; // headroom under maxDuration
const WEEKLY_NEEDS_MS = 120_000; // two long AI calls plus Meta reads

/** Starts the list at a different business each day, so the same ones aren't always the ones left out of time. */
function rotateDaily<T>(items: T[], now = new Date()): T[] {
  if (items.length < 2) return items;
  const shift = Math.floor(now.getTime() / 86_400_000) % items.length;
  return [...items.slice(shift), ...items.slice(0, shift)];
}

function isAuthorized(request: NextRequest): boolean {
  const secret = process.env.CRON_SECRET;
  if (!secret) return false;
  if (request.headers.get("authorization") === `Bearer ${secret}`) return true; // Vercel Cron
  return request.headers.get("x-cron-secret") === secret; // Render / curl
}

export async function GET(request: NextRequest) {
  if (!isAuthorized(request)) return Response.json({ error: "Unauthorized" }, { status: 401 });

  const admin = createAdminClient();
  const { data: rows, error } = await admin.from("campaigns").select("org_id").in("performance->>launched_platform", ["facebook", "google_ads"]);
  if (error) return Response.json({ error: error.message }, { status: 500 });

  const orgIds = rotateDaily([...new Set((rows ?? []).map((r) => r.org_id))]);
  const started = Date.now();
  const elapsed = () => Date.now() - started;
  const forceWeekly = request.nextUrl.searchParams.get("weekly") === "1";
  const aiReady = isAnthropicConfigured();
  const results: Array<{ orgId: string; ok: boolean; newRecommendations?: number; learned?: number; nextSteps?: number; weekly?: string; error?: string }> = [];

  for (const orgId of orgIds) {
    // Anything not reached runs tomorrow (and the rotation puts it nearer the front).
    if (elapsed() > TIME_BUDGET_MS) {
      results.push({ orgId, ok: false, error: "skipped: time budget used" });
      continue;
    }
    try {
      const r = await runOrgPerformanceReview(admin, orgId);
      const row: (typeof results)[number] = { orgId, ok: true, newRecommendations: r.newRecommendations, learned: r.learned };
      if (aiReady && (forceWeekly || (await weeklyReviewDue(admin, orgId)))) {
        if (elapsed() > TIME_BUDGET_MS - WEEKLY_NEEDS_MS) {
          row.weekly = "not enough time left today; runs on the next daily run";
        } else {
          // Weekly steps never block the daily review. A failure isn't marked done, so it's retried tomorrow.
          try {
            row.learned = (row.learned ?? 0) + (await refreshCampaignLearnings(admin, orgId)).added;
            const next = await planNextStepsForOrg(admin, orgId);
            row.nextSteps = next.created;
            if (next.reason) await markWeeklyReview(admin, orgId, next.reason);
            row.weekly = next.reason ?? "done";
          } catch (err) {
            row.error = `weekly step: ${err instanceof Error ? err.message : "failed"}`;
          }
        }
      }
      results.push(row);
    } catch (err) {
      results.push({ orgId, ok: false, error: err instanceof Error ? err.message : "failed" });
    }
  }

  return Response.json({ orgs: orgIds.length, results });
}
