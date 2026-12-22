import type { NextRequest } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { requireOrgAccess, MARKETING_ROLES } from "@/lib/supabase/orgAccess";
import { refreshCampaignLearnings, isMissingSchema, LEARNING_LOOP_MIGRATION_HINT } from "@/lib/ads/learningLoop";
import { isAnthropicConfigured } from "@/lib/ai/anthropic";
import { LEARNING_TOPICS } from "@/lib/ai/learnings";
import type { LearningTopic } from "@/types/database";

export const maxDuration = 120;

/**
 * The business's marketing memory.
 *   refresh — the AI reads every campaign's real results and records new lessons
 *   add     — a person records something the numbers can't show ("these leads were all junk")
 *   retire  — a lesson that's wrong or out of date stops being used
 */
export async function POST(request: NextRequest) {
  let body: { orgId?: string; action?: string; topic?: string; statement?: string; id?: string };
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "Invalid request body" }, { status: 400 });
  }
  const access = await requireOrgAccess(body.orgId, MARKETING_ROLES);
  if (!access.ok) return access.response;
  const orgId = body.orgId as string;
  const admin = createAdminClient();

  if (body.action === "refresh") {
    if (!isAnthropicConfigured()) return Response.json({ error: "AI isn't configured on this server" }, { status: 400 });
    try {
      return Response.json(await refreshCampaignLearnings(admin, orgId));
    } catch (err) {
      return Response.json({ error: err instanceof Error ? err.message : "Couldn't update learnings" }, { status: 500 });
    }
  }

  if (body.action === "add") {
    const statement = (body.statement ?? "").trim();
    if (statement.length < 10 || statement.length > 400) return Response.json({ error: "Write the lesson in 10 to 400 characters" }, { status: 400 });
    const topic = (LEARNING_TOPICS.includes(body.topic as LearningTopic) ? body.topic : "other") as LearningTopic;
    const { data, error } = await admin
      .from("brand_learnings")
      .insert({ org_id: orgId, topic, statement, source: "person", confidence: "high", created_by: access.userId })
      .select("*")
      .single();
    if (error) return Response.json({ error: isMissingSchema(error) ? LEARNING_LOOP_MIGRATION_HINT : error.message }, { status: 500 });
    return Response.json({ learning: data });
  }

  if (body.action === "retire") {
    if (!body.id) return Response.json({ error: "id is required" }, { status: 400 });
    const { data, error } = await admin
      .from("brand_learnings")
      .update({ status: "retired", updated_at: new Date().toISOString() })
      .eq("id", body.id)
      .eq("org_id", orgId)
      .select("id");
    if (error) return Response.json({ error: error.message }, { status: 500 });
    if (!data?.length) return Response.json({ error: "Lesson not found" }, { status: 404 });
    return Response.json({ retired: body.id });
  }

  return Response.json({ error: "action must be refresh, add or retire" }, { status: 400 });
}
