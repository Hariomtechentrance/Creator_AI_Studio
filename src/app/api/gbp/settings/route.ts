import type { NextRequest } from "next/server";
import { requireGbpAccount } from "@/lib/gbp/access";
import { ADMIN_ROLES } from "@/lib/supabase/orgAccess";
import { getSettings } from "@/lib/gbp/service";
import type { Database } from "@/types/database";

/** Reply voice and auto-reply rules. Owner/admin only: auto-replies are public statements by the business. */
export async function PUT(request: NextRequest) {
  const body = (await request.json().catch(() => ({}))) as {
    accountId?: string;
    autoReplyEnabled?: boolean;
    autoReplyMinStars?: number;
    replyTone?: string;
    replySignature?: string | null;
    replyInstructions?: string | null;
  };
  const access = await requireGbpAccount(body.accountId, ADMIN_ROLES);
  if (!access.ok) return access.response;
  const { admin, account } = access;

  const update: Database["public"]["Tables"]["gbp_settings"]["Update"] = { updated_at: new Date().toISOString() };
  if (typeof body.autoReplyEnabled === "boolean") update.auto_reply_enabled = body.autoReplyEnabled;
  if (body.autoReplyMinStars !== undefined) {
    const stars = Math.round(Number(body.autoReplyMinStars));
    // 1-3★ reviews always need a person: an automatic reply to a complaint does more harm than none.
    if (!(stars >= 4 && stars <= 5)) return Response.json({ error: "Automatic replies are only for 4★ and 5★ reviews" }, { status: 400 });
    update.auto_reply_min_stars = stars;
  }
  if (typeof body.replyTone === "string") update.reply_tone = body.replyTone.trim().slice(0, 120) || "warm and professional";
  if (body.replySignature !== undefined) update.reply_signature = body.replySignature?.trim().slice(0, 120) || null;
  if (body.replyInstructions !== undefined) update.reply_instructions = body.replyInstructions?.trim().slice(0, 1500) || null;

  await getSettings(admin, account);
  const { data, error } = await admin.from("gbp_settings").update(update).eq("social_account_id", account.id).select("*").single();
  if (error) return Response.json({ error: error.message }, { status: 500 });
  return Response.json({ settings: data });
}
