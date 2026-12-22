import { createHmac, timingSafeEqual } from "crypto";
import type { PaidPlanId } from "@/lib/billing/catalog";

/**
 * Razorpay over its REST API (server only: uses RAZORPAY_KEY_SECRET).
 * Docs: razorpay.com/docs/api — orders for one-time credit packs,
 * subscriptions for the monthly plans.
 */

const API = "https://api.razorpay.com/v1";

const PLAN_ENV: Record<PaidPlanId, string> = {
  apprentice: "RAZORPAY_APPRENTICE_PLAN_ID",
  artisan: "RAZORPAY_ARTISAN_PLAN_ID",
  maestro: "RAZORPAY_MAESTRO_PLAN_ID",
};

function env(name: string): string | undefined {
  const value = process.env[name]?.trim();
  return value && !value.startsWith("your_") ? value : undefined;
}

export function isRazorpayConfigured(): boolean {
  return !!env("RAZORPAY_KEY_ID") && !!env("RAZORPAY_KEY_SECRET");
}

/** The public key id Checkout needs in the browser (rzp_test_… / rzp_live_…). */
export function razorpayKeyId(): string {
  return env("RAZORPAY_KEY_ID") ?? "";
}

/** The Razorpay plan (plan_…) behind one of our plans, if configured. */
export function razorpayPlanId(plan: PaidPlanId): string | undefined {
  return env(PLAN_ENV[plan]);
}

export function planForRazorpayPlanId(razorpayPlan: string | undefined): PaidPlanId | undefined {
  if (!razorpayPlan) return undefined;
  return (Object.keys(PLAN_ENV) as PaidPlanId[]).find((p) => razorpayPlanId(p) === razorpayPlan);
}

export class RazorpayError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
  }
}

async function call<T>(method: "GET" | "POST", path: string, body?: unknown): Promise<T> {
  const auth = Buffer.from(`${env("RAZORPAY_KEY_ID")}:${env("RAZORPAY_KEY_SECRET")}`).toString("base64");
  const res = await fetch(`${API}${path}`, {
    method,
    headers: { authorization: `Basic ${auth}`, "content-type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
    signal: AbortSignal.timeout(20_000),
  });
  const data = (await res.json().catch(() => ({}))) as { error?: { description?: string } };
  if (!res.ok) throw new RazorpayError(data.error?.description ?? `Razorpay request failed (${res.status})`, res.status);
  return data as T;
}

export interface RazorpayOrder {
  id: string;
  amount: number;
  amount_paid: number;
  currency: string;
  status: "created" | "attempted" | "paid";
  notes?: unknown;
}

export interface RazorpaySubscription {
  id: string;
  plan_id: string;
  status: "created" | "authenticated" | "active" | "pending" | "halted" | "cancelled" | "completed" | "expired";
  /** Billing cycles charged so far; the first successful charge makes it 1. */
  paid_count: number;
  current_end?: number | null;
  notes?: unknown;
}

export const ORDER_ID = /^order_[A-Za-z0-9]+$/;
export const PAYMENT_ID = /^pay_[A-Za-z0-9]+$/;
export const SUBSCRIPTION_ID = /^sub_[A-Za-z0-9]+$/;

export function createOrder(input: { amountPaise: number; receipt: string; notes: Record<string, string> }): Promise<RazorpayOrder> {
  return call("POST", "/orders", { amount: input.amountPaise, currency: "INR", receipt: input.receipt, notes: input.notes });
}

export function fetchOrder(orderId: string): Promise<RazorpayOrder> {
  if (!ORDER_ID.test(orderId)) throw new RazorpayError("Invalid order id", 400);
  return call("GET", `/orders/${orderId}`);
}

/**
 * Monthly cycles a subscription runs for before it ends (Razorpay requires a
 * count, and allows at most 10 years of charges). Default 5 years.
 */
function subscriptionCycles(): number {
  const n = Number(process.env.RAZORPAY_SUBSCRIPTION_CYCLES);
  return Number.isInteger(n) && n >= 1 && n <= 120 ? n : 60;
}

export function createSubscription(input: { planId: string; notes: Record<string, string> }): Promise<RazorpaySubscription> {
  return call("POST", "/subscriptions", { plan_id: input.planId, total_count: subscriptionCycles(), customer_notify: 1, notes: input.notes });
}

export function fetchSubscription(subscriptionId: string): Promise<RazorpaySubscription> {
  if (!SUBSCRIPTION_ID.test(subscriptionId)) throw new RazorpayError("Invalid subscription id", 400);
  return call("GET", `/subscriptions/${subscriptionId}`);
}

/** At the end of the paid period by default; Razorpay refuses that before the first charge. */
export function cancelSubscription(subscriptionId: string, atCycleEnd: boolean): Promise<RazorpaySubscription> {
  if (!SUBSCRIPTION_ID.test(subscriptionId)) throw new RazorpayError("Invalid subscription id", 400);
  return call("POST", `/subscriptions/${subscriptionId}/cancel`, { cancel_at_cycle_end: atCycleEnd });
}

/** Razorpay sends `notes` as an object, or `[]` when empty. */
export function notesOf(entity: { notes?: unknown }): Record<string, string> {
  const notes = entity.notes;
  return notes && typeof notes === "object" && !Array.isArray(notes) ? (notes as Record<string, string>) : {};
}

function hmacMatches(message: string, secret: string | undefined, signature: unknown): boolean {
  if (!secret || typeof signature !== "string") return false;
  const expected = Buffer.from(createHmac("sha256", secret).update(message).digest("hex"));
  const given = Buffer.from(signature);
  return given.length === expected.length && timingSafeEqual(given, expected);
}

/** Checkout's handler signature for an order: hmac(order_id|payment_id, key_secret). */
export function verifyOrderPayment(orderId: string, paymentId: string, signature: unknown): boolean {
  return hmacMatches(`${orderId}|${paymentId}`, env("RAZORPAY_KEY_SECRET"), signature);
}

/** Checkout's handler signature for a subscription: hmac(payment_id|subscription_id, key_secret). */
export function verifySubscriptionPayment(paymentId: string, subscriptionId: string, signature: unknown): boolean {
  return hmacMatches(`${paymentId}|${subscriptionId}`, env("RAZORPAY_KEY_SECRET"), signature);
}

/** X-Razorpay-Signature: hmac of the raw body with the webhook secret (set in the Razorpay dashboard). */
export function verifyWebhookSignature(rawBody: string, signature: unknown): boolean {
  return hmacMatches(rawBody, env("RAZORPAY_WEBHOOK_SECRET"), signature);
}
