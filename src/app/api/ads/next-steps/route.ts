import type { NextRequest } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { requireOrgAccess, MARKETING_ROLES } from "@/lib/supabase/orgAccess";
import { planNextStepsForOrg } from "@/lib/ads/learningLoop";
import { isAnthropicConfigured } from "@/lib/ai/anthropic";

export const maxDuration = 120;

/** "Plan next step": the weekly planner, run now. Proposals wait on /performance; nothing launches by itself. */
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
    return Response.json(await planNextStepsForOrg(createAdminClient(), body.orgId as string));
  } catch (err) {
    return Response.json({ error: err instanceof Error ? err.message : "Couldn't plan the next step" }, { status: 500 });
  }
}
