import type { NextRequest } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { requireOrgAccess, MARKETING_ROLES } from "@/lib/supabase/orgAccess";
import { applyRecommendation } from "@/lib/ads/performance";

/**
 * Approve or dismiss one recommendation. Approving is the only path by which
 * the AI review changes anything on Meta / Google Ads.
 */
export async function POST(request: NextRequest, ctx: RouteContext<"/api/ads/recommendations/[id]">) {
  const { id } = await ctx.params;
  let body: { decision?: "apply" | "dismiss" };
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "Invalid request body" }, { status: 400 });
  }
  if (body.decision !== "apply" && body.decision !== "dismiss") return Response.json({ error: "decision must be apply or dismiss" }, { status: 400 });

  // Read as the signed-in user first: RLS only shows recommendations of the user's own businesses.
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return Response.json({ error: "Sign in required" }, { status: 401 });
  const { data: rec } = await supabase.from("ad_recommendations").select("*").eq("id", id).maybeSingle();
  if (!rec) return Response.json({ error: "Recommendation not found" }, { status: 404 });

  const access = await requireOrgAccess(rec.org_id, MARKETING_ROLES);
  if (!access.ok) return access.response;
  const admin = createAdminClient();
  if (rec.status !== "pending") return Response.json({ error: `Already ${rec.status}` }, { status: 409 });
  // A proposed new campaign is built in the campaign builder (which marks this applied), never from here.
  if (rec.action === "launch_campaign" && body.decision === "apply") {
    return Response.json({ error: "Use “Build this campaign” to open the builder with this brief" }, { status: 400 });
  }

  // Claim it first so a double click can't apply the same change twice.
  const { data: claimed } = await admin
    .from("ad_recommendations")
    .update({ status: body.decision === "dismiss" ? "dismissed" : "applied", decided_by: access.userId, decided_at: new Date().toISOString() })
    .eq("id", id)
    .eq("status", "pending")
    .select("id");
  if (!claimed?.length) return Response.json({ error: "Someone already decided this one" }, { status: 409 });

  if (body.decision === "dismiss") return Response.json({ status: "dismissed" });

  try {
    const result = await applyRecommendation(admin, rec);
    await admin.from("ad_recommendations").update({ result }).eq("id", id);
    return Response.json({ status: "applied", result });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Couldn't apply the change";
    await admin.from("ad_recommendations").update({ status: "failed", result: message }).eq("id", id);
    return Response.json({ status: "failed", error: message }, { status: 500 });
  }
}
