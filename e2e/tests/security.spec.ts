import { createHmac } from "crypto";
import { existsSync, readFileSync } from "fs";
import { join } from "path";
import { test, expect } from "@playwright/test";
import { safeRedirectUrl } from "../../src/lib/auth/safeNext";
import { appUrl, publicOrigin } from "../../src/lib/http/publicUrl";
import { createOAuthState, parseOAuthState } from "../../src/lib/social/oauthState";
import { normalizeWebsiteUrl, isPublicIp } from "../../src/lib/web/safeFetch";
import { notesOf, verifyOrderPayment, verifySubscriptionPayment, verifyWebhookSignature } from "../../src/lib/billing/razorpay";
import { PAID_PLANS } from "../../src/lib/billing/catalog";
import { endSubscription, fulfilCreditPack, fulfilSubscription } from "../../src/lib/billing/fulfil";

// Pre-launch security regressions. Nothing here signs in or writes data:
// the HTTP checks are unauthenticated or deliberately invalid requests.

test.describe("unit: redirect after sign-in stays on this site", () => {
  const origin = "https://app.example";
  for (const evil of ["//evil.com", "/\\evil.com", "/\t/evil.com", "/\n/evil.com", "https://evil.com", "@evil.com"]) {
    test(`rejects ${JSON.stringify(evil)}`, () => {
      expect(safeRedirectUrl(evil, origin).origin).toBe(origin);
    });
  }
  test("keeps a normal path", () => {
    expect(safeRedirectUrl("/settings?tab=team", origin).toString()).toBe(`${origin}/settings?tab=team`);
  });
  test("falls back to the dashboard", () => {
    expect(safeRedirectUrl(null, origin).pathname).toBe("/dashboard");
  });
});

test.describe("unit: redirects use the public address, not Render's internal one", () => {
  // On Render a route handler sees request.url as https://localhost:10000/…
  const internal = new Request("https://localhost:10000/auth/callback?code=x");
  let saved: string | undefined;
  test.beforeAll(() => {
    saved = process.env.NEXT_PUBLIC_APP_URL;
  });
  test.afterAll(() => {
    if (saved === undefined) delete process.env.NEXT_PUBLIC_APP_URL;
    else process.env.NEXT_PUBLIC_APP_URL = saved;
  });
  test("uses NEXT_PUBLIC_APP_URL", () => {
    process.env.NEXT_PUBLIC_APP_URL = "https://creator-ai-studio-4hkh.onrender.com/";
    expect(publicOrigin(internal)).toBe("https://creator-ai-studio-4hkh.onrender.com");
    expect(appUrl("/social-accounts?error=invalid_state", internal).toString()).toBe(
      "https://creator-ai-studio-4hkh.onrender.com/social-accounts?error=invalid_state",
    );
  });
  test("sign-in redirect stays on the public site", () => {
    process.env.NEXT_PUBLIC_APP_URL = "https://creator-ai-studio-4hkh.onrender.com";
    const origin = publicOrigin(internal);
    expect(safeRedirectUrl("/auth/reset-password", origin).toString()).toBe(
      "https://creator-ai-studio-4hkh.onrender.com/auth/reset-password",
    );
  });
  test("falls back to the request when the setting is missing or malformed", () => {
    delete process.env.NEXT_PUBLIC_APP_URL;
    expect(publicOrigin(internal)).toBe("https://localhost:10000");
    process.env.NEXT_PUBLIC_APP_URL = "not a url";
    expect(publicOrigin(internal)).toBe("https://localhost:10000");
  });
});

test.describe("unit: OAuth state can't be edited or replayed", () => {
  test.beforeAll(() => {
    process.env.OAUTH_STATE_SECRET = "test-secret-for-unit-tests";
  });
  const T0 = Date.parse("2026-12-21T10:00:00Z");
  const reSign = (state: string, edit: (p: Record<string, unknown>) => void) => {
    const [payload, sig] = state.split(".");
    const p = JSON.parse(Buffer.from(payload, "base64url").toString());
    edit(p);
    return `${Buffer.from(JSON.stringify(p)).toString("base64url")}.${sig}`;
  };
  test("round-trips with its flow, user and time", () => {
    const { state, nonce } = createOAuthState("org-a", "analytics", "user-1", T0);
    expect(parseOAuthState(state, T0 + 60_000)).toEqual({ orgId: "org-a", nonce, flow: "analytics", userId: "user-1", issuedAt: T0 });
  });
  test("rejects a state whose orgId, flow or user was changed", () => {
    const { state } = createOAuthState("org-a", "google_ads", "user-1", T0);
    expect(parseOAuthState(reSign(state, (p) => (p.orgId = "org-b")), T0)).toBeNull();
    expect(parseOAuthState(reSign(state, (p) => (p.flow = "gbp")), T0)).toBeNull();
    expect(parseOAuthState(reSign(state, (p) => (p.uid = "user-2")), T0)).toBeNull();
  });
  test("expires after 15 minutes, so a kept state can't be replayed later", () => {
    const { state } = createOAuthState("org-a", "meta", "user-1", T0);
    expect(parseOAuthState(state, T0 + 14 * 60_000)).not.toBeNull();
    expect(parseOAuthState(state, T0 + 16 * 60_000)).toBeNull();
    expect(parseOAuthState(state, T0 + 30 * 86_400_000)).toBeNull();
  });
  test("rejects the old formats: unsigned, and signed without flow, user or time", () => {
    const unsigned = Buffer.from(JSON.stringify({ orgId: "org-b", nonce: "n" })).toString("base64url");
    expect(parseOAuthState(unsigned)).toBeNull();
    const oldPayload = Buffer.from(JSON.stringify({ orgId: "org-a", nonce: "n" })).toString("base64url");
    const oldSigned = `${oldPayload}.${createHmac("sha256", "test-secret-for-unit-tests").update(`oauth-state:${oldPayload}`).digest("base64url")}`;
    expect(parseOAuthState(oldSigned)).toBeNull();
  });
});

test.describe("unit: server-side fetches can't reach private networks", () => {
  for (const bad of ["http://localhost", "http://127.0.0.1", "http://169.254.169.254/latest/meta-data", "http://10.0.0.5", "http://192.168.1.1", "http://[::1]", "http://user:pass@example.com", "ftp://example.com", "http://example.com:8080", "http://intranet"]) {
    test(`rejects ${bad}`, () => {
      expect(() => normalizeWebsiteUrl(bad)).toThrow();
    });
  }
  test("accepts a public site", () => {
    expect(normalizeWebsiteUrl("example.com").toString()).toBe("https://example.com/");
  });
  test("classifies IPs", () => {
    expect(isPublicIp("8.8.8.8")).toBe(true);
    expect(isPublicIp("172.16.0.1")).toBe(false);
    expect(isPublicIp("::ffff:127.0.0.1")).toBe(false);
  });
});

test.describe("unit: Razorpay signatures", () => {
  test.beforeAll(() => {
    process.env.RAZORPAY_KEY_SECRET = "unit_key_secret";
    process.env.RAZORPAY_WEBHOOK_SECRET = "unit_webhook_secret";
  });
  const hmac = (msg: string, key: string) => createHmac("sha256", key).update(msg).digest("hex");

  test("order payments: hmac(order_id|payment_id)", () => {
    expect(verifyOrderPayment("order_A", "pay_B", hmac("order_A|pay_B", "unit_key_secret"))).toBe(true);
    expect(verifyOrderPayment("order_A", "pay_B", hmac("pay_B|order_A", "unit_key_secret"))).toBe(false);
    expect(verifyOrderPayment("order_OTHER", "pay_B", hmac("order_A|pay_B", "unit_key_secret"))).toBe(false);
  });
  test("subscription payments: hmac(payment_id|subscription_id)", () => {
    expect(verifySubscriptionPayment("pay_B", "sub_C", hmac("pay_B|sub_C", "unit_key_secret"))).toBe(true);
    expect(verifySubscriptionPayment("pay_B", "sub_C", hmac("sub_C|pay_B", "unit_key_secret"))).toBe(false);
  });
  test("webhooks: hmac of the raw body with the webhook secret", () => {
    const body = '{"event":"order.paid"}';
    expect(verifyWebhookSignature(body, hmac(body, "unit_webhook_secret"))).toBe(true);
    expect(verifyWebhookSignature(body, hmac(body, "unit_key_secret"))).toBe(false);
    expect(verifyWebhookSignature(body + " ", hmac(body, "unit_webhook_secret"))).toBe(false);
    expect(verifyWebhookSignature(body, undefined)).toBe(false);
  });
  test("empty notes arrive as [] and are treated as none", () => {
    expect(notesOf({ notes: [] })).toEqual({});
    expect(notesOf({ notes: { userId: "u" } })).toEqual({ userId: "u" });
  });
  test("plan prices match the landing page (₹999 / ₹1,999 / ₹3,999)", () => {
    expect([PAID_PLANS.apprentice.priceInr, PAID_PLANS.artisan.priceInr, PAID_PLANS.maestro.priceInr]).toEqual([999, 1999, 3999]);
  });
});

/** In-memory stand-in for the service-role client: just what lib/billing/fulfil touches. */
function fakeAdmin() {
  const events = new Set<string>();
  const credits: Record<string, number> = {};
  const profiles: Record<string, { plan: string; razorpay_subscription_id: string | null }> = {
    u1: { plan: "free", razorpay_subscription_id: null },
    u2: { plan: "artisan", razorpay_subscription_id: "sub_OTHER" },
  };
  let failNextGrant = false;
  const client = {
    from(table: string) {
      if (table === "payment_events") {
        return {
          insert: async (row: { event_key: string }) => {
            if (events.has(row.event_key)) return { error: { code: "23505" } };
            events.add(row.event_key);
            return { error: null };
          },
          delete: () => ({ eq: async (_col: string, key: string) => (events.delete(key), { error: null }) }),
        };
      }
      if (table === "credit_transactions") return { insert: async () => ({ error: null }) };
      return {
        update: (patch: Partial<{ plan: string; razorpay_subscription_id: string | null }>) => ({
          eq: async (col: "id" | "razorpay_subscription_id", value: string) => {
            for (const [id, p] of Object.entries(profiles)) {
              if ((col === "id" ? id : p.razorpay_subscription_id) === value) Object.assign(p, patch);
            }
            return { error: null };
          },
        }),
      };
    },
    async rpc(_fn: string, args: { p_user_id: string; p_amount: number }) {
      if (failNextGrant) {
        failNextGrant = false;
        return { data: null, error: new Error("db down") };
      }
      credits[args.p_user_id] = (credits[args.p_user_id] ?? 0) + args.p_amount;
      return { data: [{ success: true, credits_after: credits[args.p_user_id] }], error: null };
    },
  };
  return { admin: client as unknown as Parameters<typeof fulfilCreditPack>[0], events, credits, profiles, failNext: () => (failNextGrant = true) };
}

test.describe("unit: payment grants happen exactly once", () => {
  test.beforeAll(() => {
    process.env.RAZORPAY_ARTISAN_PLAN_ID = "plan_ART";
  });
  const paidOrder = { id: "order_1", amount: 39900, amount_paid: 39900, currency: "INR", status: "paid" as const, notes: { userId: "u1", kind: "credit_pack", packId: "pack-1k", credits: "1000" } };
  const sub = (paid_count: number, status: "active" | "authenticated" = "active") => ({ id: "sub_1", plan_id: "plan_ART", status, paid_count, notes: { userId: "u1", plan: "artisan" } });

  test("a credit pack is credited once, however often it's reported", async () => {
    const f = fakeAdmin();
    expect(await fulfilCreditPack(f.admin, paidOrder)).toBe("granted");
    expect(await fulfilCreditPack(f.admin, paidOrder)).toBe("already_granted");
    expect(f.credits.u1).toBe(1000);
  });
  test("an unpaid or foreign order grants nothing", async () => {
    const f = fakeAdmin();
    expect(await fulfilCreditPack(f.admin, { ...paidOrder, status: "attempted" })).toBe("pending");
    expect(await fulfilCreditPack(f.admin, { ...paidOrder, notes: [] })).toBe("ignored");
    expect(f.credits.u1).toBeUndefined();
  });
  test("a failed grant can be retried", async () => {
    const f = fakeAdmin();
    f.failNext();
    await expect(fulfilCreditPack(f.admin, paidOrder)).rejects.toBeTruthy();
    expect(await fulfilCreditPack(f.admin, paidOrder)).toBe("granted");
    expect(f.credits.u1).toBe(1000);
  });
  test("each subscription month is credited once and sets the plan", async () => {
    const f = fakeAdmin();
    expect(await fulfilSubscription(f.admin, sub(1))).toBe("granted"); // Checkout callback
    expect(await fulfilSubscription(f.admin, sub(1))).toBe("already_granted"); // webhook, same month
    expect(f.profiles.u1).toEqual({ plan: "artisan", razorpay_subscription_id: "sub_1" });
    expect(await fulfilSubscription(f.admin, sub(2))).toBe("granted"); // next month's charge
    expect(f.credits.u1).toBe(PAID_PLANS.artisan.credits * 2);
  });
  test("nothing is granted before the first charge", async () => {
    const f = fakeAdmin();
    expect(await fulfilSubscription(f.admin, sub(0, "authenticated"))).toBe("pending");
    expect(f.credits.u1).toBeUndefined();
    expect(f.profiles.u1.plan).toBe("free");
  });
  test("ending a subscription only downgrades its own user", async () => {
    const f = fakeAdmin();
    await fulfilSubscription(f.admin, sub(1));
    await endSubscription(f.admin, { ...sub(1), status: "cancelled" as never });
    expect(f.profiles.u1).toEqual({ plan: "free", razorpay_subscription_id: null });
    expect(f.profiles.u2.plan).toBe("artisan");
  });
});

test.describe("http: unauthenticated access is refused", () => {
  test("dashboard redirects to sign-in", async ({ page }) => {
    await page.goto("/dashboard");
    await expect(page).toHaveURL(/\/auth\/login/);
  });

  for (const [callback, back] of [["google", "/social-accounts"], ["meta", "/social-accounts"], ["linkedin", "/social-accounts"], ["gbp", "/business-profile"]] as const) {
    test(`${callback} account-connect callback saves nothing for a forged or replayed state`, async ({ request }) => {
      const forged = `${Buffer.from(JSON.stringify({ orgId: "00000000-0000-0000-0000-000000000000", nonce: "n", flow: callback === "google" ? "google_ads" : callback, uid: "u", iat: Date.now() })).toString("base64url")}.bad-signature`;
      const res = await request.get(`/api/social/callback/${callback}?code=x&state=${encodeURIComponent(forged)}`, { headers: { cookie: "oauth_nonce=n" }, maxRedirects: 0 });
      expect(res.status()).toBe(307);
      expect(res.headers()["location"]).toContain(`${back}?error=invalid_state`);
    });
  }

  test("auth callback with a bad code never leaves the site", async ({ request }) => {
    const res = await request.get("/auth/callback?code=invalid&next=//evil.com", { maxRedirects: 0 });
    expect(res.status()).toBe(307);
    expect(res.headers()["location"]).toContain("/auth/login?error=auth");
  });

  for (const path of ["/api/cron/gbp", "/api/cron/daily-performance", "/api/social/publish-scheduled"]) {
    test(`${path} needs the cron secret`, async ({ request }) => {
      expect((await request.get(path)).status()).toBe(401);
      expect((await request.get(path, { headers: { "x-cron-secret": "wrong" } })).status()).toBe(401);
    });
  }

  test("WhatsApp webhook rejects unsigned and wrongly signed posts", async ({ request }) => {
    const body = JSON.stringify({ entry: [] });
    const unsigned = await request.post("/api/webhooks/whatsapp", { data: body, headers: { "content-type": "application/json" } });
    expect(unsigned.status()).toBe(401);
    const wrongSig = `sha256=${createHmac("sha256", "not-the-secret").update(body).digest("hex")}`;
    const forged = await request.post("/api/webhooks/whatsapp", { data: body, headers: { "content-type": "application/json", "x-hub-signature-256": wrongSig } });
    expect(forged.status()).toBe(401);
  });

  test("Razorpay webhook rejects unsigned and wrongly signed events", async ({ request }) => {
    const body = JSON.stringify({ event: "order.paid", payload: {} });
    const unsigned = await request.post("/api/webhooks/razorpay", { data: body, headers: { "content-type": "application/json" } });
    expect(unsigned.status()).toBe(400);
    const wrong = createHmac("sha256", "not-the-secret").update(body).digest("hex");
    const forged = await request.post("/api/webhooks/razorpay", { data: body, headers: { "content-type": "application/json", "x-razorpay-signature": wrong } });
    expect(forged.status()).toBe(400);
  });

  for (const [path, data] of [
    ["/api/billing/checkout", { packId: "pack-1k" }],
    ["/api/billing/verify", { razorpay_payment_id: "pay_TEST", razorpay_order_id: "order_TEST", razorpay_signature: "x" }],
    ["/api/billing/cancel", {}],
  ] as const) {
    test(`${path} needs sign-in (or is off until Razorpay keys are set)`, async ({ request }) => {
      const res = await request.post(path, { data });
      expect([401, 503]).toContain(res.status());
    });
  }

  test("the old Stripe webhook is gone", async ({ request }) => {
    expect((await request.post("/api/webhooks/stripe", { data: {} })).status()).toBe(404);
  });

  for (const [method, path] of [
    ["GET", "/api/avatar-studio/options"],
    ["GET", "/api/website?orgId=00000000-0000-4000-8000-000000000000"],
    ["GET", "/api/ads/insights?campaignId=00000000-0000-4000-8000-000000000000"],
    ["GET", "/api/gbp/overview?accountId=00000000-0000-4000-8000-000000000000"],
    ["POST", "/api/content-posts/00000000-0000-4000-8000-000000000000/approve"],
  ] as const) {
    test(`${method} ${path} needs sign-in`, async ({ request }) => {
      const res = method === "GET" ? await request.get(path) : await request.post(path, { data: {} });
      expect(res.status()).toBe(401);
    });
  }

  test("the removed session-setting endpoint is gone", async ({ request }) => {
    const res = await request.post("/api/auth/session", { data: { access_token: "x", refresh_token: "y" } });
    expect(res.status()).toBe(404);
  });

  test("OTP send validates the number before sending anything", async ({ request }) => {
    const res = await request.post("/api/auth/otp/send", { data: { phone: "12345" } });
    expect(res.status()).toBe(400);
  });
});

test.describe("http: security headers", () => {
  test("pages can't be framed and don't advertise the stack", async ({ request }) => {
    const res = await request.get("/");
    const h = res.headers();
    expect(h["x-frame-options"]).toBe("DENY");
    expect(h["x-content-type-options"]).toBe("nosniff");
    expect(h["content-security-policy"]).toContain("frame-ancestors 'none'");
    expect(h["strict-transport-security"]).toContain("max-age=");
    expect(h["x-powered-by"]).toBeUndefined();
  });

  test("the browser bundle carries no server secrets", async ({ request, page }) => {
    const sources: string[] = [];
    for (const path of ["/", "/auth/login", "/auth/signup"]) {
      await page.goto(path);
      sources.push(await page.content());
      const scripts = await page.locator("script[src]").evaluateAll((els) => els.map((e) => (e as HTMLScriptElement).src));
      for (const src of scripts) sources.push(await (await request.get(src)).text());
    }
    const all = sources.join("\n");

    for (const marker of ["sk-ant-", "sk_live_", "sk_test_", "whsec_", "GOCSPX-"]) {
      expect(all.includes(marker), `bundle contains ${marker}`).toBe(false);
    }
    // The real values of every server-only variable, when run where .env.local exists.
    // Failures name the variable, never its value.
    const envFile = join(__dirname, "../../.env.local");
    if (existsSync(envFile)) {
      for (const line of readFileSync(envFile, "utf8").split("\n")) {
        const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*"?([^"\n]*)"?\s*$/);
        if (!m || m[1].startsWith("NEXT_PUBLIC_") || m[2].length < 12 || m[2].startsWith("your_")) continue;
        expect(all.includes(m[2]), `browser bundle contains the value of ${m[1]}`).toBe(false);
      }
    }
  });
});
