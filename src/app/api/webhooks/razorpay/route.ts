import type { NextRequest } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { endSubscription, fulfilCreditPack, fulfilSubscription } from "@/lib/billing/fulfil";
import { verifyWebhookSignature, type RazorpayOrder, type RazorpaySubscription } from "@/lib/billing/razorpay";

interface RazorpayWebhook {
  event?: string;
  payload?: {
    order?: { entity?: RazorpayOrder };
    subscription?: { entity?: RazorpaySubscription };
  };
}

/**
 * Razorpay → us. Set up in Razorpay Dashboard → Webhooks with
 * RAZORPAY_WEBHOOK_SECRET and the events below. Deliveries can repeat and
 * arrive out of order; every grant is idempotent (see lib/billing/fulfil).
 * A 5xx makes Razorpay retry, so failures are reported, not swallowed.
 */
export async function POST(request: NextRequest) {
  const rawBody = await request.text();
  if (!verifyWebhookSignature(rawBody, request.headers.get("x-razorpay-signature"))) {
    return Response.json({ error: "Invalid signature" }, { status: 400 });
  }

  let event: RazorpayWebhook;
  try {
    event = JSON.parse(rawBody);
  } catch {
    return Response.json({ error: "Invalid body" }, { status: 400 });
  }

  const admin = createAdminClient();
  const order = event.payload?.order?.entity;
  const subscription = event.payload?.subscription?.entity;

  try {
    switch (event.event) {
      case "order.paid":
        if (order) await fulfilCreditPack(admin, order);
        break;
      case "subscription.activated":
      case "subscription.charged":
        if (subscription) await fulfilSubscription(admin, subscription);
        break;
      case "subscription.cancelled":
      case "subscription.completed":
      case "subscription.halted":
        if (subscription) await endSubscription(admin, subscription);
        break;
    }
  } catch (err) {
    console.error("razorpay webhook failed", event.event, err);
    return Response.json({ error: "webhook_handler_failed" }, { status: 500 });
  }

  return Response.json({ received: true });
}
