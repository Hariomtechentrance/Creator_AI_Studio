import type { NextRequest } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { requireOrgAccess, MARKETING_ROLES } from "@/lib/supabase/orgAccess";
import { runOrgPerformanceReview } from "@/lib/ads/performance";

export const maxDuration = 300;

/** "Review now" — the same review the daily job runs, for one business. */
export async function POST(request: NextRequest) {
  let body: { orgId?: string };
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "Invalid request body" }, { status: 400 });
  }
  const access = await requireOrgAccess(body.orgId, MARKETING_ROLES);
  if (!access.ok) return access.response;

  try {
    const result = await runOrgPerformanceReview(createAdminClient(), body.orgId as string);
    return Response.json(result);
  } catch (err) {
    return Response.json({ error: err instanceof Error ? err.message : "Review failed" }, { status: 500 });
  }
}
