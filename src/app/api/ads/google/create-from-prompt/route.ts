import type { NextRequest } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { requireOrgAccess, MARKETING_ROLES } from "@/lib/supabase/orgAccess";
import { buildGoogleSearchCampaign } from "@/lib/ads/googleCampaignBuilder";
import { normalizeWebsiteUrl } from "@/lib/web/safeFetch";

export const maxDuration = 120;

/** One sentence → a full Google Search campaign, created PAUSED. */
export async function POST(request: NextRequest) {
  let body: { orgId?: string; prompt?: string; landingPageId?: string; destinationUrl?: string; dailyBudget?: number };
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "Invalid request body" }, { status: 400 });
  }
  const access = await requireOrgAccess(body.orgId, MARKETING_ROLES);
  if (!access.ok) return access.response;
  const orgId = body.orgId as string;

  const prompt = (body.prompt ?? "").trim();
  if (prompt.length < 10) return Response.json({ error: "Describe what you want to advertise in a sentence or two" }, { status: 400 });

  const admin = createAdminClient();
  let destinationUrl = "";
  let destinationIsLandingPage = false;
  if (body.landingPageId) {
    const { data: page } = await admin.from("landing_pages").select("slug, status").eq("id", body.landingPageId).eq("org_id", orgId).maybeSingle();
    if (!page) return Response.json({ error: "Landing page not found" }, { status: 404 });
    if (page.status !== "published") return Response.json({ error: "Publish the landing page first" }, { status: 400 });
    destinationUrl = `${process.env.NEXT_PUBLIC_APP_URL}/lp/${page.slug}`;
    destinationIsLandingPage = true;
  } else {
    try {
      destinationUrl = normalizeWebsiteUrl(body.destinationUrl ?? "").toString();
    } catch (err) {
      return Response.json({ error: err instanceof Error ? err.message : "Enter where the ad should send people" }, { status: 400 });
    }
  }

  try {
    const result = await buildGoogleSearchCampaign(admin, {
      orgId,
      userId: access.userId,
      prompt,
      destinationUrl,
      dailyBudget: body.dailyBudget,
      destinationIsLandingPage,
    });
    return Response.json(result);
  } catch (err) {
    return Response.json({ error: err instanceof Error ? err.message : "Couldn't create the Google campaign" }, { status: 500 });
  }
}
