import { test, expect } from "@playwright/test";
import { formatPhone, normalizePhone, samePhone } from "../../src/lib/auth/phone";
import { authGate } from "../../src/lib/auth/gate";

// Sign-up, sign-in and registration-gate regressions. Nothing here signs in
// or creates an account: HTTP checks are signed-out or deliberately invalid.

test.describe("unit: mobile numbers are cleaned up before any SMS is paid for", () => {
  for (const [input, expected] of [
    ["9876543210", "+919876543210"],
    ["98765 43210", "+919876543210"],
    ["098765-43210", "+919876543210"],
    ["919876543210", "+919876543210"],
    ["+91 98765 43210", "+919876543210"],
    ["0091 9876543210", "+919876543210"],
    ["+1 (415) 555-2671", "+14155552671"],
  ] as const) {
    test(`${JSON.stringify(input)} → ${expected}`, () => {
      expect(normalizePhone(input)).toBe(expected);
    });
  }
  for (const bad of ["", "12345", "+91 12345 67890", "5876543210", "+0123456789", "abc", "+91987654321099"]) {
    test(`rejects ${JSON.stringify(bad)}`, () => {
      expect(normalizePhone(bad)).toBeNull();
    });
  }
  test("formats Supabase's stored form for display", () => {
    expect(formatPhone("919876543210")).toBe("+91 98765 43210");
    expect(formatPhone("14155552671")).toBe("+14155552671");
    expect(formatPhone(null)).toBe("");
  });
  test("compares numbers however they're written", () => {
    expect(samePhone("919876543210", "+919876543210")).toBe(true);
    expect(samePhone("919876543210", "+919876543211")).toBe(false);
    expect(samePhone(null, "+919876543210")).toBe(false);
  });
});

test.describe("unit: who may open what", () => {
  const verified = { phoneConfirmed: true };
  const unverified = { phoneConfirmed: false };

  test("signed out: app pages go to sign-in, auth and public pages open, APIs answer for themselves", () => {
    expect(authGate("/dashboard", null, true)).toEqual({ type: "redirect", to: "/auth/login" });
    expect(authGate("/settings", null, false)).toEqual({ type: "redirect", to: "/auth/login" });
    expect(authGate("/auth/login", null, true)).toEqual({ type: "next" });
    expect(authGate("/auth/signup", null, true)).toEqual({ type: "next" });
    expect(authGate("/auth/callback", null, true)).toEqual({ type: "next" });
    expect(authGate("/auth/verify-phone", null, true)).toEqual({ type: "redirect", to: "/auth/login" });
    expect(authGate("/auth/reset-password", null, true)).toEqual({ type: "redirect", to: "/auth/forgot-password?expired=1" });
    expect(authGate("/", null, true)).toEqual({ type: "next" });
    expect(authGate("/lp/offer", null, true)).toEqual({ type: "next" });
    expect(authGate("/api/ai/chatbot", null, true)).toEqual({ type: "next" });
  });

  test("signed in and registered: auth pages send to the app, links still finish", () => {
    expect(authGate("/auth/login", verified, true)).toEqual({ type: "redirect", to: "/dashboard" });
    expect(authGate("/auth/signup", verified, true)).toEqual({ type: "redirect", to: "/dashboard" });
    expect(authGate("/auth/verify-phone", verified, true)).toEqual({ type: "redirect", to: "/dashboard" });
    expect(authGate("/auth/callback", verified, true)).toEqual({ type: "next" });
    expect(authGate("/auth/reset-password", verified, true)).toEqual({ type: "next" });
    expect(authGate("/dashboard", verified, true)).toEqual({ type: "next" });
    expect(authGate("/api/ai/chatbot", verified, true)).toEqual({ type: "next" });
  });

  test("mobile not verified: kept on the verify step and off the paid APIs", () => {
    expect(authGate("/dashboard", unverified, true)).toEqual({ type: "redirect", to: "/auth/verify-phone" });
    expect(authGate("/auth/login", unverified, true)).toEqual({ type: "redirect", to: "/auth/verify-phone" });
    expect(authGate("/auth/verify-phone", unverified, true)).toEqual({ type: "next" });
    expect(authGate("/auth/reset-password", unverified, true)).toEqual({ type: "next" });
    expect(authGate("/auth/callback", unverified, true)).toEqual({ type: "next" });
    expect(authGate("/", unverified, true)).toEqual({ type: "next" });
    for (const api of ["/api/ai/chatbot", "/api/generate-image", "/api/billing/checkout", "/api/healthcheck"]) {
      expect(authGate(api, unverified, true)).toMatchObject({ type: "deny", status: 403 });
    }
    for (const api of ["/api/auth/phone/send", "/api/auth/phone/verify", "/api/health", "/api/webhooks/razorpay", "/api/cron/gbp", "/api/public/lead-capture"]) {
      expect(authGate(api, unverified, true)).toEqual({ type: "next" });
    }
  });

  test("with the mobile requirement off, nobody is held back", () => {
    expect(authGate("/dashboard", unverified, false)).toEqual({ type: "next" });
    expect(authGate("/api/ai/chatbot", unverified, false)).toEqual({ type: "next" });
    expect(authGate("/auth/verify-phone", unverified, false)).toEqual({ type: "redirect", to: "/dashboard" });
  });
});

test.describe("http: auth endpoints refuse bad or signed-out requests", () => {
  test("adding a mobile needs a valid number, then sign-in", async ({ request }) => {
    expect((await request.post("/api/auth/phone/send", { data: { phone: "12345" } })).status()).toBe(400);
    expect((await request.post("/api/auth/phone/send", { data: { phone: "9876543210" } })).status()).toBe(401);
    expect((await request.post("/api/auth/phone/verify", { data: { phone: "9876543210", token: "123456" } })).status()).toBe(401);
  });

  test("email code check rejects malformed input", async ({ request }) => {
    expect((await request.post("/api/auth/email/verify", { data: { email: "not-an-email", token: "123456" } })).status()).toBe(400);
    expect((await request.post("/api/auth/email/verify", { data: { email: "a@example.com", token: "12" } })).status()).toBe(400);
  });

  test("email codes can't be guessed: the 6th try in 15 minutes is refused", async ({ request }) => {
    const email = `guess-${Date.now()}@example.invalid`;
    const statuses: number[] = [];
    for (let i = 0; i < 6; i++) {
      statuses.push((await request.post("/api/auth/email/verify", { data: { email, token: String(100000 + i) } })).status());
    }
    expect(statuses.slice(0, 5)).not.toContain(200);
    expect(statuses[5]).toBe(429);
  });

  test("verify-mobile and reset-password pages need a session", async ({ request }) => {
    const verify = await request.get("/auth/verify-phone", { maxRedirects: 0 });
    expect(verify.status()).toBe(307);
    expect(verify.headers()["location"]).toContain("/auth/login");
    const reset = await request.get("/auth/reset-password", { maxRedirects: 0 });
    expect(reset.status()).toBe(307);
    expect(reset.headers()["location"]).toContain("/auth/forgot-password?expired=1");
  });

  test("sign-in and sign-up pages offer Google", async ({ page }) => {
    await page.goto("/auth/login");
    await expect(page.getByRole("button", { name: /Continue with Google/ })).toBeVisible();
    await page.goto("/auth/signup");
    await expect(page.getByRole("button", { name: /Sign up with Google/ })).toBeVisible();
    await expect(page.getByLabel("Email")).toBeVisible();
  });

  test("Google button explains itself when the provider is off, instead of a raw error page", async ({ page }) => {
    await page.goto("/auth/login");
    await page.getByRole("button", { name: /Continue with Google/ }).click();
    // Either Google is switched on (we leave for accounts.google.com) or a plain message shows.
    await Promise.race([
      page.waitForURL(/accounts\.google\.com|supabase\.co\/auth/, { timeout: 15_000 }),
      expect(page.getByText(/Google sign-in isn't switched on yet/)).toBeVisible({ timeout: 15_000 }),
    ]);
  });
});

// The original page smoke tests from this file.
test("visits login page", async ({ page }) => {
  await page.goto("/auth/login");
  await expect(page).toHaveURL(/\/auth\/login/);
  await expect(page.getByText("Welcome back")).toBeVisible();
});

test("signup page renders with a form", async ({ page }) => {
  await page.goto("/auth/signup");
  await expect(page).toHaveURL(/\/auth\/signup/);
  await expect(page.locator("form").first()).toBeVisible();
});

test("forgot-password page renders", async ({ page }) => {
  await page.goto("/auth/forgot-password");
  await expect(page).toHaveURL(/\/auth\/forgot-password/);
});

test("health endpoint responds", async ({ request }) => {
  const res = await request.get("/api/health");
  expect(res.ok()).toBeTruthy();
  const body = await res.json();
  expect(body.status).toBe("ok");
});
