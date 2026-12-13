import type { NextRequest } from "next/server";
import { requireGbpAccount, isOwnMediaUrl } from "@/lib/gbp/access";
import { MARKETING_ROLES } from "@/lib/supabase/orgAccess";
import { gbpToken } from "@/lib/gbp/service";
import { createGbpMedia, GBP_MEDIA_CATEGORIES, type GbpMediaCategory } from "@/lib/social/googleBusinessProfile";

export const maxDuration = 60;

export async function GET(request: NextRequest) {
  const access = await requireGbpAccount(request.nextUrl.searchParams.get("accountId"));
  if (!access.ok) return access.response;
  const { data } = await access.admin.from("gbp_media").select("*").eq("social_account_id", access.account.id).order("created_at", { ascending: false }).limit(100);
  return Response.json({ media: data ?? [] });
}

/** Adds an uploaded photo or video to the profile's gallery (Photos & videos on Maps). */
export async function POST(request: NextRequest) {
  const body = (await request.json().catch(() => ({}))) as { accountId?: string; sourceUrl?: string; format?: "PHOTO" | "VIDEO"; category?: string; description?: string };
  const access = await requireGbpAccount(body.accountId, MARKETING_ROLES);
  if (!access.ok) return access.response;
  const { admin, account, orgId, userId } = access;

  const format = body.format === "VIDEO" ? "VIDEO" : "PHOTO";
  const sourceUrl = body.sourceUrl ?? "";
  if (!isOwnMediaUrl(sourceUrl, orgId)) return Response.json({ error: "Upload the file here first" }, { status: 400 });
  const path = new URL(sourceUrl).pathname;
  if (format === "VIDEO" ? !/\.mp4$/i.test(path) : !/\.(jpe?g|png|webp)$/i.test(path)) {
    return Response.json({ error: format === "VIDEO" ? "Videos must be MP4" : "Photos must be JPG, PNG or WEBP" }, { status: 400 });
  }
  const category: GbpMediaCategory = (GBP_MEDIA_CATEGORIES as readonly string[]).includes(body.category ?? "") ? (body.category as GbpMediaCategory) : "ADDITIONAL";
  const description = body.description?.trim().slice(0, 200) || undefined;

  try {
    const token = await gbpToken(admin, account);
    const media = await createGbpMedia(token, account.account_id, { format, category, sourceUrl, description });
    const { data } = await admin
      .from("gbp_media")
      .insert({ org_id: orgId, social_account_id: account.id, media_format: format, category, source_url: sourceUrl, description: description ?? null, google_media_name: media.name, google_url: media.googleUrl, created_by: userId })
      .select("*")
      .single();
    return Response.json({ media: data });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Upload to Google failed";
    await admin.from("gbp_media").insert({ org_id: orgId, social_account_id: account.id, media_format: format, category, source_url: sourceUrl, description: description ?? null, status: "failed", error: message, created_by: userId });
    return Response.json({ error: message }, { status: 502 });
  }
}
