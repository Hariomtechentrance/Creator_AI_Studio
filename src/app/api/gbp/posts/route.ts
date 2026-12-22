import type { NextRequest } from "next/server";
import { requireGbpAccount, isOwnMediaUrl } from "@/lib/gbp/access";
import { MARKETING_ROLES } from "@/lib/supabase/orgAccess";
import { gbpToken, publishGbpPost } from "@/lib/gbp/service";
import { GBP_LIMITS, GBP_MEDIA_CATEGORIES } from "@/lib/social/googleBusinessProfile";
import type { GbpCtaType, GbpPostTopic, Json } from "@/types/database";

export const maxDuration = 60;

const CTAS: GbpCtaType[] = ["BOOK", "ORDER", "SHOP", "LEARN_MORE", "SIGN_UP", "CALL"];

export async function GET(request: NextRequest) {
  const access = await requireGbpAccount(request.nextUrl.searchParams.get("accountId"));
  if (!access.ok) return access.response;
  const { data, error } = await access.admin.from("gbp_posts").select("*").eq("social_account_id", access.account.id).order("created_at", { ascending: false }).limit(100);
  if (error) return Response.json({ error: error.message }, { status: 500 });
  return Response.json({ posts: data ?? [] });
}

/** Save a post as a draft, schedule it, or publish it to the profile now. */
export async function POST(request: NextRequest) {
  const body = (await request.json().catch(() => ({}))) as {
    accountId?: string;
    mode?: "draft" | "schedule" | "publish";
    topicType?: GbpPostTopic;
    summary?: string;
    ctaType?: GbpCtaType | null;
    ctaUrl?: string | null;
    photoUrl?: string | null;
    sourceMediaUrls?: string[];
    offer?: { couponCode?: string; redeemOnlineUrl?: string; termsConditions?: string } | null;
    event?: { title?: string; startDate?: string; endDate?: string } | null;
    addToGallery?: boolean;
    galleryCategory?: string;
    scheduledFor?: string | null;
    aiWritten?: boolean;
  };
  const access = await requireGbpAccount(body.accountId, MARKETING_ROLES);
  if (!access.ok) return access.response;
  const { admin, account, orgId, userId } = access;

  const summary = (body.summary ?? "").trim();
  if (!summary) return Response.json({ error: "Write the post text first" }, { status: 400 });
  if (summary.length > GBP_LIMITS.postSummaryChars) return Response.json({ error: `Post text is too long (${GBP_LIMITS.postSummaryChars} characters max)` }, { status: 400 });

  const topicType: GbpPostTopic = body.topicType === "OFFER" || body.topicType === "EVENT" ? body.topicType : "STANDARD";
  const ctaType = body.ctaType && CTAS.includes(body.ctaType) ? body.ctaType : null;
  let ctaUrl: string | null = null;
  if (ctaType && ctaType !== "CALL" && topicType !== "OFFER") {
    try {
      const u = new URL(body.ctaUrl ?? "");
      if (u.protocol !== "https:" && u.protocol !== "http:") throw new Error();
      ctaUrl = u.toString();
    } catch {
      return Response.json({ error: "The button needs a valid link (https://...)" }, { status: 400 });
    }
  }
  if (body.photoUrl && !isOwnMediaUrl(body.photoUrl, orgId)) return Response.json({ error: "The photo must be uploaded here first" }, { status: 400 });

  let event: Json | null = null;
  if (topicType !== "STANDARD") {
    const e = body.event ?? {};
    if (!e.title?.trim() || !/^\d{4}-\d{2}-\d{2}$/.test(e.startDate ?? "") || !/^\d{4}-\d{2}-\d{2}$/.test(e.endDate ?? "") || (e.endDate as string) < (e.startDate as string)) {
      return Response.json({ error: topicType === "OFFER" ? "Offers need a title and start/end dates" : "Events need a title and start/end dates" }, { status: 400 });
    }
    event = { title: e.title.trim().slice(0, 58), startDate: e.startDate as string, endDate: e.endDate as string };
  }
  const offer = topicType === "OFFER" && body.offer
    ? ({
        couponCode: body.offer.couponCode?.trim().slice(0, 58) || undefined,
        redeemOnlineUrl: body.offer.redeemOnlineUrl?.trim() || undefined,
        termsConditions: body.offer.termsConditions?.trim().slice(0, 5000) || undefined,
      } as Json)
    : null;

  const mode = body.mode ?? "draft";
  let scheduledFor: string | null = null;
  if (mode === "schedule") {
    const when = Date.parse(body.scheduledFor ?? "");
    if (!Number.isFinite(when) || when < Date.now() - 60_000) return Response.json({ error: "Pick a time in the future" }, { status: 400 });
    scheduledFor = new Date(when).toISOString();
  }

  const { data: post, error } = await admin
    .from("gbp_posts")
    .insert({
      org_id: orgId,
      social_account_id: account.id,
      topic_type: topicType,
      summary,
      cta_type: ctaType,
      cta_url: ctaUrl,
      photo_url: body.photoUrl ?? null,
      source_media_urls: (body.sourceMediaUrls ?? []).filter((u) => isOwnMediaUrl(u, orgId)).slice(0, 10) as unknown as Json,
      offer,
      event,
      add_to_gallery: !!body.addToGallery && !!body.photoUrl,
      gallery_category: (GBP_MEDIA_CATEGORIES as readonly string[]).includes(body.galleryCategory ?? "") ? (body.galleryCategory as string) : "ADDITIONAL",
      status: mode === "publish" ? "publishing" : mode === "schedule" ? "scheduled" : "draft",
      scheduled_for: scheduledFor,
      ai_written: !!body.aiWritten,
      created_by: userId,
    })
    .select("*")
    .single();
  if (error || !post) return Response.json({ error: error?.message ?? "Couldn't save the post" }, { status: 500 });
  if (mode !== "publish") return Response.json({ post });

  try {
    const token = await gbpToken(admin, account);
    return Response.json({ post: await publishGbpPost(admin, account, token, post) });
  } catch (err) {
    const { data: failed } = await admin.from("gbp_posts").select("*").eq("id", post.id).single();
    return Response.json({ post: failed, error: err instanceof Error ? err.message : "Publishing failed" }, { status: 502 });
  }
}

/** Removes a draft, scheduled or failed post (published posts stay on Google). */
export async function DELETE(request: NextRequest) {
  const access = await requireGbpAccount(request.nextUrl.searchParams.get("accountId"), MARKETING_ROLES);
  if (!access.ok) return access.response;
  const id = request.nextUrl.searchParams.get("id");
  if (!id) return Response.json({ error: "id is required" }, { status: 400 });
  const { data, error } = await access.admin
    .from("gbp_posts")
    .delete()
    .eq("id", id)
    .eq("social_account_id", access.account.id)
    .in("status", ["draft", "scheduled", "failed"])
    .select("id");
  if (error) return Response.json({ error: error.message }, { status: 500 });
  if (!data?.length) return Response.json({ error: "Only drafts, scheduled and failed posts can be removed here" }, { status: 400 });
  return Response.json({ success: true });
}
