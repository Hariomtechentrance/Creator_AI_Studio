import type { SupabaseClient } from "@supabase/supabase-js";
import { getFreshGoogleAccessToken } from "@/lib/google/tokens";
import {
  fetchGbpReviews,
  getGbpLocation,
  replyToGbpReview,
  createGbpLocalPost,
  createGbpMedia,
  type GbpLocationDetails,
  type GbpMediaCategory,
  GBP_MEDIA_CATEGORIES,
} from "@/lib/social/googleBusinessProfile";
import { draftReviewReplies, type GbpBusinessContext } from "@/lib/ai/gbpAgent";
import { isAnthropicConfigured } from "@/lib/ai/anthropic";
import { notifyOrgMembers } from "@/lib/supabase/notifications-server";
import type { Database, GbpPost, GbpReviewRow, GbpSettings, Json, SocialAccount } from "@/types/database";

// Server-side Google Business Profile operations shared by the API routes and
// the scheduled job. Callers check the member's role; these functions use the
// service-role client.

type Admin = SupabaseClient<Database>;

/** Replies the automation may post per run, so a long backlog doesn't go out in one burst. */
/** 1-3★ reviews always go to a person, whatever the settings say. */
const AUTO_REPLY_FLOOR = 4;
const AUTO_REPLIES_PER_RUN = 20;

export async function gbpToken(admin: Admin, account: SocialAccount): Promise<string> {
  return getFreshGoogleAccessToken(admin, account);
}

export async function getSettings(admin: Admin, account: SocialAccount): Promise<GbpSettings> {
  const { data } = await admin.from("gbp_settings").select("*").eq("social_account_id", account.id).maybeSingle();
  if (data) return data;
  const { data: created, error } = await admin
    .from("gbp_settings")
    .upsert({ social_account_id: account.id, org_id: account.org_id as string }, { onConflict: "social_account_id" })
    .select("*")
    .single();
  if (error || !created) throw new Error(error?.message ?? "Couldn't create profile settings");
  return created;
}

/** Keeps the place ID and the public "write a review" link current. */
export async function saveProfileLinks(admin: Admin, account: SocialAccount, location: GbpLocationDetails): Promise<void> {
  await getSettings(admin, account);
  await admin
    .from("gbp_settings")
    .update({ place_id: location.placeId, review_link: location.newReviewUri, maps_link: location.mapsUri, updated_at: new Date().toISOString() })
    .eq("social_account_id", account.id);
}

export async function businessContext(admin: Admin, account: SocialAccount, location: GbpLocationDetails | null): Promise<GbpBusinessContext> {
  const { data: org } = await admin.from("organizations").select("name, website, description").eq("id", account.org_id as string).single();
  return {
    name: location?.title || account.account_name || org?.name || "our business",
    category: location?.primaryCategory?.displayName ?? null,
    phone: location?.phone ?? null,
    website: location?.websiteUri ?? org?.website ?? null,
    description: location?.description || org?.description || null,
    city: location?.city ?? null,
  };
}

// ─── Reviews ─────────────────────────────────────────────────────────────────

export interface ReviewSyncResult {
  total: number;
  newReviews: GbpReviewRow[];
  needsReply: number;
  averageRating: number;
  totalReviewCount: number;
}

/** Pulls reviews from Google into gbp_reviews without losing drafts or decisions made here. */
export async function syncReviews(admin: Admin, account: SocialAccount, token: string): Promise<ReviewSyncResult> {
  const { reviews, averageRating, totalReviewCount } = await fetchGbpReviews(token, account.account_id, 300);
  const { data: existing } = await admin.from("gbp_reviews").select("review_id, status, update_time, ai_draft, ai_draft_at").eq("social_account_id", account.id);
  const known = new Map((existing ?? []).map((e) => [e.review_id, e]));

  const rows: Database["public"]["Tables"]["gbp_reviews"]["Insert"][] = reviews.map((r) => {
    const prev = known.get(r.reviewId);
    // The customer edited their review since we drafted a reply: the old draft no longer fits.
    const edited = !!prev?.update_time && !!r.updateTime && Date.parse(prev.update_time) !== Date.parse(r.updateTime);
    let status: GbpReviewRow["status"];
    let aiDraft = prev?.ai_draft ?? null;
    let aiDraftAt = prev?.ai_draft_at ?? null;
    if (r.reply) status = prev?.status === "auto_replied" ? "auto_replied" : "replied";
    else if (prev && !edited && (prev.status === "drafted" || prev.status === "skipped" || prev.status === "failed")) status = prev.status;
    else {
      status = "needs_reply";
      if (edited) {
        aiDraft = null;
        aiDraftAt = null;
      }
    }
    return {
      org_id: account.org_id as string,
      social_account_id: account.id,
      review_name: r.name,
      review_id: r.reviewId,
      reviewer_name: r.reviewerName,
      reviewer_photo_url: r.reviewerPhotoUrl,
      star_rating: r.starRating,
      comment: r.comment || null,
      media_urls: r.mediaUrls as unknown as Json,
      create_time: r.createTime || null,
      update_time: r.updateTime || null,
      reply_comment: r.reply?.comment ?? null,
      reply_update_time: r.reply?.updateTime ?? null,
      reply_state: r.reply?.state ?? null,
      ai_draft: aiDraft,
      ai_draft_at: aiDraftAt,
      status,
    };
  });

  for (let i = 0; i < rows.length; i += 100) {
    const { error } = await admin.from("gbp_reviews").upsert(rows.slice(i, i + 100), { onConflict: "social_account_id,review_id" });
    if (error) throw new Error(error.message);
  }
  await getSettings(admin, account);
  await admin.from("gbp_settings").update({ last_reviews_sync_at: new Date().toISOString() }).eq("social_account_id", account.id);

  const newIds = new Set(reviews.filter((r) => !known.has(r.reviewId)).map((r) => r.reviewId));
  let newReviews: GbpReviewRow[] = [];
  if (newIds.size > 0 && known.size > 0) {
    // On the very first sync everything is "new"; only report reviews that arrived since a previous sync.
    const { data } = await admin.from("gbp_reviews").select("*").eq("social_account_id", account.id).in("review_id", [...newIds]);
    newReviews = data ?? [];
  }
  return {
    total: reviews.length,
    newReviews,
    needsReply: rows.filter((r) => r.status === "needs_reply" || r.status === "drafted").length,
    averageRating,
    totalReviewCount,
  };
}

/** AI drafts for reviews that still need one. Returns how many were drafted. */
export async function draftPendingReplies(
  admin: Admin,
  account: SocialAccount,
  settings: GbpSettings,
  business: GbpBusinessContext,
  options: { reviewIds?: string[]; limit?: number } = {},
): Promise<number> {
  if (!isAnthropicConfigured()) return 0;
  let query = admin.from("gbp_reviews").select("*").eq("social_account_id", account.id);
  query = options.reviewIds?.length ? query.in("id", options.reviewIds) : query.eq("status", "needs_reply").is("ai_draft", null);
  const { data: pending } = await query.order("create_time", { ascending: false }).limit(options.limit ?? 12);
  if (!pending?.length) return 0;

  const drafts = await draftReviewReplies(
    business,
    { tone: settings.reply_tone, signature: settings.reply_signature, instructions: settings.reply_instructions },
    pending.map((r) => ({ id: r.id, rating: r.star_rating, comment: r.comment ?? "", reviewerName: r.reviewer_name ?? "" })),
  );
  const now = new Date().toISOString();
  let count = 0;
  for (const row of pending) {
    const draft = drafts.get(row.id);
    if (!draft) continue;
    // A reply already on Google keeps its status; the draft is offered as an alternative.
    const status = row.status === "replied" || row.status === "auto_replied" ? row.status : "drafted";
    await admin.from("gbp_reviews").update({ ai_draft: draft, ai_draft_at: now, status }).eq("id", row.id);
    count += 1;
  }
  return count;
}

export async function postReviewReply(
  admin: Admin,
  token: string,
  row: GbpReviewRow,
  comment: string,
  by: { userId: string | null; auto: boolean },
): Promise<GbpReviewRow> {
  try {
    const { state } = await replyToGbpReview(token, row.review_name, comment);
    const { data, error } = await admin
      .from("gbp_reviews")
      .update({
        reply_comment: comment,
        reply_state: state,
        reply_update_time: new Date().toISOString(),
        status: by.auto ? "auto_replied" : "replied",
        reply_error: null,
        replied_by: by.userId,
        replied_at: new Date().toISOString(),
      })
      .eq("id", row.id)
      .select("*")
      .single();
    if (error || !data) throw new Error(error?.message ?? "Saved on Google but couldn't update here");
    return data;
  } catch (err) {
    const message = err instanceof Error ? err.message : "Reply failed";
    await admin.from("gbp_reviews").update({ status: "failed", reply_error: message }).eq("id", row.id);
    throw new Error(message);
  }
}

// ─── Posts ───────────────────────────────────────────────────────────────────

export async function publishGbpPost(admin: Admin, account: SocialAccount, token: string, post: GbpPost): Promise<GbpPost> {
  try {
    const event = post.event as { title?: string; startDate?: string; endDate?: string } | null;
    const offer = post.offer as { couponCode?: string; redeemOnlineUrl?: string; termsConditions?: string } | null;
    const created = await createGbpLocalPost(token, account.account_id, {
      topicType: post.topic_type,
      summary: post.summary,
      callToAction: post.cta_type ? { actionType: post.cta_type, url: post.cta_url ?? undefined } : null,
      photoUrl: post.photo_url,
      event: event?.title && event.startDate && event.endDate ? { title: event.title, startDate: event.startDate, endDate: event.endDate } : null,
      offer: offer ?? null,
    });

    // Also keep the photo in the profile's gallery when asked. A gallery failure shouldn't undo a published post.
    // The gallery gets the owner's original photo (first source), not the branded version with a headline on it.
    let galleryNote = "";
    const sources = Array.isArray(post.source_media_urls) ? (post.source_media_urls as string[]) : [];
    const galleryPhoto = sources.find((u) => typeof u === "string" && /\.(jpe?g|png|webp)$/i.test(u)) ?? post.photo_url;
    if (post.add_to_gallery && galleryPhoto) {
      const category = (GBP_MEDIA_CATEGORIES as readonly string[]).includes(post.gallery_category) ? (post.gallery_category as GbpMediaCategory) : "ADDITIONAL";
      try {
        const media = await createGbpMedia(token, account.account_id, { format: "PHOTO", category, sourceUrl: galleryPhoto });
        await admin.from("gbp_media").insert({
          org_id: post.org_id,
          social_account_id: account.id,
          media_format: "PHOTO",
          category,
          source_url: galleryPhoto,
          google_media_name: media.name,
          google_url: media.googleUrl,
          created_by: post.created_by,
        });
      } catch (err) {
        galleryNote = `Posted, but adding the photo to the gallery failed: ${err instanceof Error ? err.message : "error"}`;
      }
    }

    const { data, error } = await admin
      .from("gbp_posts")
      .update({ status: "published", published_at: new Date().toISOString(), google_post_name: created.name, search_url: created.searchUrl, error: galleryNote || null })
      .eq("id", post.id)
      .select("*")
      .single();
    if (error || !data) throw new Error(error?.message ?? "Published on Google but couldn't update here");
    return data;
  } catch (err) {
    const message = err instanceof Error ? err.message : "Publishing failed";
    await admin.from("gbp_posts").update({ status: "failed", error: message }).eq("id", post.id);
    throw new Error(message);
  }
}

// ─── Scheduled automation ────────────────────────────────────────────────────

export interface AutomationResult {
  accountId: string;
  synced: number;
  newReviews: number;
  drafted: number;
  autoReplied: number;
  errors: string[];
}

/** Sync → draft → auto-reply (only when the owner turned it on, only at or above their star threshold) → notify. */
export async function runGbpAutomation(admin: Admin, account: SocialAccount): Promise<AutomationResult> {
  const result: AutomationResult = { accountId: account.id, synced: 0, newReviews: 0, drafted: 0, autoReplied: 0, errors: [] };
  const token = await gbpToken(admin, account);

  let location: GbpLocationDetails | null = null;
  try {
    location = await getGbpLocation(token, account.account_id);
    await saveProfileLinks(admin, account, location);
  } catch (err) {
    result.errors.push(`profile: ${err instanceof Error ? err.message : "error"}`);
  }

  const settings = await getSettings(admin, account);
  const sync = await syncReviews(admin, account, token);
  result.synced = sync.total;
  result.newReviews = sync.newReviews.length;

  const business = await businessContext(admin, account, location);
  try {
    result.drafted = await draftPendingReplies(admin, account, settings, business);
  } catch (err) {
    result.errors.push(`drafts: ${err instanceof Error ? err.message : "error"}`);
  }

  if (settings.auto_reply_enabled) {
    const { data: ready } = await admin
      .from("gbp_reviews")
      .select("*")
      .eq("social_account_id", account.id)
      .eq("status", "drafted")
      .gte("star_rating", Math.max(AUTO_REPLY_FLOOR, settings.auto_reply_min_stars))
      .not("ai_draft", "is", null)
      .order("create_time", { ascending: false })
      .limit(AUTO_REPLIES_PER_RUN);
    for (const row of ready ?? []) {
      try {
        await postReviewReply(admin, token, row, row.ai_draft as string, { userId: null, auto: true });
        result.autoReplied += 1;
      } catch (err) {
        result.errors.push(`reply ${row.review_id}: ${err instanceof Error ? err.message : "error"}`);
      }
    }
  }

  if (sync.newReviews.length > 0) {
    const low = sync.newReviews.filter((r) => r.star_rating > 0 && r.star_rating <= 3);
    const autoNote = settings.auto_reply_enabled ? ` ${result.autoReplied} answered automatically.` : "";
    await notifyOrgMembers(account.org_id as string, {
      type: low.length ? "ai_warning" : "gbp_review",
      title: low.length
        ? `${low.length} Google review${low.length === 1 ? "" : "s"} at ${low.map((r) => r.star_rating).sort()[0]}★ need${low.length === 1 ? "s" : ""} your reply`
        : `${sync.newReviews.length} new Google review${sync.newReviews.length === 1 ? "" : "s"}`,
      body: `${account.account_name ?? "Your Business Profile"}: reply drafts are ready.${autoNote}`,
      data: { link: "/business-profile?tab=reviews" } as Json,
    });
  }
  return result;
}

/** Publishes scheduled posts whose time has come. */
export async function publishDuePosts(admin: Admin, limit = 20): Promise<Array<{ postId: string; ok: boolean; error?: string }>> {
  const { data: due } = await admin.from("gbp_posts").select("*").eq("status", "scheduled").lte("scheduled_for", new Date().toISOString()).limit(limit);
  const out: Array<{ postId: string; ok: boolean; error?: string }> = [];
  for (const post of due ?? []) {
    // Claim it so two overlapping runs can't publish the same post twice.
    const { data: claimed } = await admin.from("gbp_posts").update({ status: "publishing" }).eq("id", post.id).eq("status", "scheduled").select("id");
    if (!claimed?.length) continue;
    try {
      const { data: account } = await admin.from("social_accounts").select("*").eq("id", post.social_account_id).eq("is_active", true).maybeSingle();
      if (!account) throw new Error("The Business Profile is no longer connected");
      const token = await gbpToken(admin, account);
      await publishGbpPost(admin, account, token, { ...post, status: "publishing" });
      out.push({ postId: post.id, ok: true });
    } catch (err) {
      const message = err instanceof Error ? err.message : "failed";
      await admin.from("gbp_posts").update({ status: "failed", error: message }).eq("id", post.id);
      out.push({ postId: post.id, ok: false, error: message });
    }
  }
  return out;
}
