import type { NextRequest } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { runOrgPerformanceReview } from "@/lib/ads/performance";

export const maxDuration = 300;

// Daily ad review for every business with a launched campaign: pull
// yesterday's results from Meta/Google, compare week over week, write
// recommendations and notify. Runs with the service-role client, so it MUST
// be protected by CRON_SECRET (same scheme as /api/social/publish-scheduled).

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

  const orgIds = [...new Set((rows ?? []).map((r) => r.org_id))];
  const started = Date.now();
  const results: Array<{ orgId: string; ok: boolean; newRecommendations?: number; error?: string }> = [];

  for (const orgId of orgIds) {
    // Leave headroom under maxDuration; anything not reached runs tomorrow.
    if (Date.now() - started > 240_000) {
      results.push({ orgId, ok: false, error: "skipped: time budget used" });
      continue;
    }
    try {
      const r = await runOrgPerformanceReview(admin, orgId);
      results.push({ orgId, ok: true, newRecommendations: r.newRecommendations });
    } catch (err) {
      results.push({ orgId, ok: false, error: err instanceof Error ? err.message : "failed" });
    }
  }

  return Response.json({ orgs: orgIds.length, results });
}
