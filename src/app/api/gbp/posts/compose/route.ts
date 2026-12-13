import type { NextRequest } from "next/server";
import { requireGbpAccount, isOwnMediaUrl } from "@/lib/gbp/access";
import { MARKETING_ROLES } from "@/lib/supabase/orgAccess";
import { gbpToken, businessContext } from "@/lib/gbp/service";
import { getGbpLocation } from "@/lib/social/googleBusinessProfile";
import { writeGbpPost } from "@/lib/ai/gbpAgent";
import { isAnthropicConfigured } from "@/lib/ai/anthropic";
import type { GbpPostTopic } from "@/types/database";

export const maxDuration = 120;

/** The agent looks at the owner's photos (and notes) and writes the post. Nothing is published here. */
export async function POST(request: NextRequest) {
  const body = (await request.json().catch(() => ({}))) as {
    accountId?: string;
    notes?: string;
    imageUrls?: string[];
    topicType?: GbpPostTopic;
    offer?: { title?: string; couponCode?: string; terms?: string } | null;
  };
  const access = await requireGbpAccount(body.accountId, MARKETING_ROLES);
  if (!access.ok) return access.response;
  if (!isAnthropicConfigured()) return Response.json({ error: "AI isn't configured yet" }, { status: 400 });
  const { admin, account, orgId } = access;

  const imageUrls = (body.imageUrls ?? []).filter((u) => typeof u === "string" && isOwnMediaUrl(u, orgId) && /\.(jpe?g|png|webp)$/i.test(new URL(u).pathname)).slice(0, 4);
  const notes = (body.notes ?? "").trim().slice(0, 1500);
  if (imageUrls.length === 0 && notes.length < 5) return Response.json({ error: "Upload a photo or write a line about what to post" }, { status: 400 });
  const topicType: GbpPostTopic = body.topicType === "OFFER" || body.topicType === "EVENT" ? body.topicType : "STANDARD";

  try {
    const token = await gbpToken(admin, account);
    const location = await getGbpLocation(token, account.account_id).catch(() => null);
    const { data: brand } = await admin.from("brand_profiles").select("tone_of_voice, unique_selling_points, offerings").eq("org_id", orgId).maybeSingle();
    const draft = await writeGbpPost({
      business: await businessContext(admin, account, location),
      brand: {
        tone: brand?.tone_of_voice ?? null,
        usps: brand?.unique_selling_points ?? [],
        offerings: (brand?.offerings ?? []).map((o) => o.name).filter(Boolean).slice(0, 12),
      },
      notes,
      imageUrls,
      topicType,
      offer: topicType === "OFFER" ? body.offer ?? null : null,
    });
    return Response.json({ draft, sawPhotos: draft.provider === "claude" && imageUrls.length > 0 });
  } catch (err) {
    return Response.json({ error: err instanceof Error ? err.message : "Couldn't write the post" }, { status: 500 });
  }
}
