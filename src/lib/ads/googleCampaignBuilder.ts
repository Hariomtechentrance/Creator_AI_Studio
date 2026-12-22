import type { SupabaseClient } from "@supabase/supabase-js";
import {
  isGoogleAdsConfigured,
  describeGoogleAdsCustomers,
  suggestGeoTargets,
  generateKeywordIdeas,
  ensureLeadConversionAction,
  createGoogleSearchCampaign,
  type GoogleAdsCustomer,
  type KeywordIdea,
} from "@/lib/ads/googleAds";
import { planGoogleSearchCampaign, type GoogleSearchPlan } from "@/lib/ai/googleSearchPlan";
import { getGoogleAccount, getFreshGoogleAccessToken } from "@/lib/google/tokens";
import type { WebsiteUnderstanding } from "@/lib/ai/websiteAnalysis";
import type { Campaign, Database, Json } from "@/types/database";

type Admin = SupabaseClient<Database>;

/** The org's Google Ads account: the one saved in Settings, else the first non-manager account (saved for next time). */
export async function resolveGoogleAdsCustomer(admin: Admin, orgId: string, accessToken: string): Promise<GoogleAdsCustomer> {
  const { data: org } = await admin.from("organizations").select("google_ads_customer_id").eq("id", orgId).single();
  const customers = await describeGoogleAdsCustomers(accessToken);
  const saved = org?.google_ads_customer_id ? customers.find((c) => c.id === org.google_ads_customer_id) : undefined;
  const chosen = saved ?? customers.find((c) => !c.manager);
  if (!chosen) {
    throw new Error(
      customers.length
        ? "This Google login only has manager (MCC) accounts. Pick a client account under Website & Tracking → Google Ads account."
        : "No Google Ads accounts are accessible with this Google login.",
    );
  }
  if (!saved) await admin.from("organizations").update({ google_ads_customer_id: chosen.id }).eq("id", orgId);
  return chosen;
}

export interface BuildResult {
  campaign: Campaign;
  plan: GoogleSearchPlan;
  keywordVolumes: Record<string, number> | null;
  conversionTracking: boolean;
  warnings: string[];
}

/**
 * Prompt → live (paused) Google Search campaign. Plans with Claude, checks
 * keywords against Keyword Planner volumes when the developer token allows
 * it, sets up the qualified-lead conversion action, then creates everything
 * in one atomic Google Ads request and records the campaign here.
 */
export async function buildGoogleSearchCampaign(
  admin: Admin,
  input: {
    orgId: string;
    userId: string;
    prompt: string;
    destinationUrl: string;
    dailyBudget?: number;
    destinationIsLandingPage: boolean;
    /** Launching a draft from the Campaigns page: fill in that row instead of adding a new one. */
    existingCampaignId?: string;
  },
): Promise<BuildResult> {
  if (!isGoogleAdsConfigured()) throw new Error("Google Ads isn't set up on this server yet (GOOGLE_ADS_DEVELOPER_TOKEN is missing).");
  const account = await getGoogleAccount(admin, input.orgId, "google_ads");
  if (!account) throw new Error("Connect Google Ads first (Social Accounts → Google).");
  const token = await getFreshGoogleAccessToken(admin, account);
  const customer = await resolveGoogleAdsCustomer(admin, input.orgId, token);
  const warnings: string[] = [];

  if (/localhost|127\.0\.0\.1/.test(input.destinationUrl)) {
    throw new Error("Google can't send people to a localhost address. Set NEXT_PUBLIC_APP_URL to your public domain or use your website.");
  }

  const [{ data: org }, { data: brand }, { data: websites }] = await Promise.all([
    admin.from("organizations").select("*").eq("id", input.orgId).single(),
    admin.from("brand_profiles").select("*").eq("org_id", input.orgId).maybeSingle(),
    admin.from("org_websites").select("ai_summary, scan").eq("org_id", input.orgId).order("created_at").limit(1),
  ]);
  if (!org) throw new Error("Business not found");
  const website = (websites?.[0]?.ai_summary ?? null) as Partial<WebsiteUnderstanding> | null;

  const plan = await planGoogleSearchCampaign({ prompt: input.prompt, org, brand: brand ?? null, website, destinationUrl: input.destinationUrl, currency: customer.currency });
  if (input.dailyBudget && input.dailyBudget >= 100) plan.dailyBudget = Math.round(input.dailyBudget);

  let geoTargets: string[] = [];
  if (plan.cityNames.length) {
    try {
      const found = await suggestGeoTargets(token, plan.cityNames);
      geoTargets = found.map((g) => g.resourceName);
      if (found.length < plan.cityNames.length) warnings.push(`Google didn't recognise some locations; targeting ${found.map((g) => g.name).join(", ") || "all of India"}.`);
    } catch (err) {
      warnings.push(`Couldn't look up locations (${err instanceof Error ? err.message : "error"}); targeting all of India.`);
    }
  }

  // Search volume check. Test-level developer tokens can't call Keyword Planner — the campaign is still built, just unchecked.
  let ideas: KeywordIdea[] | null = null;
  try {
    ideas = await generateKeywordIdeas(token, customer.id, plan.keywords, { geoTargets });
  } catch (err) {
    warnings.push(`Keyword volumes unavailable: ${err instanceof Error ? err.message : "Keyword Planner error"}`);
  }
  let keywordVolumes: Record<string, number> | null = null;
  if (ideas) {
    keywordVolumes = {};
    for (const idea of ideas) keywordVolumes[idea.text.toLowerCase()] = idea.avgMonthlySearches;
    const withSearches = plan.keywords.filter((k) => (keywordVolumes as Record<string, number>)[k] !== 0);
    if (withSearches.length >= 5 && withSearches.length < plan.keywords.length) {
      warnings.push(`Dropped ${plan.keywords.length - withSearches.length} keyword(s) nobody searches for.`);
      plan.keywords = withSearches;
    }
  }

  // Bid for conversions only where the conversion really gets reported: our landing pages fire it on qualified leads.
  let conversionTracking = false;
  try {
    const conversion = await ensureLeadConversionAction(token, customer.id);
    await admin.from("organizations").update({ google_ads_conversion_action: conversion.resourceName, google_ads_conversion_send_to: conversion.sendTo }).eq("id", input.orgId);
    conversionTracking = input.destinationIsLandingPage && !!conversion.sendTo;
    if (!input.destinationIsLandingPage) warnings.push("The ads point to your own website, so they start on manual bidding. Add the Google Ads conversion tag to your site's lead form, then switch to Maximise conversions.");
  } catch (err) {
    warnings.push(`Conversion tracking not set up: ${err instanceof Error ? err.message : "error"}. The campaign uses manual bidding.`);
  }

  const created = await createGoogleSearchCampaign({
    accessToken: token,
    customerId: customer.id,
    name: `${plan.campaignName} (${new Date().toISOString().slice(0, 10)})`,
    dailyBudget: plan.dailyBudget,
    finalUrl: input.destinationUrl,
    headlines: plan.headlines,
    descriptions: plan.descriptions,
    path1: plan.path1,
    path2: plan.path2,
    keywords: plan.keywords,
    negativeKeywords: plan.negativeKeywords,
    geoTargets,
    biddingForConversions: conversionTracking,
    maxCpc: plan.maxCpc,
  });

  // Fields written both when launching an existing draft and when creating a new campaign row.
  const launchFields = {
    org_id: input.orgId,
    type: "ads" as const,
    goal: "leads" as const,
    status: "paused" as const,
    platforms: ["Google Ads"],
    budget: plan.dailyBudget,
    target_audience: { cities: plan.cityNames, keywords: plan.keywords, negative_keywords: plan.negativeKeywords } as unknown as Json,
    ai_strategy: `${plan.rationale}\n\nHeadlines:\n${plan.headlines.join("\n")}\n\nDescriptions:\n${plan.descriptions.join("\n")}\n\nDestination: ${input.destinationUrl}`,
    start_date: null,
    end_date: null,
    performance: {
      launched_platform: "google_ads",
      customer_id: customer.id,
      campaign_id: created.campaignId,
      campaign_resource: created.campaignResourceName,
      budget_resource: created.budgetResourceName,
      ad_group_resource: created.adGroupResourceName,
      account: customer.name,
      currency: customer.currency,
      bidding: conversionTracking ? "maximize_conversions" : "manual_cpc",
      note: "Created PAUSED on Google Ads — review it and turn it on when ready.",
    } as unknown as Json,
  };
  const { data: campaign, error } = input.existingCampaignId
    ? await admin.from("campaigns").update(launchFields).eq("id", input.existingCampaignId).eq("org_id", input.orgId).select("*").single()
    : await admin.from("campaigns").insert({ ...launchFields, name: plan.campaignName, created_by: input.userId }).select("*").single();
  if (error || !campaign) throw new Error(`Created on Google Ads but couldn't save here: ${error?.message ?? "unknown error"}`);

  return { campaign, plan, keywordVolumes, conversionTracking, warnings };
}
