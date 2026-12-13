"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowRight, Check, Eye, EyeOff, MailCheck } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import AuthShell, { AuthDivider, FieldLabel, FormError, GoogleIcon, MethodSwitch, OtpFields } from "@/components/auth/AuthShell";

const PERKS = ["150 free credits daily", "6 AI tools included", "No credit card required"];

export default function SignupPage() {
  const router = useRouter();
  const [form, setForm] = useState({ name: "", email: "", password: "" });
  const [showPwd, setShowPwd] = useState(false);
  const [loading, setLoading] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [error, setError] = useState("");
  const [confirmEmailSent, setConfirmEmailSent] = useState(false);
  const [phone, setPhone] = useState("");
  const [otp, setOtp] = useState("");
  const [otpSent, setOtpSent] = useState(false);
  const [phoneLoading, setPhoneLoading] = useState(false);
  const [method, setMethod] = useState<"email" | "phone">("email");

  const handle = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement>) =>
    setForm((f) => ({ ...f, [k]: e.target.value }));

  const handleSignup = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError("");

    try {
      const supabase = createClient();
      const { data, error } = await supabase.auth.signUp({
        email: form.email,
        password: form.password,
        options: { data: { full_name: form.name } },
      });

      if (error) {
        setError(error.message);
        return;
      }

      if (!data.session) {
        // Email confirmation required before a session exists
        setConfirmEmailSent(true);
        return;
      }

      router.push("/dashboard");
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't reach the server");
    } finally {
      setLoading(false);
    }
  };

  const handleGoogleSignup = async () => {
    setGoogleLoading(true);
    setError("");
    try {
      const supabase = createClient();
      const { error } = await supabase.auth.signInWithOAuth({
        provider: "google",
        options: { redirectTo: `${window.location.origin}/auth/callback` },
      });
      if (error) setError(error.message);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't reach the server");
    } finally {
      setGoogleLoading(false);
    }
  };

  const handleSendOtp = async () => {
    setPhoneLoading(true);
    setError("");
    try {
      const res = await fetch("/api/auth/otp/send", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ phone }),
      });
      if (!res.ok) {
        const j = await res.json().catch(() => ({}));
        setError(j?.error || "Failed to send code");
        return;
      }
      setOtpSent(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't reach the server");
    } finally {
      setPhoneLoading(false);
    }
  };

  const handleVerifyOtp = async () => {
    setPhoneLoading(true);
    setError("");
    try {
      const res = await fetch("/api/auth/otp/verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ phone, token: otp }),
      });
      if (!res.ok) {
        const j = await res.json().catch(() => ({}));
        setError(j?.error || "Failed to verify code");
        return;
      }

      router.push("/dashboard");
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't reach the server");
    } finally {
      setPhoneLoading(false);
    }
  };

  return (
    <AuthShell
      title={confirmEmailSent ? "Check your email" : "Create your account"}
      subtitle={confirmEmailSent ? undefined : "Start creating with AI — completely free"}
      footer={<>Already have an account?{" "}<Link href="/auth/login" className="font-medium text-white hover:underline underline-offset-4">Sign in</Link></>}
    >
      {confirmEmailSent ? (
        <div className="surface p-6 space-y-3 animate-in">
          <span className="w-10 h-10 rounded-xl flex items-center justify-center" style={{ background: "rgba(34,196,147,0.12)", color: "#0e9f6e" }}>
            <MailCheck size={20} />
          </span>
          <p className="text-[14px] leading-relaxed" style={{ color: "var(--text-secondary)" }}>
            We sent a confirmation link to <span className="text-white font-medium">{form.email}</span>. Click it to activate your account.
          </p>
        </div>
      ) : (
        <>
          <ul className="flex flex-wrap gap-x-4 gap-y-1.5 mb-6 -mt-2">
            {PERKS.map((p) => (
              <li key={p} className="flex items-center gap-1.5 text-[12.5px]" style={{ color: "var(--text-secondary)" }}>
                <Check size={12} strokeWidth={2.5} style={{ color: "#0e9f6e" }} /> {p}
              </li>
            ))}
          </ul>

          <button type="button" onClick={handleGoogleSignup} disabled={googleLoading} className="btn-secondary w-full justify-center py-2.5 gap-2.5">
            {googleLoading ? <span className="spinner" /> : <><GoogleIcon /> Sign up with Google</>}
          </button>

          <AuthDivider />
          <MethodSwitch value={method} onChange={(m) => { setMethod(m); setError(""); }} />

          {method === "phone" ? (
            <div className="space-y-4">
              <OtpFields phone={phone} setPhone={setPhone} otp={otp} setOtp={setOtp} otpSent={otpSent} loading={phoneLoading} onSend={handleSendOtp} onVerify={handleVerifyOtp} />
              {error && <FormError text={error} />}
            </div>
          ) : (
            <form onSubmit={handleSignup} className="space-y-4 animate-fade">
              <div>
                <FieldLabel htmlFor="signup-name">Full name</FieldLabel>
                <input id="signup-name" type="text" autoComplete="name" value={form.name} onChange={handle("name")} placeholder="John Doe" required className="input" />
              </div>
              <div>
                <FieldLabel htmlFor="signup-email">Email</FieldLabel>
                <input id="signup-email" type="email" autoComplete="email" value={form.email} onChange={handle("email")} placeholder="you@example.com" required className="input" />
              </div>
              <div>
                <FieldLabel htmlFor="signup-password">Password</FieldLabel>
                <div className="relative">
                  <input id="signup-password" type={showPwd ? "text" : "password"} autoComplete="new-password" value={form.password} onChange={handle("password")} placeholder="Min. 8 characters" required minLength={8} className="input pr-10" />
                  <button type="button" onClick={() => setShowPwd(!showPwd)} aria-label={showPwd ? "Hide password" : "Show password"} className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 rounded-md hover:text-white transition-colors" style={{ color: "var(--text-muted)" }}>
                    {showPwd ? <EyeOff size={15} /> : <Eye size={15} />}
                  </button>
                </div>
              </div>

              {error && <FormError text={error} />}

              <button type="submit" disabled={loading} className="btn-primary w-full justify-center py-2.5 group">
                {loading ? <span className="spinner" /> : <>Create free account <ArrowRight size={15} className="transition-transform group-hover:translate-x-0.5" /></>}
              </button>
            </form>
          )}

          <p className="text-[12px] mt-5 leading-relaxed" style={{ color: "var(--text-muted)" }}>
            By signing up, you agree to our{" "}
            <Link href="/terms" className="underline underline-offset-2 hover:text-white transition-colors">Terms</Link>
            {" & "}
            <Link href="/privacy" className="underline underline-offset-2 hover:text-white transition-colors">Privacy Policy</Link>
          </p>
        </>
      )}
    </AuthShell>
  );
}
