import type { NextRequest } from "next/server";
import { requireGbpAccount } from "@/lib/gbp/access";
import { MARKETING_ROLES } from "@/lib/supabase/orgAccess";
import { gbpToken, businessContext } from "@/lib/gbp/service";
import { getGbpLocation } from "@/lib/social/googleBusinessProfile";
import { suggestBusinessInfo } from "@/lib/ai/gbpAgent";
import { isAnthropicConfigured } from "@/lib/ai/anthropic";
import type { WebsiteUnderstanding } from "@/lib/ai/websiteAnalysis";

export const maxDuration = 120;

/** AI draft of a better description and services list, from the profile, brand profile and website. Not saved. */
export async function POST(request: NextRequest) {
  const body = (await request.json().catch(() => ({}))) as { accountId?: string };
  const access = await requireGbpAccount(body.accountId, MARKETING_ROLES);
  if (!access.ok) return access.response;
  if (!isAnthropicConfigured()) return Response.json({ error: "AI isn't configured yet" }, { status: 400 });
  const { admin, account, orgId } = access;

  try {
    const token = await gbpToken(admin, account);
    const location = await getGbpLocation(token, account.account_id);
    const [{ data: brand }, { data: website }] = await Promise.all([
      admin.from("brand_profiles").select("unique_selling_points, offerings, target_audience").eq("org_id", orgId).maybeSingle(),
      admin.from("org_websites").select("ai_summary").eq("org_id", orgId).order("created_at").limit(1).maybeSingle(),
    ]);
    const understanding = (website?.ai_summary ?? null) as unknown as WebsiteUnderstanding | null;
    const suggestion = await suggestBusinessInfo({
      business: await businessContext(admin, account, location),
      currentDescription: location.description,
      currentServices: location.services.map((s) => s.freeFormServiceItem?.label.displayName ?? s.structuredServiceItem?.serviceTypeId ?? "").filter(Boolean),
      brand: {
        usps: brand?.unique_selling_points ?? [],
        offerings: (brand?.offerings ?? []).map((o) => `${o.name}${o.description ? `: ${o.description}` : ""}`),
        audience: brand?.target_audience ? JSON.stringify(brand.target_audience) : null,
      },
      websiteSummary: understanding?.description ? `${understanding.description} Offerings: ${understanding.offerings.map((o) => o.name).join(", ")}` : null,
    });
    return Response.json({ suggestion, current: { description: location.description, services: location.services }, canModifyServiceList: location.canModifyServiceList });
  } catch (err) {
    return Response.json({ error: err instanceof Error ? err.message : "Couldn't draft suggestions" }, { status: 500 });
  }
}
