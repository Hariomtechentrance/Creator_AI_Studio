import type { NextRequest } from "next/server";
import { requireOrgAccess, MARKETING_ROLES } from "@/lib/supabase/orgAccess";

/** Sets the cost per lead a campaign is judged against in the daily review. */
export async function POST(request: NextRequest) {
  let body: { orgId?: string; campaignId?: string; targetCpl?: number | null };
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "Invalid request body" }, { status: 400 });
  }
  const access = await requireOrgAccess(body.orgId, MARKETING_ROLES);
  if (!access.ok) return access.response;
  if (!body.campaignId) return Response.json({ error: "campaignId is required" }, { status: 400 });

  const target = body.targetCpl == null || body.targetCpl === 0 ? null : Number(body.targetCpl);
  if (target !== null && (!Number.isFinite(target) || target < 1 || target > 1_000_000)) {
    return Response.json({ error: "Target cost per lead must be a positive amount" }, { status: 400 });
  }

  const { error } = await access.supabase.from("campaigns").update({ target_cpl: target }).eq("id", body.campaignId).eq("org_id", body.orgId as string);
  if (error) return Response.json({ error: error.message }, { status: 500 });
  return Response.json({ success: true, targetCpl: target });
}
