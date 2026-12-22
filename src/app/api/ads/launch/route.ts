import type { NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { requireOrgAccess, MARKETING_ROLES } from "@/lib/supabase/orgAccess";
import { buildGoogleSearchCampaign } from "@/lib/ads/googleCampaignBuilder";
import { listMetaAdAccounts, createMetaCampaign } from "@/lib/ads/metaAds";
import type { Database } from "@/types/database";

export async function POST(request: NextRequest) {
  let body: { campaignId?: string; platform?: "google_ads" | "facebook"; dailyBudget?: number };
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "Invalid request body" }, { status: 400 });
  }

  const { campaignId, platform, dailyBudget = 500 } = body;
  if (!campaignId || !platform) {
    return Response.json({ error: "campaignId and platform are required" }, { status: 400 });
  }

  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return Response.json({ error: "Sign in required" }, { status: 401 });

  const { data: campaign } = await supabase.from("campaigns").select("*").eq("id", campaignId).single();
  if (!campaign) return Response.json({ error: "Campaign not found" }, { status: 404 });
  // Reading the campaign only needs membership; changing or spending on it needs a marketing role.
  const access = await requireOrgAccess(campaign.org_id, MARKETING_ROLES);
  if (!access.ok) return access.response;

  // Ad-account-level calls need the user-level "meta_ads" token (has
  // ads_management) — the "facebook" row only holds a Page token, which
  // can't call /act_{id}/... endpoints. This was silently broken before:
  // it queried the Page token here and every Meta launch would have failed.
  const tokenPlatform = platform === "facebook" ? "meta_ads" : platform;
  const { data: accounts } = await createAdminClient()
    .from("social_accounts")
    .select("*")
    .eq("org_id", campaign.org_id)
    .eq("platform", tokenPlatform)
    .eq("is_active", true);
  const account = (accounts ?? []).find((a) => a.is_default) ?? accounts?.[0];

  if (!account || !account.access_token) {
    return Response.json({ error: `${platform === "google_ads" ? "Google Ads" : "Meta"} isn't connected — see Social Accounts` }, { status: 400 });
  }

  try {
    let externalId: string;
    let accountLabel: string;

    if (platform === "google_ads") {
      // A full Search campaign (keywords, ad, locations, conversion tracking)
      // built from this campaign's brief — not the empty shell this used to create.
      const admin = createAdminClient();
      const { data: page } = await admin.from("landing_pages").select("slug").eq("org_id", campaign.org_id).eq("status", "published").order("published_at", { ascending: false }).limit(1).maybeSingle();
      const { data: org } = await admin.from("organizations").select("website").eq("id", campaign.org_id).single();
      const destinationUrl = page ? `${process.env.NEXT_PUBLIC_APP_URL}/lp/${page.slug}` : org?.website ?? "";
      if (!destinationUrl) throw new Error("Publish a landing page or add your website first — Google Ads needs a page to send people to.");
      const built = await buildGoogleSearchCampaign(admin, {
        orgId: campaign.org_id,
        userId: user.id,
        prompt: `${campaign.name}\n${campaign.ai_strategy ?? ""}`,
        destinationUrl,
        dailyBudget,
        destinationIsLandingPage: !!page,
        existingCampaignId: campaignId,
      });
      return Response.json({
        success: true,
        externalId: built.campaign.id,
        note: `Search campaign created PAUSED on Google Ads with ${built.plan.keywords.length} keywords and a responsive search ad. Review it in Google Ads and turn it on when ready.${built.warnings.length ? ` Notes: ${built.warnings.join(" ")}` : ""}`,
      });
    } else {
      const adAccounts = await listMetaAdAccounts(account.access_token);
      if (adAccounts.length === 0) throw new Error("No accessible Meta ad accounts found for this login");
      const adAccountId = adAccounts[0].id.replace("act_", "");
      const { campaignId: metaCampaignId } = await createMetaCampaign({
        accessToken: account.access_token,
        adAccountId,
        name: campaign.name,
        goal: campaign.goal,
      });
      externalId = metaCampaignId;
      accountLabel = adAccounts[0].name;
    }

    await supabase
      .from("campaigns")
      .update({
        status: "paused",
        performance: {
          launched_platform: platform,
          external_id: externalId,
          account: accountLabel,
          note: "Created PAUSED — review targeting/creative and activate directly on the ad platform",
        } as unknown as Database["public"]["Tables"]["campaigns"]["Row"]["performance"],
      })
      .eq("id", campaignId);

    return Response.json({ success: true, externalId, note: "Campaign created PAUSED on the ad platform — activate it there once you've reviewed targeting and added creative." });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Launch failed";
    return Response.json({ error: message }, { status: 500 });
  }
}
