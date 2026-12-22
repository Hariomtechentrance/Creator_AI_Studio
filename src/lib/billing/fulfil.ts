import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/types/database";
import { addCredits } from "@/lib/credits";
import { PAID_PLANS, isPaidPlan } from "@/lib/billing/catalog";
import { notesOf, planForRazorpayPlanId, type RazorpayOrder, type RazorpaySubscription } from "@/lib/billing/razorpay";

/**
 * Granting what was paid for. Both the browser (right after Checkout, via
 * /api/billing/verify) and Razorpay's webhook call these, in either order and
 * possibly more than once. A row in payment_events claims each grant first,
 * so a payment is only ever credited once.
 */

type Admin = SupabaseClient<Database>;
export type FulfilResult = "granted" | "already_granted" | "pending" | "ignored";

/** True if this caller now owns the grant; false if it was already done. */
async function claim(admin: Admin, key: string, kind: string): Promise<boolean> {
  const { error } = await admin.from("payment_events").insert({ event_key: key, kind });
  if (!error) return true;
  if (error.code === "23505") return false; // unique violation: granted before
  throw error;
}

/** Undo a claim whose grant failed, so a retry (webhook redelivery) can try again. */
async function release(admin: Admin, key: string): Promise<void> {
  await admin.from("payment_events").delete().eq("event_key", key);
}

/** A one-time credit pack, from its paid order. The notes were set by our server when the order was created. */
export async function fulfilCreditPack(admin: Admin, order: RazorpayOrder): Promise<FulfilResult> {
  const notes = notesOf(order);
  const credits = Number(notes.credits);
  if (notes.kind !== "credit_pack" || !notes.userId || !Number.isInteger(credits) || credits <= 0) return "ignored";
  if (order.status !== "paid") return "pending";

  const key = `rzp:order:${order.id}`;
  if (!(await claim(admin, key, "credit_pack"))) return "already_granted";
  try {
    await addCredits(admin, notes.userId, credits);
    await admin.from("credit_transactions").insert({
      user_id: notes.userId,
      amount: credits,
      type: "purchased",
      description: `Bought ${credits.toLocaleString("en-IN")} credit pack`,
    });
  } catch (err) {
    await release(admin, key);
    throw err;
  }
  return "granted";
}

/**
 * A subscription that is live or was just charged: puts the user on the plan
 * and adds that month's credits. Keyed by billing cycle (paid_count), so the
 * Checkout callback and the subscription.charged webhook for the same month
 * can't both add credits.
 */
export async function fulfilSubscription(admin: Admin, sub: RazorpaySubscription): Promise<FulfilResult> {
  const notes = notesOf(sub);
  const plan = planForRazorpayPlanId(sub.plan_id) ?? (isPaidPlan(notes.plan) ? notes.plan : undefined);
  if (!notes.userId || !plan) return "ignored";
  if (sub.status !== "active" && !(sub.paid_count > 0)) return "pending";

  const { error } = await admin.from("profiles").update({ plan, razorpay_subscription_id: sub.id }).eq("id", notes.userId);
  if (error) throw error;
  if (!(sub.paid_count > 0)) return "pending";

  const key = `rzp:sub:${sub.id}:${sub.paid_count}`;
  if (!(await claim(admin, key, "plan_cycle"))) return "already_granted";
  try {
    const { credits, name } = PAID_PLANS[plan];
    await addCredits(admin, notes.userId, credits);
    await admin.from("credit_transactions").insert({
      user_id: notes.userId,
      amount: credits,
      type: "purchased",
      description: `${name} plan, month ${sub.paid_count}`,
    });
  } catch (err) {
    await release(admin, key);
    throw err;
  }
  return "granted";
}

/** Cancelled, completed or halted (payments stopped): back to free, only if this is still the user's subscription. */
export async function endSubscription(admin: Admin, sub: RazorpaySubscription): Promise<void> {
  const { error } = await admin.from("profiles").update({ plan: "free", razorpay_subscription_id: null }).eq("razorpay_subscription_id", sub.id);
  if (error) throw error;
}
