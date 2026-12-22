import type { SupabaseClient } from "@supabase/supabase-js";
import { interpretCampaignPrompt } from "@/lib/ai/campaignPrompt";
import { renderAdCardPng } from "@/lib/ads/adCardRenderer";
import { listMetaAdAccounts, searchMetaCities, createMetaCampaign, createMetaAdSet, createMetaAd, type AdSetTargeting } from "@/lib/ads/metaAds";
import { resolveInterestQueries, resolveBusinessLayer } from "@/lib/ads/audience";
import { getCampaignWarnings } from "@/lib/ads/campaignChecks";
import { getBrandProfile } from "@/lib/supabase/brand";
import { loadLearnings, loadCampaignResults, loadActivePlan, updatePlanPhase } from "@/lib/ads/learningLoop";
import { clampRunDays } from "@/lib/ads/runWindow";
import type { Database } from "@/types/database";

// Builds a whole Meta campaign (campaign + ad set + ad, all PAUSED) from one
// plain-language brief, applying what this business already learned. The API
// route calls it after checking the person may act for the business.

type Db = SupabaseClient<Database>;

export class PromptCampaignError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
  }
}

export interface PromptCampaignInput {
  orgId: string;
  userId: string;
  prompt: string;
  destinationUrl: string;
  /** Built from a "launch_campaign" suggestion. */
  recommendationId?: string | null;
  /** Built for a step of the marketing plan. */
  planPhaseKey?: string | null;
  /** How many days it runs once switched on. Undefined: the plan step's or suggestion's length. Null: until someone stops it. */
  runDays?: number | null;
}

export async function buildCampaignFromPrompt(admin: Db, input: PromptCampaignInput) {
  const { orgId, userId, recommendationId, planPhaseKey } = input;
  const prompt = input.prompt.trim();
  const destinationUrl = input.destinationUrl.trim();

  const { data: allAccounts } = await admin.from("social_accounts").select("*").eq("org_id", orgId).eq("is_active", true);
  const adsAccount = (allAccounts ?? []).find((a) => a.platform === "meta_ads");
  const fbAccounts = (allAccounts ?? []).filter((a) => a.platform === "facebook");
  const pageAccount = fbAccounts.find((a) => a.is_default) ?? fbAccounts[0];

  if (!adsAccount?.access_token) throw new PromptCampaignError("Connect Meta (Facebook) in Social Accounts first — ads need an ads_management-scoped connection", 400);
  if (!pageAccount) throw new PromptCampaignError("Connect a Facebook Page in Social Accounts first — the ad creative needs a Page to run from", 400);

  const { data: org } = await admin.from("organizations").select("name, meta_pixel_id").eq("id", orgId).single();
  const brandProfile = await getBrandProfile(admin, orgId);

  // What this business already learned, so the new campaign doesn't repeat what failed.
  // From the database only (no live Meta calls), and empty before migration 023.
  const [learnings, pastCampaigns, activePlan, { data: suggestion }] = await Promise.all([
    loadLearnings(admin, orgId, 20),
    loadCampaignResults(admin, orgId, { liveMeta: false }).catch(() => []),
    planPhaseKey ? loadActivePlan(admin, orgId) : Promise.resolve(null),
    recommendationId
      ? admin.from("ad_recommendations").select("params, platform").eq("id", recommendationId).eq("org_id", orgId).maybeSingle()
      : Promise.resolve({ data: null }),
  ]);
  // This builder only makes Meta campaigns; a proposed Google Search campaign is built in the Google builder.
  if (suggestion?.platform === "google") throw new PromptCampaignError("This is a Google Search proposal. Build it in the Google Search builder.", 400);
  const phase = planPhaseKey ? activePlan?.plan.phases.find((p) => p.key === planPhaseKey) ?? null : null;
  // The proposal's own length is what its card showed, so it wins over the plan step's.
  const suggestedDays = Number((suggestion?.params as { duration_days?: unknown } | null)?.duration_days) || null;
  const runDays = input.runDays === undefined ? clampRunDays(suggestedDays ?? phase?.duration_days ?? null) : clampRunDays(input.runDays);

  // 1. AI turns the prompt into a complete, structured plan.
  const plan = await interpretCampaignPrompt({
    prompt,
    brandProfile,
    memory: {
      learnings,
      pastCampaigns: pastCampaigns.slice(-8),
      planPhase: phase ? { name: phase.name, goal: phase.goal, audience: phase.audience, success_metric: phase.success_metric, daily_budget_inr: phase.daily_budget_inr } : null,
    },
  });

  // 2. Resolve any named cities to Meta's targeting keys.
  const cityKeys: string[] = [];
  for (const name of plan.cityNames.slice(0, 10)) {
    try {
      const matches = await searchMetaCities(adsAccount.access_token, name);
      if (matches[0]) cityKeys.push(matches[0].key);
    } catch {
      // A city that doesn't resolve just doesn't narrow targeting — not fatal.
    }
  }

  // 2b. Resolve industry interests — only results that actually match the keyword.
  const { resolved: resolvedInterests, unresolved: unresolvedInterests } = await resolveInterestQueries(adsAccount.access_token, plan.interestQueries ?? []);

  const adAccounts = await listMetaAdAccounts(adsAccount.access_token);
  if (adAccounts.length === 0) throw new Error("No accessible Meta ad accounts found for this login");
  const adAccountId = adAccounts[0].id.replace("act_", "");

  const baseTargeting: AdSetTargeting = { cityKeys, ageMin: plan.ageMin, ageMax: plan.ageMax, genders: plan.genders, interests: resolvedInterests };
  // 2c. B2B: also require "business owner" so a car owner who likes "Auto parts" isn't reached.
  const businessLayer = plan.isB2B ? await resolveBusinessLayer(adsAccount.access_token, adAccountId, baseTargeting) : { behaviors: [], note: null };
  const targeting: AdSetTargeting = { ...baseTargeting, businessBehaviors: businessLayer.behaviors };

  // 3. Render the ad creative deterministically (no AI image model) and host it.
  const png = await renderAdCardPng({ headline: plan.headline, highlights: plan.highlights, footerLine: org?.name ?? undefined });
  const imagePath = `ad-creatives/prompt-${Date.now()}.png`;
  const { error: uploadError } = await admin.storage.from("brand-logos").upload(imagePath, png, { contentType: "image/png", upsert: true });
  if (uploadError) throw new Error(`Couldn't upload the ad creative: ${uploadError.message}`);
  const imageUrl = admin.storage.from("brand-logos").getPublicUrl(imagePath).data.publicUrl;

  // 4. Build the real Campaign + Ad Set + Ad on Meta — always PAUSED.
  const name = `${plan.headline.slice(0, 50)} — ${plan.objective}`;
  const { campaignId } = await createMetaCampaign({ accessToken: adsAccount.access_token, adAccountId, name, goal: plan.objective });
  const { adSetId } = await createMetaAdSet({
    accessToken: adsAccount.access_token,
    adAccountId,
    campaignId,
    name: `${name} — Ad Set`,
    goal: plan.objective,
    dailyBudgetInr: plan.dailyBudgetInr,
    targeting,
    pixelId: org?.meta_pixel_id,
  });
  const primaryText = `${plan.primaryText}\n\n${plan.hashtags.map((h) => `#${h}`).join(" ")}`;
  const { adId } = await createMetaAd({
    accessToken: adsAccount.access_token,
    adAccountId,
    adSetId,
    pageId: pageAccount.account_id,
    name: `${name} — Ad`,
    headline: plan.headline,
    primaryText,
    cta: plan.ctaLabel,
    imageUrl,
    destinationUrl,
  });

  // 5. Save it in-app for review, same shape as every other campaign.
  const { data: campaign, error: saveError } = await admin
    .from("campaigns")
    .insert({
      org_id: orgId,
      name,
      type: "ads",
      goal: plan.objective as Database["public"]["Tables"]["campaigns"]["Row"]["goal"],
      status: "paused",
      platforms: ["Meta Ads"],
      budget: plan.dailyBudgetInr,
      target_audience: {
        cities: plan.cityNames,
        age_min: plan.ageMin,
        age_max: plan.ageMax,
        genders: plan.genders,
        interests: resolvedInterests.map((i) => i.name),
        business_behaviors: businessLayer.behaviors.map((b) => b.name),
        placements: ["facebook", "instagram"],
        is_b2b: plan.isB2B,
      } as unknown as Database["public"]["Tables"]["campaigns"]["Row"]["target_audience"],
      ai_strategy: `${plan.headline}\n\n${primaryText}\n\nCTA: ${plan.ctaLabel}\nDestination: ${destinationUrl}`,
      start_date: null,
      end_date: null,
      created_by: userId,
      performance: {
        launched_platform: "facebook",
        campaign_id: campaignId,
        ad_set_id: adSetId,
        ad_id: adId,
        account: adAccounts[0].name,
        destination_url: destinationUrl,
        plan_phase: phase?.key ?? null,
        recommendation_id: recommendationId ?? null,
        applied_learnings: plan.appliedLearnings,
        run_days: runDays,
        note: "Built from a prompt and created PAUSED on Meta — review targeting/creative and activate it yourself when ready.",
      } as unknown as Database["public"]["Tables"]["campaigns"]["Row"]["performance"],
    })
    .select("*")
    .single();
  if (saveError || !campaign) throw new Error(saveError?.message ?? "Couldn't save the campaign");

  // Close the loop: the suggestion that asked for this campaign is done, and the plan phase is running.
  if (recommendationId) {
    await admin
      .from("ad_recommendations")
      .update({ status: "applied", decided_by: userId, decided_at: new Date().toISOString(), campaign_id: campaign.id, result: `Built "${name}" on Meta, switched off until you turn it on.` })
      .eq("id", recommendationId)
      .eq("org_id", orgId)
      .eq("action", "launch_campaign")
      .eq("status", "pending");
  }
  if (phase) await updatePlanPhase(admin, orgId, phase.key, { status: "running", addCampaignId: campaign.id });

  const warnings = await getCampaignWarnings(admin, {
    orgId,
    goal: plan.objective,
    dailyBudgetInr: plan.dailyBudgetInr,
    pixelId: org?.meta_pixel_id,
    destinationUrl,
    isB2B: plan.isB2B,
    interestsCount: resolvedInterests.length,
  });
  if (businessLayer.note) warnings.push(businessLayer.note);
  if (unresolvedInterests.length) warnings.push(`No matching Meta interest for: ${unresolvedInterests.join(", ")}. Those keywords were skipped rather than mapped to an unrelated interest.`);

  return {
    campaign,
    plan,
    imageUrl,
    externalIds: { campaignId, adSetId, adId },
    isB2B: plan.isB2B,
    resolvedInterests,
    businessBehaviors: businessLayer.behaviors,
    warnings,
    appliedLearnings: plan.appliedLearnings,
    learningsAvailable: learnings.length,
    runDays,
  };
}
