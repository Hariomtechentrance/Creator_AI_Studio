import type { NextRequest } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { requireOrgAccess, MARKETING_ROLES } from "@/lib/supabase/orgAccess";
import { generateAndSavePlan, updatePlanPhase } from "@/lib/ads/learningLoop";
import { isAnthropicConfigured } from "@/lib/ai/anthropic";
import type { PhaseStatus } from "@/lib/ai/marketingPlan";

export const maxDuration = 120;

/** Writes (or rewrites) the business's marketing plan from its profile, website, results and learnings. */
export async function POST(request: NextRequest) {
  let body: { orgId?: string };
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "Invalid request body" }, { status: 400 });
  }
  const access = await requireOrgAccess(body.orgId, MARKETING_ROLES);
  if (!access.ok) return access.response;
  if (!isAnthropicConfigured()) return Response.json({ error: "AI isn't configured on this server" }, { status: 400 });

  try {
    return Response.json(await generateAndSavePlan(createAdminClient(), body.orgId as string, access.userId));
  } catch (err) {
    return Response.json({ error: err instanceof Error ? err.message : "Couldn't write the plan" }, { status: 500 });
  }
}

const STATUSES: PhaseStatus[] = ["planned", "running", "done", "skipped"];

/** Marks one phase planned / running / done / skipped. */
export async function PATCH(request: NextRequest) {
  let body: { orgId?: string; phaseKey?: string; status?: string };
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "Invalid request body" }, { status: 400 });
  }
  const access = await requireOrgAccess(body.orgId, MARKETING_ROLES);
  if (!access.ok) return access.response;
  if (!body.phaseKey || !STATUSES.includes(body.status as PhaseStatus)) return Response.json({ error: "phaseKey and a valid status are required" }, { status: 400 });

  const ok = await updatePlanPhase(createAdminClient(), body.orgId as string, body.phaseKey, { status: body.status as PhaseStatus });
  if (!ok) return Response.json({ error: "Phase not found" }, { status: 404 });
  return Response.json({ phaseKey: body.phaseKey, status: body.status });
}
