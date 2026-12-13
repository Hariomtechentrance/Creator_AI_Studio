import { getAnthropicClient, CLAUDE_MODEL } from "@/lib/ai/anthropic";
import { RSA_LIMITS } from "@/lib/ads/googleAds";
import type { BrandProfile, Organization } from "@/types/database";
import type { WebsiteUnderstanding } from "@/lib/ai/websiteAnalysis";

// One sentence → a complete Google Search campaign plan: high-intent
// keywords, negatives that keep out job-seekers and freebie hunters, a
// responsive search ad within Google's character limits, locations and a
// budget. Every field is re-checked in sanitizePlan before it reaches Google.

export interface GoogleSearchPlan {
  campaignName: string;
  keywords: string[];
  negativeKeywords: string[];
  headlines: string[];
  descriptions: string[];
  path1: string;
  path2: string;
  cityNames: string[];
  dailyBudget: number;
  maxCpc: number;
  rationale: string;
}

const SCHEMA = {
  type: "object",
  properties: {
    campaign_name: { type: "string" },
    keywords: { type: "array", items: { type: "string" } },
    negative_keywords: { type: "array", items: { type: "string" } },
    headlines: { type: "array", items: { type: "string" } },
    descriptions: { type: "array", items: { type: "string" } },
    path1: { type: "string" },
    path2: { type: "string" },
    city_names: { type: "array", items: { type: "string" } },
    daily_budget: { type: "number" },
    max_cpc: { type: "number" },
    rationale: { type: "string" },
  },
  required: ["campaign_name", "keywords", "negative_keywords", "headlines", "descriptions", "path1", "path2", "city_names", "daily_budget", "max_cpc", "rationale"],
  additionalProperties: false,
};

const SYSTEM = `You plan Google Search campaigns for Indian small and mid-size businesses. The goal is qualified enquiries or sales, not cheap clicks.

Output rules (hard limits — Google rejects anything longer):
- keywords: 10-20 phrase-match keywords a ready-to-buy customer types (product/service + intent words like "price", "near me", "best", "buy", "agency", "in <city>"). At most 80 characters and 10 words each. No competitor brand names.
- negative_keywords: 5-15 words/phrases that bring the wrong people for THIS business (e.g. "jobs", "salary", "free", "course", "pdf", "meaning", "internship" — only those that fit).
- headlines: exactly 15, each 30 characters or fewer, counting spaces. Mix: the offer, the main keyword, a proof point the business really has, the location, a call to action. No "!" and no ALL CAPS words.
- descriptions: exactly 4, each 90 characters or fewer.
- path1/path2: 1-15 characters, letters/numbers/hyphens, describing the offer (e.g. "car-modules", "pune").
- city_names: Indian cities/states to target; [] for all of India.
- daily_budget: in the account currency, realistic for the business's monthly budget (monthly ÷ 30); at least 300.
- max_cpc: a sensible starting max cost per click in the account currency.
- rationale: 2 sentences on who this targets and why.
Use only facts given about the business — no invented discounts, awards or years in business.`;

const KEYWORD_ALLOWED = /[^\p{L}\p{N}\s&'.+-]/gu;

export function sanitizePlan(raw: Record<string, unknown>, fallbackName: string): GoogleSearchPlan {
  const list = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string").map((x) => x.replace(/\s+/g, " ").trim()).filter(Boolean) : []);
  const uniq = (xs: string[]) => [...new Map(xs.map((x) => [x.toLowerCase(), x])).values()];
  const path = (v: unknown) => (typeof v === "string" ? v.toLowerCase().replace(/[^a-z0-9-]+/g, "-").replace(/^-+|-+$/g, "").slice(0, RSA_LIMITS.path) : "");

  const keywords = uniq(
    list(raw.keywords)
      .map((k) => k.toLowerCase().replace(KEYWORD_ALLOWED, " ").replace(/\s+/g, " ").trim())
      .filter((k) => k.length > 0 && k.length <= RSA_LIMITS.keyword && k.split(" ").length <= 10),
  ).slice(0, 20);
  const negatives = uniq(list(raw.negative_keywords).map((k) => k.toLowerCase().replace(KEYWORD_ALLOWED, " ").replace(/\s+/g, " ").trim()).filter((k) => k && k.length <= RSA_LIMITS.keyword)).slice(0, 20);

  return {
    campaignName: (typeof raw.campaign_name === "string" && raw.campaign_name.trim()) || fallbackName,
    keywords,
    negativeKeywords: negatives,
    headlines: uniq(list(raw.headlines).map((h) => h.replace(/!/g, "")).filter((h) => h.length <= RSA_LIMITS.headline)).slice(0, RSA_LIMITS.maxHeadlines),
    descriptions: uniq(list(raw.descriptions).filter((d) => d.length <= RSA_LIMITS.description)).slice(0, RSA_LIMITS.maxDescriptions),
    path1: path(raw.path1),
    path2: path(raw.path2),
    cityNames: uniq(list(raw.city_names)).slice(0, 15),
    dailyBudget: Math.max(300, Math.round(Number(raw.daily_budget) || 500)),
    maxCpc: Math.min(500, Math.max(5, Math.round(Number(raw.max_cpc) || 30))),
    rationale: typeof raw.rationale === "string" ? raw.rationale : "",
  };
}

export async function planGoogleSearchCampaign(input: {
  prompt: string;
  org: Organization;
  brand: BrandProfile | null;
  website: Partial<WebsiteUnderstanding> | null;
  destinationUrl: string;
  currency: string;
}): Promise<GoogleSearchPlan> {
  const { prompt, org, brand, website, destinationUrl, currency } = input;
  const context = {
    request: prompt,
    account_currency: currency,
    destination_url: destinationUrl,
    business: { name: org.name, industry: org.industry, description: org.description, website: org.website },
    brand_profile: brand
      ? {
          target_audience: brand.target_audience,
          offerings: brand.offerings,
          unique_selling_points: brand.unique_selling_points,
          pain_points_solved: brand.pain_points_solved,
          approved_keywords: brand.approved_keywords,
          banned_words: brand.banned_words,
          monthly_budget_range: brand.monthly_budget_range,
          primary_goal: brand.primary_goal,
        }
      : null,
    from_website: website
      ? { description: website.description, offerings: website.offerings, ad_keywords: website.adKeywords, service_areas: website.serviceAreas, business_model: website.businessModel }
      : null,
  };

  const client = getAnthropicClient();
  const response = await client.messages.create({
    model: CLAUDE_MODEL,
    max_tokens: 4096,
    system: SYSTEM,
    output_config: { format: { type: "json_schema", schema: SCHEMA } },
    messages: [{ role: "user", content: JSON.stringify(context) }],
  });

  const plan = sanitizePlan(JSON.parse(response.content.map((b) => b.text).join("")), `${org.name} — Search`);
  if (plan.keywords.length < 3) throw new Error("The AI couldn't produce enough valid keywords — add more detail to the request");
  if (plan.headlines.length < RSA_LIMITS.minHeadlines || plan.descriptions.length < RSA_LIMITS.minDescriptions) {
    throw new Error("The AI's ad text didn't fit Google's character limits — try again");
  }
  return plan;
}
