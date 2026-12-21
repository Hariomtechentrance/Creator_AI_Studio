import type { NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { requireOrgAccess, MARKETING_ROLES } from "@/lib/supabase/orgAccess";
import { buildCampaignFromPrompt, PromptCampaignError } from "@/lib/ads/promptCampaign";

export async function POST(request: NextRequest) {
  // recommendationId: built from a "launch_campaign" suggestion. planPhaseKey: built for a step of the marketing plan.
  // runDays: days it runs once switched on; omitted = the plan step's length, null = until stopped.
  let body: { orgId?: string; prompt?: string; destinationUrl?: string; recommendationId?: string; planPhaseKey?: string; runDays?: number | null };
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "Invalid request body" }, { status: 400 });
  }

  const { orgId, prompt, destinationUrl, recommendationId, planPhaseKey, runDays } = body;
  if (!orgId || !prompt?.trim() || !destinationUrl?.trim()) {
    return Response.json({ error: "orgId, prompt, and destinationUrl are all required" }, { status: 400 });
  }

  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return Response.json({ error: "Sign in required" }, { status: 401 });

  // Viewers and sales members can look at ads but not create or pay for them.
  const access = await requireOrgAccess(orgId, MARKETING_ROLES);
  if (!access.ok) return access.response;

  try {
    const built = await buildCampaignFromPrompt(createAdminClient(), { orgId, userId: user.id, prompt, destinationUrl, recommendationId, planPhaseKey, runDays });
    return Response.json({
      success: true,
      ...built,
      note: "Built and created PAUSED on Meta from your prompt — review it in Ads Manager before activating.",
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Couldn't build the campaign";
    return Response.json({ error: message }, { status: err instanceof PromptCampaignError ? err.status : 500 });
  }
}
