import type { NextRequest } from "next/server";
import { requireGbpAccount, isOwnMediaUrl } from "@/lib/gbp/access";
import { MARKETING_ROLES } from "@/lib/supabase/orgAccess";
import { makeBrandedPostImage, downloadOwnMedia } from "@/lib/gbp/brandedImage";

export const maxDuration = 60;

/** The owner's real photo with a headline band and brand colour — the product itself is untouched. */
export async function POST(request: NextRequest) {
  const body = (await request.json().catch(() => ({}))) as { accountId?: string; sourceUrl?: string; headline?: string };
  const access = await requireGbpAccount(body.accountId, MARKETING_ROLES);
  if (!access.ok) return access.response;
  const { admin, account, orgId } = access;

  if (!body.sourceUrl || !isOwnMediaUrl(body.sourceUrl, orgId) || !/\.(jpe?g|png|webp)$/i.test(new URL(body.sourceUrl).pathname)) {
    return Response.json({ error: "Upload a JPG, PNG or WEBP photo first" }, { status: 400 });
  }
  const headline = (body.headline ?? "").trim().slice(0, 60);

  try {
    const { data: brand } = await admin.from("brand_profiles").select("brand_colors").eq("org_id", orgId).maybeSingle();
    const photo = await downloadOwnMedia(body.sourceUrl);
    const image = await makeBrandedPostImage(photo, { headline, businessName: account.account_name ?? "", accentColor: brand?.brand_colors?.[0] ?? null });
    const path = `${orgId}/gbp/branded-${Date.now()}-${Math.random().toString(36).slice(2, 8)}.jpg`;
    const { error } = await admin.storage.from("content-media").upload(path, image, { contentType: "image/jpeg", upsert: false });
    if (error) throw new Error(error.message);
    const { data } = admin.storage.from("content-media").getPublicUrl(path);
    return Response.json({ url: data.publicUrl });
  } catch (err) {
    return Response.json({ error: err instanceof Error ? err.message : "Couldn't make the image" }, { status: 500 });
  }
}
