/**
 * What can be bought, in rupees. The pricing page shows these numbers and the
 * server charges them, so they can't drift apart. No secrets here: this file
 * is imported by the browser too.
 *
 * Plan prices must match the plans created in the Razorpay dashboard
 * (RAZORPAY_*_PLAN_ID): Razorpay charges the plan's own amount.
 */

export type PaidPlanId = "apprentice" | "artisan" | "maestro";

export const PAID_PLANS: Record<PaidPlanId, { name: string; priceInr: number; credits: number }> = {
  apprentice: { name: "Apprentice", priceInr: 999, credits: 8500 },
  artisan: { name: "Artisan", priceInr: 1999, credits: 25000 },
  maestro: { name: "Maestro", priceInr: 3999, credits: 60000 },
};

export interface CreditPack {
  id: string;
  /** What lands in the balance. */
  credits: number;
  /** Display-only bonus %, e.g. 10 → "+10% bonus". */
  bonus: number;
  priceInr: number;
}

export const CREDIT_PACKS: CreditPack[] = [
  { id: "pack-1k", credits: 1000, bonus: 0, priceInr: 399 },
  { id: "pack-5k", credits: 5000, bonus: 10, priceInr: 1599 },
  { id: "pack-15k", credits: 15000, bonus: 20, priceInr: 3999 },
  { id: "pack-50k", credits: 50000, bonus: 30, priceInr: 12499 },
  { id: "pack-growth-10k", credits: 20000, bonus: 25, priceInr: 10000 },
  { id: "pack-perf-25k", credits: 60000, bonus: 35, priceInr: 25000 },
];

export function isPaidPlan(id: unknown): id is PaidPlanId {
  return typeof id === "string" && id in PAID_PLANS;
}

export function findCreditPack(id: unknown): CreditPack | undefined {
  return CREDIT_PACKS.find((p) => p.id === id);
}

export function formatInr(rupees: number): string {
  return `₹${rupees.toLocaleString("en-IN")}`;
}
