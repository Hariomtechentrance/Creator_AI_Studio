import { after, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { sendMetaConversionEvent } from "@/lib/social/metaConversions";
import { SALES_QUALIFIED_STATUSES } from "@/lib/leads/status";
import { parseTrackingData } from "@/lib/leads/attribution";
import type { Json, LeadStatus } from "@/types/database";

const VALID_STATUSES: LeadStatus[] = ["new", "contacted", "qualified", "interested", "warm", "hot", "negotiation", "converted", "lost"];

/**
 * Status changes go through the server (not straight from the browser) so
 * they can report what happened to the lead back to Meta: "QualifiedLead"
 * when the team confirms a real prospect, "Purchase" when it converts. That's
 * the only way Meta learns which form-fills were actually worth something.
 */
export async function POST(request: NextRequest) {
  let body: { leadId?: string; status?: LeadStatus };
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "Invalid request body" }, { status: 400 });
  }
  const { leadId, status } = body;
  if (!leadId || !status || !VALID_STATUSES.includes(status)) {
    return Response.json({ error: "leadId and a valid status are required" }, { status: 400 });
  }

  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return Response.json({ error: "Sign in required" }, { status: 401 });

  // RLS limits this to leads in organizations the user belongs to.
  const { data: lead } = await supabase.from("leads").select("*").eq("id", leadId).maybeSingle();
  if (!lead) return Response.json({ error: "Lead not found" }, { status: 404 });

  const { data: updated, error } = await supabase
    .from("leads")
    .update({ status, ...(status === "converted" ? { converted_at: new Date().toISOString() } : {}) })
    .eq("id", leadId)
    .select("*")
    .single();
  if (error || !updated) return Response.json({ error: error?.message ?? "Couldn't update the lead" }, { status: 500 });

  // Only for leads that came through a landing page — those were already
  // reported to Meta at submission, so this is a follow-up on the same person.
  const tracking = parseTrackingData(updated.utm_data);
  const alreadySent = new Set(tracking.meta_events_sent ?? []);
  const events: Array<{ name: string; customData?: Record<string, unknown> }> = [];
  if (tracking.landing_page) {
    if (SALES_QUALIFIED_STATUSES.includes(status) && !alreadySent.has("QualifiedLead")) events.push({ name: "QualifiedLead" });
    if (status === "converted" && !alreadySent.has("Purchase")) {
      events.push({ name: "Purchase", customData: { currency: "INR", value: Number(updated.converted_value ?? updated.estimated_value ?? 0) } });
    }
  }

  if (events.length) {
    const { data: org } = await supabase.from("organizations").select("meta_pixel_id").eq("id", updated.org_id).single();
    const { data: accounts } = await createAdminClient()
      .from("social_accounts")
      .select("access_token")
      .eq("org_id", updated.org_id)
      .eq("platform", "meta_ads")
      .eq("is_active", true)
      .limit(1);
    const pixelId = org?.meta_pixel_id;
    const accessToken = accounts?.[0]?.access_token;

    if (pixelId && accessToken) {
      after(async () => {
        const sent: string[] = [];
        for (const event of events) {
          const result = await sendMetaConversionEvent({
            pixelId,
            accessToken,
            eventName: event.name,
            // Deterministic, so a retry of the same event is de-duplicated by Meta.
            eventId: `${event.name}:${updated.id}`,
            actionSource: "system_generated",
            user: {
              email: updated.email,
              phone: updated.phone,
              name: updated.name,
              city: updated.location,
              countryCode: "in",
              externalId: updated.id,
              fbc: tracking.fbc ?? null,
              fbp: tracking.fbp ?? null,
            },
            customData: event.customData,
          });
          if (result.success) sent.push(event.name);
        }
        if (sent.length) {
          const nextTracking = { ...tracking, meta_events_sent: Array.from(new Set([...alreadySent, ...sent])) };
          await supabase.from("leads").update({ utm_data: nextTracking as unknown as Json }).eq("id", updated.id);
        }
      });
    }
  }

  return Response.json({ success: true, lead: updated });
}
