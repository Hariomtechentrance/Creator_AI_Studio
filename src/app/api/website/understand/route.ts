import type { NextRequest } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { requireOrgAccess, MARKETING_ROLES } from "@/lib/supabase/orgAccess";
import { understandWebsite } from "@/lib/ai/websiteAnalysis";
import { isAnthropicConfigured } from "@/lib/ai/anthropic";
import type { SiteScan } from "@/lib/web/siteScan";
import type { Json } from "@/types/database";

export const maxDuration = 120;

/**
 * Reads the connected website with Claude and returns a draft brand profile.
 * Nothing in the brand profile changes here — the Brand Intelligence wizard
 * shows the draft and the owner saves it.
 */
export async function POST(request: NextRequest) {
  if (!isAnthropicConfigured()) return Response.json({ error: "AI isn't configured yet" }, { status: 400 });

  let body: { orgId?: string; websiteId?: string };
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "Invalid request body" }, { status: 400 });
  }
  const access = await requireOrgAccess(body.orgId, MARKETING_ROLES);
  if (!access.ok) return access.response;

  let query = access.supabase.from("org_websites").select("*").eq("org_id", body.orgId as string);
  if (body.websiteId) query = query.eq("id", body.websiteId);
  const { data: websites } = await query.order("created_at").limit(1);
  const website = websites?.[0];
  if (!website) return Response.json({ error: "Connect your website first" }, { status: 400 });

  const scan = website.scan as unknown as SiteScan;
  if (!scan?.pages?.length) return Response.json({ error: "Rescan the website first — no page text was saved" }, { status: 400 });

  try {
    const understanding = await understandWebsite(scan);
    const admin = createAdminClient();
    await admin
      .from("org_websites")
      .update({ ai_summary: { ...understanding, analyzedAt: new Date().toISOString() } as unknown as Json, updated_at: new Date().toISOString() })
      .eq("id", website.id);
    return Response.json({ understanding, websiteId: website.id });
  } catch (err) {
    return Response.json({ error: err instanceof Error ? err.message : "Website analysis failed" }, { status: 500 });
  }
}
