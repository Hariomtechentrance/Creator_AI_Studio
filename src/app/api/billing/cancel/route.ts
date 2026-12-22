import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { endSubscription } from "@/lib/billing/fulfil";
import { RazorpayError, cancelSubscription, isRazorpayConfigured } from "@/lib/billing/razorpay";

/**
 * Cancels the signed-in user's plan. It stays active until the end of the
 * month already paid for; Razorpay then sends subscription.cancelled and the
 * webhook moves the user back to free. Before the first charge there is no
 * paid period, so it's cancelled straight away.
 */
export async function POST() {
  if (!isRazorpayConfigured()) return Response.json({ error: "Payments aren't switched on yet" }, { status: 503 });

  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return Response.json({ error: "Sign in required" }, { status: 401 });

  const admin = createAdminClient();
  const { data: profile } = await admin.from("profiles").select("razorpay_subscription_id").eq("id", user.id).single();
  const subscriptionId = profile?.razorpay_subscription_id;
  if (!subscriptionId) return Response.json({ error: "You don't have a paid plan to cancel." }, { status: 400 });

  try {
    await cancelSubscription(subscriptionId, true);
    return Response.json({ ok: true, message: "Your plan is cancelled. It stays active until the end of the month you've paid for." });
  } catch (err) {
    if (!(err instanceof RazorpayError) || err.status >= 500) {
      console.error("razorpay cancel failed", err);
      return Response.json({ error: "Couldn't cancel right now. Please try again." }, { status: 502 });
    }
    // Razorpay refuses an end-of-cycle cancel when no cycle has been paid (or it's the last one).
    try {
      const sub = await cancelSubscription(subscriptionId, false);
      await endSubscription(admin, sub);
      return Response.json({ ok: true, message: "Your plan is cancelled." });
    } catch (again) {
      console.error("razorpay cancel failed", again);
      const message = again instanceof RazorpayError ? again.message : "Couldn't cancel right now. Please try again.";
      return Response.json({ error: message }, { status: 502 });
    }
  }
}
