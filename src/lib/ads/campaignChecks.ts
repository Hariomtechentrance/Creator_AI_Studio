import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/types/database";
import { parseQualifyingFields } from "@/lib/leads/qualification";

/** Roughly what a lead-optimised ad set needs to get Meta its ~50 conversions a week at Indian B2B lead costs. */
export const RECOMMENDED_LEADS_DAILY_BUDGET_INR = 1000;

export interface CampaignCheckInput {
  orgId: string;
  goal: string;
  dailyBudgetInr: number;
  pixelId: string | null | undefined;
  destinationUrl: string;
  isB2B: boolean;
  interestsCount: number;
}

/**
 * Plain-language warnings about choices that produce junk leads. They don't
 * block creation (every campaign is created PAUSED anyway) but are shown
 * before anyone activates it.
 */
export async function getCampaignWarnings(supabase: SupabaseClient<Database>, input: CampaignCheckInput): Promise<string[]> {
  const warnings: string[] = [];
  const wantsLeads = input.goal === "leads" || input.goal === "sales";

  if (input.goal === "awareness") {
    warnings.push(
      "Awareness campaigns tell Meta to reach as many people as cheaply as possible, not to find buyers. Expect few, low-quality enquiries from it. Judge it on reach, and use a Leads campaign to collect enquiries.",
    );
  } else if (input.goal === "traffic" || input.goal === "engagement") {
    warnings.push(`A ${input.goal} campaign is optimised for ${input.goal === "traffic" ? "clicks" : "likes and comments"}, not enquiries. Use a Leads campaign if you want leads.`);
  }

  if (wantsLeads && !input.pixelId) {
    warnings.push(
      "No Meta Pixel is set (Settings → Tracking), so Meta can only optimise for page visits, not real enquiries. Add your Pixel ID, then create the campaign again, before spending on it.",
    );
  }

  if (wantsLeads && input.dailyBudgetInr < RECOMMENDED_LEADS_DAILY_BUDGET_INR) {
    warnings.push(
      `At ₹${input.dailyBudgetInr}/day Meta will likely see far fewer than the ~50 leads a week it needs to finish learning, so results stay unstable. ₹${RECOMMENDED_LEADS_DAILY_BUDGET_INR.toLocaleString("en-IN")}+/day in one leads campaign works better than splitting money across several.`,
    );
  }

  if (input.isB2B && input.interestsCount === 0) {
    warnings.push("No matching business interests were found, so this ad will reach everyone in the selected area. Add interests before activating.");
  }

  if (wantsLeads) {
    let slug: string | null = null;
    try {
      const match = new URL(input.destinationUrl).pathname.match(/^\/lp\/([^/?#]+)/);
      slug = match ? decodeURIComponent(match[1]) : null;
    } catch {
      slug = null;
    }

    if (!slug) {
      warnings.push(
        "The destination isn't one of your landing pages, so enquiries there won't be captured, scored or linked to this campaign here. Point it at a landing page from Landing Pages.",
      );
    } else {
      const { data: page } = await supabase.from("landing_pages").select("*").eq("org_id", input.orgId).eq("slug", slug).maybeSingle();
      if (!page) {
        warnings.push("The destination looks like a landing page but isn't one of this business's pages. Check the link.");
      } else {
        if (page.status !== "published") warnings.push("The destination landing page isn't published yet, so visitors will see a 404. Publish it before activating.");
        const fields = parseQualifyingFields((page as unknown as { qualifying_fields?: unknown }).qualifying_fields);
        const hasDisqualifier = fields.some((f) => (f.disqualifyOptions ?? []).length > 0);
        if (fields.length === 0) {
          warnings.push(
            "The landing page has no qualifying questions, so every form-fill counts as a lead and is reported to Meta as one. Add them in Landing Pages → Edit (the \"B2B questions\" button adds a starter set).",
          );
        } else if (input.isB2B && !hasDisqualifier) {
          warnings.push("The landing page's qualifying questions don't mark any answer as \"not a buyer\", so they can't filter anyone out. Mark the non-buyer answers in Landing Pages → Edit.");
        }
      }
    }
  }

  return warnings;
}
