"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowRight, Check, Eye, EyeOff } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { normalizePhone, SIGNUP_PHONE_KEY } from "@/lib/auth/phone";
import { REQUIRE_PHONE_VERIFICATION } from "@/lib/auth/gate";
import { callbackUrl, friendlyAuthError, startGoogleSignIn } from "@/lib/auth/client";
import { useCaptcha } from "@/components/auth/Captcha";
import { EmailCodeStep } from "@/components/auth/Steps";
import AuthShell, { AuthDivider, FieldLabel, FormError, GoogleIcon } from "@/components/auth/AuthShell";

const PERKS = ["150 free credits daily", "6 AI tools included", "No credit card required"];

export default function SignupPage() {
  const router = useRouter();
  const [form, setForm] = useState({ name: "", email: "", phone: "", password: "" });
  const [showPwd, setShowPwd] = useState(false);
  const [loading, setLoading] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [error, setError] = useState("");
  const [step, setStep] = useState<"details" | "email">("details");
  const captcha = useCaptcha();
  const totalSteps = REQUIRE_PHONE_VERIFICATION ? 3 : 2;

  const handle = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement>) =>
    setForm((f) => ({ ...f, [k]: e.target.value }));

  // The proxy sends accounts without a verified mobile to /auth/verify-phone.
  const finish = () => {
    router.replace("/dashboard");
    router.refresh();
  };

  const handleSignup = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");

    const email = form.email.trim().toLowerCase();
    let phone: string | null = null;
    if (REQUIRE_PHONE_VERIFICATION) {
      phone = normalizePhone(form.phone);
      if (!phone) return setError("Enter a valid mobile number, e.g. 98765 43210 or +919876543210");
    }
    if (form.password.length < 8 || !/[a-zA-Z]/.test(form.password) || !/\d/.test(form.password)) {
      return setError("Use at least 8 characters, with both letters and numbers.");
    }
    if (!captcha.ready) return setError("Finishing the security check. Try again in a second.");

    setLoading(true);
    try {
      const supabase = createClient();
      const { data, error } = await supabase.auth.signUp({
        email,
        password: form.password,
        options: {
          data: { full_name: form.name.trim() },
          emailRedirectTo: callbackUrl("/dashboard"),
          captchaToken: captcha.token,
        },
      });
      if (error) return setError(friendlyAuthError(error));
      // Supabase answers an already-registered email with a user that has no identities.
      if (data.user && data.user.identities?.length === 0) {
        return setError("An account with this email already exists. Sign in instead, or reset your password.");
      }

      if (phone) sessionStorage.setItem(SIGNUP_PHONE_KEY, phone);
      if (data.session) return finish();
      setForm((f) => ({ ...f, email }));
      setStep("email");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't reach the server");
    } finally {
      captcha.reset();
      setLoading(false);
    }
  };

  const handleGoogle = async () => {
    setGoogleLoading(true);
    setError("");
    const message = await startGoogleSignIn();
    if (message) {
      setError(message);
      setGoogleLoading(false);
    }
  };

  const stepLabel = (n: number, label: string) => (
    <p className="text-[12px] font-medium mb-4 -mt-3" style={{ color: "var(--text-muted)" }}>Step {n} of {totalSteps} · {label}</p>
  );

  if (step === "email") {
    return (
      <AuthShell title="Check your email" footer={<>Already confirmed?{" "}<Link href="/auth/login" className="font-medium text-white hover:underline underline-offset-4">Sign in</Link></>}>
        {stepLabel(2, "Verify email")}
        <EmailCodeStep email={form.email} onVerified={finish} onChangeEmail={() => { setStep("details"); setError(""); }} />
      </AuthShell>
    );
  }

  return (
    <AuthShell
      title="Create your account"
      subtitle="Start creating with AI — completely free"
      footer={<>Already have an account?{" "}<Link href="/auth/login" className="font-medium text-white hover:underline underline-offset-4">Sign in</Link></>}
    >
      <ul className="flex flex-wrap gap-x-4 gap-y-1.5 mb-6 -mt-2">
        {PERKS.map((p) => (
          <li key={p} className="flex items-center gap-1.5 text-[12.5px]" style={{ color: "var(--text-secondary)" }}>
            <Check size={12} strokeWidth={2.5} style={{ color: "#0e9f6e" }} /> {p}
          </li>
        ))}
      </ul>

      <button type="button" onClick={handleGoogle} disabled={googleLoading} className="btn-secondary w-full justify-center py-2.5 gap-2.5">
        {googleLoading ? <span className="spinner" /> : <><GoogleIcon /> Sign up with Google</>}
      </button>

      <AuthDivider text="or sign up with email" />

      <form onSubmit={handleSignup} className="space-y-4 animate-fade">
        {stepLabel(1, "Your details")}
        <div>
          <FieldLabel htmlFor="signup-name">Full name</FieldLabel>
          <input id="signup-name" type="text" autoComplete="name" value={form.name} onChange={handle("name")} placeholder="Your name" required maxLength={100} className="input" />
        </div>
        <div>
          <FieldLabel htmlFor="signup-email">Email</FieldLabel>
          <input id="signup-email" type="email" autoComplete="email" value={form.email} onChange={handle("email")} placeholder="you@example.com" required className="input" />
        </div>
        {REQUIRE_PHONE_VERIFICATION && (
          <div>
            <FieldLabel htmlFor="signup-phone">Mobile number</FieldLabel>
            <input id="signup-phone" type="tel" autoComplete="tel" value={form.phone} onChange={handle("phone")} placeholder="98765 43210" required className="input" />
            <p className="text-[12px] mt-1.5" style={{ color: "var(--text-muted)" }}>We&apos;ll text you a code to verify it after your email.</p>
          </div>
        )}
        <div>
          <FieldLabel htmlFor="signup-password">Password</FieldLabel>
          <div className="relative">
            <input id="signup-password" type={showPwd ? "text" : "password"} autoComplete="new-password" value={form.password} onChange={handle("password")} placeholder="At least 8 characters, letters and numbers" required minLength={8} maxLength={72} className="input pr-10" />
            <button type="button" onClick={() => setShowPwd(!showPwd)} aria-label={showPwd ? "Hide password" : "Show password"} className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 rounded-md hover:text-white transition-colors" style={{ color: "var(--text-muted)" }}>
              {showPwd ? <EyeOff size={15} /> : <Eye size={15} />}
            </button>
          </div>
        </div>

        {captcha.widget}
        {error && <FormError text={error} />}

        <button type="submit" disabled={loading} className="btn-primary w-full justify-center py-2.5 group">
          {loading ? <span className="spinner" /> : <>Create free account <ArrowRight size={15} className="transition-transform group-hover:translate-x-0.5" /></>}
        </button>
      </form>

      <p className="text-[12px] mt-5 leading-relaxed" style={{ color: "var(--text-muted)" }}>
        Next time, sign in with Google using this same email: it opens this account. By signing up, you agree to our{" "}
        <Link href="/terms" className="underline underline-offset-2 hover:text-white transition-colors">Terms</Link>
        {" & "}
        <Link href="/privacy" className="underline underline-offset-2 hover:text-white transition-colors">Privacy Policy</Link>.
      </p>
    </AuthShell>
  );
}
