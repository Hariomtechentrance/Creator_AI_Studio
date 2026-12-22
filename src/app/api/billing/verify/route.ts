import type { NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { fulfilCreditPack, fulfilSubscription } from "@/lib/billing/fulfil";
import {
  ORDER_ID,
  PAYMENT_ID,
  SUBSCRIPTION_ID,
  fetchOrder,
  fetchSubscription,
  isRazorpayConfigured,
  notesOf,
  verifyOrderPayment,
  verifySubscriptionPayment,
} from "@/lib/billing/razorpay";

/**
 * Called by the pricing page with what Razorpay Checkout returned, so credits
 * show up straight away instead of waiting for the webhook. The signature
 * proves Razorpay issued this payment for this order/subscription; the
 * order/subscription is then re-read from Razorpay and must belong to the
 * signed-in user. The webhook grants the same thing if this never arrives.
 */
export async function POST(request: NextRequest) {
  if (!isRazorpayConfigured()) return Response.json({ error: "Payments aren't switched on yet" }, { status: 503 });

  let body: { razorpay_payment_id?: unknown; razorpay_order_id?: unknown; razorpay_subscription_id?: unknown; razorpay_signature?: unknown };
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "Invalid request body" }, { status: 400 });
  }

  const paymentId = typeof body.razorpay_payment_id === "string" ? body.razorpay_payment_id : "";
  const orderId = typeof body.razorpay_order_id === "string" ? body.razorpay_order_id : "";
  const subscriptionId = typeof body.razorpay_subscription_id === "string" ? body.razorpay_subscription_id : "";
  if (!PAYMENT_ID.test(paymentId) || (!ORDER_ID.test(orderId) && !SUBSCRIPTION_ID.test(subscriptionId))) {
    return Response.json({ error: "Missing payment details" }, { status: 400 });
  }

  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return Response.json({ error: "Sign in required" }, { status: 401 });

  const admin = createAdminClient();
  try {
    if (orderId) {
      if (!verifyOrderPayment(orderId, paymentId, body.razorpay_signature)) {
        return Response.json({ error: "Payment couldn't be verified" }, { status: 400 });
      }
      const order = await fetchOrder(orderId);
      if (notesOf(order).userId !== user.id) return Response.json({ error: "This payment belongs to another account" }, { status: 403 });
      const status = await fulfilCreditPack(admin, order);
      return Response.json({ ok: true, status, credits: Number(notesOf(order).credits) || 0 });
    }

    if (!verifySubscriptionPayment(paymentId, subscriptionId, body.razorpay_signature)) {
      return Response.json({ error: "Payment couldn't be verified" }, { status: 400 });
    }
    const subscription = await fetchSubscription(subscriptionId);
    if (notesOf(subscription).userId !== user.id) return Response.json({ error: "This payment belongs to another account" }, { status: 403 });
    const status = await fulfilSubscription(admin, subscription);
    return Response.json({ ok: true, status, plan: notesOf(subscription).plan ?? null });
  } catch (err) {
    console.error("razorpay verify failed", err);
    // The payment went through; the webhook will still grant it.
    return Response.json({ ok: true, status: "pending" });
  }
}
