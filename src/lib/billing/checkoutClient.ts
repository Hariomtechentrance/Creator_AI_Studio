/**
 * Browser side of Razorpay Checkout. The script is loaded on the first "Buy"
 * click rather than on every page view.
 */

interface RazorpayInstance {
  open(): void;
  on(event: "payment.failed", cb: (resp: { error?: { description?: string } }) => void): void;
}

declare global {
  interface Window {
    Razorpay?: new (options: Record<string, unknown>) => RazorpayInstance;
  }
}

/** What /api/billing/checkout returns. */
export interface CheckoutStart {
  mode: "order" | "subscription";
  keyId: string;
  orderId?: string;
  subscriptionId?: string;
  amount?: number;
  currency?: string;
  description: string;
  prefill: { name: string; email: string };
}

/** What Checkout hands back on success; sent to /api/billing/verify as-is. */
export interface CheckoutSuccess {
  razorpay_payment_id: string;
  razorpay_order_id?: string;
  razorpay_subscription_id?: string;
  razorpay_signature: string;
}

const SCRIPT_URL = "https://checkout.razorpay.com/v1/checkout.js";
let loading: Promise<void> | null = null;

function loadRazorpay(): Promise<void> {
  if (window.Razorpay) return Promise.resolve();
  if (!loading) {
    loading = new Promise((resolve, reject) => {
      const script = document.createElement("script");
      script.src = SCRIPT_URL;
      script.async = true;
      script.onload = () => resolve();
      script.onerror = () => {
        loading = null;
        reject(new Error("Couldn't open the payment window. Check your connection and try again."));
      };
      document.body.appendChild(script);
    });
  }
  return loading;
}

/**
 * Opens Checkout. Resolves with the payment on success, or null if the window
 * was closed without paying. If a payment attempt failed and the person then
 * closed the window, rejects with Razorpay's reason.
 */
export async function openCheckout(start: CheckoutStart): Promise<CheckoutSuccess | null> {
  await loadRazorpay();
  const Razorpay = window.Razorpay;
  if (!Razorpay) throw new Error("Couldn't open the payment window. Please try again.");

  return new Promise((resolve, reject) => {
    let lastFailure: string | null = null;
    const checkout = new Razorpay({
      key: start.keyId,
      ...(start.mode === "order"
        ? { order_id: start.orderId, amount: start.amount, currency: start.currency }
        : { subscription_id: start.subscriptionId }),
      name: process.env.NEXT_PUBLIC_APP_NAME || "CreatorAI Studio",
      description: start.description,
      prefill: start.prefill,
      theme: { color: "#17171c" },
      handler: (resp: CheckoutSuccess) => resolve(resp),
      modal: {
        ondismiss: () => (lastFailure ? reject(new Error(lastFailure)) : resolve(null)),
      },
    });
    // Razorpay keeps its window open so the person can retry; remember why it failed.
    checkout.on("payment.failed", (resp) => {
      lastFailure = resp.error?.description ?? "The payment didn't go through.";
    });
    checkout.open();
  });
}
