import { randomBytes } from "crypto";
import type { NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { PAID_PLANS, findCreditPack, formatInr, isPaidPlan } from "@/lib/billing/catalog";
import { RazorpayError, createOrder, createSubscription, isRazorpayConfigured, razorpayKeyId, razorpayPlanId } from "@/lib/billing/razorpay";

/**
 * Starts a Razorpay payment. Returns what the browser's Checkout needs; the
 * amount and what it buys are decided here and stored in Razorpay (order or
 * subscription notes), never taken from the browser.
 */
export async function POST(request: NextRequest) {
  if (!(process.env.NEXT_PUBLIC_SUPABASE_URL ?? "").startsWith("http")) {
    return Response.json({ error: "Sign in to upgrade your plan" }, { status: 400 });
  }
  if (!isRazorpayConfigured()) {
    return Response.json({ error: "Payments aren't switched on yet. Please try again soon." }, { status: 503 });
  }

  let body: { planId?: unknown; packId?: unknown };
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "Invalid request body" }, { status: 400 });
  }
  if (!body.planId && !body.packId) {
    return Response.json({ error: "planId or packId is required" }, { status: 400 });
  }

  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return Response.json({ error: "Sign in required" }, { status: 401 });

  const admin = createAdminClient();
  const { data: profile } = await admin.from("profiles").select("email, full_name, plan, razorpay_subscription_id").eq("id", user.id).single();
  if (!profile) return Response.json({ error: "Profile not found" }, { status: 404 });
  const prefill = { name: profile.full_name ?? "", email: profile.email ?? user.email ?? "" };

  try {
    if (body.packId) {
      const pack = findCreditPack(body.packId);
      if (!pack) return Response.json({ error: "Unknown credit pack" }, { status: 400 });
      const order = await createOrder({
        amountPaise: pack.priceInr * 100,
        // Max 40 chars, unique per order.
        receipt: `pk_${user.id.slice(0, 8)}_${Date.now().toString(36)}_${randomBytes(3).toString("hex")}`,
        notes: { userId: user.id, kind: "credit_pack", packId: pack.id, credits: String(pack.credits) },
      });
      return Response.json({
        mode: "order",
        keyId: razorpayKeyId(),
        orderId: order.id,
        amount: order.amount,
        currency: order.currency,
        description: `${pack.credits.toLocaleString("en-IN")} credits`,
        prefill,
      });
    }

    if (!isPaidPlan(body.planId)) return Response.json({ error: "Unknown plan" }, { status: 400 });
    const plan = body.planId;
    if (profile.razorpay_subscription_id && profile.plan !== "free") {
      const current = isPaidPlan(profile.plan) ? PAID_PLANS[profile.plan].name : profile.plan;
      return Response.json(
        { error: `You're on the ${current} plan. To switch, cancel it first (it stays active until the end of the month), then pick the new plan.` },
        { status: 409 },
      );
    }
    const razorpayPlan = razorpayPlanId(plan);
    if (!razorpayPlan) return Response.json({ error: "This plan isn't available yet. Please try again soon." }, { status: 503 });

    const subscription = await createSubscription({ planId: razorpayPlan, notes: { userId: user.id, plan } });
    return Response.json({
      mode: "subscription",
      keyId: razorpayKeyId(),
      subscriptionId: subscription.id,
      description: `${PAID_PLANS[plan].name} plan, ${formatInr(PAID_PLANS[plan].priceInr)}/month`,
      prefill,
    });
  } catch (err) {
    console.error("razorpay checkout failed", err);
    const message = err instanceof RazorpayError ? err.message : "Couldn't start the payment. Please try again.";
    return Response.json({ error: message }, { status: 502 });
  }
}
