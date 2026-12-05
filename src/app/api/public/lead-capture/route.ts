import { randomUUID } from "crypto";
import { after, type NextRequest } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { createLead } from "@/lib/supabase/leads";
import { notifyOrgMembers } from "@/lib/supabase/notifications-server";
import { runAutomations } from "@/lib/automations/engine";
import { sendMetaConversionEvent } from "@/lib/social/metaConversions";
import { sendGa4Event, randomGa4ClientId } from "@/lib/analytics/ga4";
import { checkAndIncrement } from "@/lib/rateLimit";
import { normalizeIndianMobile, isObviouslyFakeMobile } from "@/lib/leads/phone";
import { evaluateQualification, parseQualifyingFields, LEAD_TAG_DISQUALIFIED, LEAD_TAG_SPAM } from "@/lib/leads/qualification";
import { sanitizeAttribution, buildFbc, type LeadTrackingData } from "@/lib/leads/attribution";

/** Nobody fills Name + Mobile + City (+ qualifying questions) in under this — below it, it's a script. */
const MIN_FILL_MS = 3000;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

function isSupabaseConfigured(): boolean {
  return (process.env.NEXT_PUBLIC_SUPABASE_URL ?? "").startsWith("http");
}

interface LeadCaptureBody {
  slug?: string;
  name?: string;
  email?: string;
  phone?: string;
  city?: string;
  pageId?: string;
  variant?: "a" | "b";
  ga4ClientId?: string | null;
  customFields?: Record<string, string>;
  /** Honeypot — a field hidden from people; only bots fill it. */
  hp?: string;
  /** How long the visitor had the form open before submitting. Missing means the request didn't come from our form. */
  elapsedMs?: number;
  attribution?: Record<string, string>;
  pageUrl?: string;
}

/**
 * Public, unauthenticated endpoint — the lead form on a published landing
 * page (src/app/lp/[slug]) posts here.
 *
 * Only *qualified* submissions are reported to Meta/GA4 as "Lead". Ad sets
 * optimise toward that event, so every junk form-fill previously counted as
 * a success and taught Meta to find more people like it. Disqualified
 * submissions are reported as a separate custom "FormSubmit" event instead
 * (visible in Events Manager, never optimised for).
 */
export async function POST(request: NextRequest) {
  if (!isSupabaseConfigured()) {
    return Response.json({ error: "Not available yet" }, { status: 400 });
  }

  let body: LeadCaptureBody;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "Invalid request body" }, { status: 400 });
  }

  const { slug, name, email, phone, city, pageId, variant, ga4ClientId, customFields, hp, elapsedMs } = body;
  if (!slug) return Response.json({ error: "This page isn't accepting submissions" }, { status: 404 });

  // Bot traps answer with a normal-looking success, so a bot can't tell it was filtered and adapt.
  if ((typeof hp === "string" && hp.trim()) || typeof elapsedMs !== "number") {
    return Response.json({ success: true, eventId: null, eventName: null });
  }

  const clientIp = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || request.headers.get("x-real-ip") || null;
  const rate = await checkAndIncrement(`lead-capture:${slug}:${clientIp ?? "unknown"}`, { max: 5, windowMs: 10 * 60_000 });
  if (!rate.ok) {
    return Response.json({ error: "Too many submissions from this connection — please try again in a few minutes." }, { status: 429 });
  }

  const trimmedName = name?.trim() ?? "";
  if (trimmedName.length < 2 || !/\p{L}/u.test(trimmedName)) {
    return Response.json({ error: "Please enter your name" }, { status: 400 });
  }
  const normalizedPhone = normalizeIndianMobile(phone);
  if (!normalizedPhone) {
    return Response.json({ error: "Enter a valid 10-digit mobile number" }, { status: 400 });
  }
  if (isObviouslyFakeMobile(normalizedPhone)) {
    return Response.json({ error: "Please enter your real mobile number so we can reach you" }, { status: 400 });
  }
  const validEmail = email?.trim() && EMAIL_RE.test(email.trim()) ? email.trim().toLowerCase() : null;

  const admin = createAdminClient();
  // select("*") — qualifying_fields only exists once migration 018 is applied.
  const { data: page } = await admin.from("landing_pages").select("*").eq("slug", slug).single();
  if (!page || page.status !== "published") {
    return Response.json({ error: "This page isn't accepting submissions" }, { status: 404 });
  }

  const fields = parseQualifyingFields((page as unknown as { qualifying_fields?: unknown }).qualifying_fields);
  const qualification = evaluateQualification(fields, customFields);
  if (qualification.missing.length) {
    return Response.json({ error: `Please answer: ${qualification.missing[0]}` }, { status: 400 });
  }
  if (qualification.invalid.length) {
    return Response.json({ error: `Please pick one of the options for: ${qualification.invalid[0]}` }, { status: 400 });
  }

  const suspectedSpam = elapsedMs < MIN_FILL_MS;
  const qualified = !suspectedSpam && !qualification.disqualifiedBy;

  // Which ad sent this visitor. utm_id carries the real Meta campaign id on
  // every ad this app creates (META_URL_TAGS), so it maps to our campaign row.
  const attribution = sanitizeAttribution(body.attribution);
  const fbc = request.cookies.get("_fbc")?.value || (attribution.fbclid ? buildFbc(attribution.fbclid, Date.now()) : undefined);
  const fbp = request.cookies.get("_fbp")?.value || undefined;
  let sourceCampaignId: string | null = null;
  if (attribution.utm_id && /^\d+$/.test(attribution.utm_id)) {
    const { data: campaign } = await admin
      .from("campaigns")
      .select("id")
      .eq("org_id", page.org_id)
      .eq("performance->>campaign_id", attribution.utm_id)
      .limit(1)
      .maybeSingle();
    sourceCampaignId = campaign?.id ?? null;
  }
  const trackingData: LeadTrackingData = {
    ...attribution,
    ...(fbc ? { fbc } : {}),
    ...(fbp ? { fbp } : {}),
    landing_page: slug,
    ...(variant === "a" || variant === "b" ? { variant } : {}),
  };
  const pageUrl = typeof body.pageUrl === "string" && /^https?:\/\//.test(body.pageUrl) ? body.pageUrl.slice(0, 1000) : null;
  const eventSourceUrl = pageUrl ?? request.headers.get("referer") ?? `${process.env.NEXT_PUBLIC_APP_URL}/lp/${slug}`;

  const tags: string[] = [];
  if (qualification.disqualifiedBy) tags.push(LEAD_TAG_DISQUALIFIED);
  if (suspectedSpam) tags.push(LEAD_TAG_SPAM);

  const { lead, duplicate, error } = await createLead(admin, page.org_id, {
    name: trimmedName,
    email: validEmail,
    phone: normalizedPhone,
    company: qualification.company,
    location: typeof city === "string" ? city.trim().slice(0, 100) || null : null,
    source: "website",
    customFields: qualification.answers,
    sourceCampaignId,
    sourceUrl: pageUrl,
    utmData: trackingData as Record<string, unknown>,
    tags,
    priority: qualified ? "medium" : "low",
    qualification: { answered: qualification.answered, total: qualification.total, disqualifiedBy: qualification.disqualifiedBy },
    suspectedSpam,
  });

  // A repeat submission is not a new lead — no conversion event, so Meta isn't told about it twice.
  if (duplicate) {
    return Response.json({ success: true, duplicate: true, eventId: null, eventName: null, message: "We already have your details — we'll be in touch." });
  }
  if (error || !lead) {
    return Response.json({ error: error ?? "Couldn't submit — try again" }, { status: 500 });
  }

  if (!suspectedSpam && pageId === page.id && (variant === "a" || variant === "b")) {
    await admin.rpc("increment_ab_stat", { p_page_id: page.id, p_variant: variant, p_kind: "conversions" });
  }

  const eventId = randomUUID();
  const eventName = suspectedSpam ? null : qualified ? "Lead" : "FormSubmit";
  const userAgent = request.headers.get("user-agent");

  // After the response: the visitor shouldn't wait on notifications,
  // automations or ad-platform calls, and none of them may fail the submission.
  after(async () => {
    if (qualified) {
      await notifyOrgMembers(page.org_id, {
        type: "new_lead",
        title: `New lead from landing page: ${lead.name || lead.phone || "Unnamed"}`,
        data: { leadId: lead.id },
      }).catch(() => {});
      await runAutomations(admin, page.org_id, "lead_created", lead).catch(() => {});
    }
    if (eventName) {
      await reportConversion(admin, page.org_id, {
        eventName,
        eventId,
        // GA4 doesn't de-duplicate a Measurement Protocol event against the
        // browser's, so the server only sends it when the browser had no GA4
        // cookie (blocked or not loaded); otherwise every lead counts twice.
        sendGa4: qualified && !ga4ClientId,
        ga4Params: { lead_source: "landing_page", landing_page: slug, ...(variant === "a" || variant === "b" ? { form_variant: variant } : {}) },
        eventSourceUrl,
        ga4ClientId: ga4ClientId ?? null,
        user: {
          email: lead.email,
          phone: lead.phone,
          name: lead.name,
          city: lead.location,
          countryCode: "in",
          externalId: lead.id,
          fbc: fbc ?? null,
          fbp: fbp ?? null,
          clientIp,
          userAgent,
        },
      }).catch(() => {});
    }
  });

  // The browser fires the same event with the same eventId, so Meta keeps one of the two.
  return Response.json({ success: true, eventId: eventName ? eventId : null, eventName });
}

async function reportConversion(
  admin: ReturnType<typeof createAdminClient>,
  orgId: string,
  info: {
    eventName: string;
    eventId: string;
    sendGa4: boolean;
    ga4Params: Record<string, string>;
    eventSourceUrl: string;
    ga4ClientId: string | null;
    user: Parameters<typeof sendMetaConversionEvent>[0]["user"];
  },
): Promise<void> {
  const { data: org } = await admin
    .from("organizations")
    .select("meta_pixel_id, ga4_measurement_id, ga4_api_secret")
    .eq("id", orgId)
    .single();
  if (!org) return;

  if (org.meta_pixel_id) {
    const { data: accounts } = await admin
      .from("social_accounts")
      .select("access_token")
      .eq("org_id", orgId)
      .eq("platform", "meta_ads")
      .eq("is_active", true)
      .limit(1);
    const accessToken = accounts?.[0]?.access_token;
    if (accessToken) {
      await sendMetaConversionEvent({
        pixelId: org.meta_pixel_id,
        accessToken,
        eventName: info.eventName,
        eventId: info.eventId,
        actionSource: "website",
        eventSourceUrl: info.eventSourceUrl,
        user: info.user,
      });
    }
  }

  if (info.sendGa4 && org.ga4_measurement_id && org.ga4_api_secret) {
    await sendGa4Event(org.ga4_measurement_id, org.ga4_api_secret, info.ga4ClientId ?? randomGa4ClientId(), "generate_lead", info.ga4Params);
  }
}
