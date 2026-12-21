import type { NextRequest } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { requireOrgAccess, ADMIN_ROLES } from "@/lib/supabase/orgAccess";
import { parseAutopilot } from "@/lib/ads/autopilot";
import { isMissingSchema, LEARNING_LOOP_MIGRATION_HINT } from "@/lib/ads/learningLoop";
import type { Json } from "@/types/database";

/** Autopilot settings. Owners and admins only: it lets the review change ads that spend the business's money. */
export async function POST(request: NextRequest) {
  let body: { orgId?: string; settings?: unknown };
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "Invalid request body" }, { status: 400 });
  }
  const access = await requireOrgAccess(body.orgId, ADMIN_ROLES);
  if (!access.ok) return access.response;

  const settings = parseAutopilot(body.settings as Json);
  if (settings.enabled && settings.budgetSteps && !settings.maxDailyBudgetInr) {
    return Response.json({ error: "Set a daily budget cap (₹100 or more) before letting autopilot raise budgets" }, { status: 400 });
  }
  const { error } = await createAdminClient()
    .from("organizations")
    .update({ autopilot: settings as unknown as Json })
    .eq("id", body.orgId as string);
  if (error) return Response.json({ error: isMissingSchema(error) ? LEARNING_LOOP_MIGRATION_HINT : error.message }, { status: 500 });
  return Response.json({ settings });
}
