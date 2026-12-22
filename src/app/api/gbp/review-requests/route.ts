import type { NextRequest } from "next/server";
import { requireGbpAccount } from "@/lib/gbp/access";
import { MARKETING_ROLES } from "@/lib/supabase/orgAccess";
import { getSettings } from "@/lib/gbp/service";
import { isEmailConfigured, sendEmail } from "@/lib/messaging/email";
import { ASK_AGAIN_AFTER_DAYS, reviewRequestMessage } from "@/lib/gbp/reviewRequests";

export const maxDuration = 60;

/** Customers (converted leads) and whether they've been asked recently. */
export async function GET(request: NextRequest) {
  const access = await requireGbpAccount(request.nextUrl.searchParams.get("accountId"));
  if (!access.ok) return access.response;
  const { admin, account, orgId } = access;

  const since = new Date(Date.now() - ASK_AGAIN_AFTER_DAYS * 86_400_000).toISOString();
  const [{ data: leads }, { data: asked }, settings] = await Promise.all([
    admin.from("leads").select("id, name, email, phone, updated_at").eq("org_id", orgId).eq("status", "converted").order("updated_at", { ascending: false }).limit(300),
    admin.from("gbp_review_requests").select("lead_id, created_at").eq("social_account_id", account.id).gte("created_at", since),
    getSettings(admin, account),
  ]);
  const lastAsked = new Map((asked ?? []).map((a) => [a.lead_id, a.created_at]));
  return Response.json({
    reviewLink: settings.review_link,
    emailConfigured: isEmailConfigured(),
    customers: (leads ?? []).map((l) => ({ id: l.id, name: l.name, email: l.email, phone: l.phone, askedAt: lastAsked.get(l.id) ?? null })),
  });
}

/** Emails customers the review link, or records WhatsApp messages the owner sent from their phone. */
export async function POST(request: NextRequest) {
  const body = (await request.json().catch(() => ({}))) as { accountId?: string; leadIds?: string[]; channel?: "email" | "whatsapp_link" };
  const access = await requireGbpAccount(body.accountId, MARKETING_ROLES);
  if (!access.ok) return access.response;
  const { admin, account, orgId, userId } = access;

  const channel = body.channel === "whatsapp_link" ? "whatsapp_link" : "email";
  const leadIds = (body.leadIds ?? []).filter((id) => typeof id === "string").slice(0, 100);
  if (leadIds.length === 0) return Response.json({ error: "Pick at least one customer" }, { status: 400 });
  const settings = await getSettings(admin, account);
  if (!settings.review_link) return Response.json({ error: "The review link isn't known yet — open the Overview tab once to load it from Google" }, { status: 400 });
  if (channel === "email" && !isEmailConfigured()) return Response.json({ error: "Email sending isn't set up (RESEND_API_KEY)" }, { status: 400 });

  const since = new Date(Date.now() - ASK_AGAIN_AFTER_DAYS * 86_400_000).toISOString();
  const [{ data: leads }, { data: asked }] = await Promise.all([
    admin.from("leads").select("id, name, email, phone").eq("org_id", orgId).in("id", leadIds),
    admin.from("gbp_review_requests").select("lead_id").eq("social_account_id", account.id).eq("status", "sent").gte("created_at", since).in("lead_id", leadIds),
  ]);
  const alreadyAsked = new Set((asked ?? []).map((a) => a.lead_id));
  const businessName = account.account_name ?? "us";

  const results: Array<{ leadId: string; ok: boolean; error?: string }> = [];
  for (const lead of leads ?? []) {
    if (alreadyAsked.has(lead.id)) {
      results.push({ leadId: lead.id, ok: false, error: `Asked in the last ${ASK_AGAIN_AFTER_DAYS} days` });
      continue;
    }
    const recipient = channel === "email" ? lead.email : lead.phone;
    if (!recipient) {
      results.push({ leadId: lead.id, ok: false, error: channel === "email" ? "No email address" : "No phone number" });
      continue;
    }
    try {
      if (channel === "email") {
        const firstName = (lead.name ?? "").split(" ")[0];
        await sendEmail(recipient, `How was your experience with ${businessName}?`, reviewRequestMessage(firstName, businessName, settings.review_link));
      }
      await admin.from("gbp_review_requests").insert({ org_id: orgId, social_account_id: account.id, lead_id: lead.id, channel, recipient, created_by: userId });
      results.push({ leadId: lead.id, ok: true });
    } catch (err) {
      const message = err instanceof Error ? err.message : "Send failed";
      await admin.from("gbp_review_requests").insert({ org_id: orgId, social_account_id: account.id, lead_id: lead.id, channel, recipient, status: "failed", error: message, created_by: userId });
      results.push({ leadId: lead.id, ok: false, error: message });
    }
  }
  return Response.json({ sent: results.filter((r) => r.ok).length, results });
}
