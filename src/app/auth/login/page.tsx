"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowRight, Eye, EyeOff } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import AuthShell, { AuthDivider, FieldLabel, FormError, GoogleIcon, MethodSwitch, OtpFields } from "@/components/auth/AuthShell";

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPwd, setShowPwd] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [googleLoading, setGoogleLoading] = useState(false);
  const [phone, setPhone] = useState("");
  const [otp, setOtp] = useState("");
  const [otpSent, setOtpSent] = useState(false);
  const [phoneLoading, setPhoneLoading] = useState(false);
  const [method, setMethod] = useState<"email" | "phone">("email");

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError("");

    try {
      const supabase = createClient();
      const { error } = await supabase.auth.signInWithPassword({ email, password });
      if (error) {
        setError(error.message);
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

  const handleGoogleLogin = async () => {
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
      title="Welcome back"
      subtitle="Sign in to CreatorAI Studio"
      footer={<>Don&apos;t have an account?{" "}<Link href="/auth/signup" className="font-medium text-white hover:underline underline-offset-4">Sign up free</Link></>}
    >
      <button type="button" onClick={handleGoogleLogin} disabled={googleLoading} className="btn-secondary w-full justify-center py-2.5 gap-2.5">
        {googleLoading ? <span className="spinner" /> : <><GoogleIcon /> Continue with Google</>}
      </button>

      <AuthDivider />
      <MethodSwitch value={method} onChange={(m) => { setMethod(m); setError(""); }} />

      {method === "phone" ? (
        <div className="space-y-4">
          <OtpFields phone={phone} setPhone={setPhone} otp={otp} setOtp={setOtp} otpSent={otpSent} loading={phoneLoading} onSend={handleSendOtp} onVerify={handleVerifyOtp} />
          {error && <FormError text={error} />}
        </div>
      ) : (
        <form onSubmit={handleLogin} className="space-y-4 animate-fade">
          <div>
            <FieldLabel htmlFor="login-email">Email</FieldLabel>
            <input id="login-email" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@example.com" required className="input" />
          </div>

          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label htmlFor="login-password" className="text-[13px] font-medium" style={{ color: "var(--text-secondary)" }}>Password</label>
              <Link href="/auth/forgot-password" className="text-[12.5px] hover:underline underline-offset-4" style={{ color: "var(--accent-text)" }}>Forgot password?</Link>
            </div>
            <div className="relative">
              <input id="login-password" type={showPwd ? "text" : "password"} autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="••••••••" required className="input pr-10" />
              <button type="button" onClick={() => setShowPwd(!showPwd)} aria-label={showPwd ? "Hide password" : "Show password"} className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 rounded-md hover:text-white transition-colors" style={{ color: "var(--text-muted)" }}>
                {showPwd ? <EyeOff size={15} /> : <Eye size={15} />}
              </button>
            </div>
          </div>

          {error && <FormError text={error} />}

          <button type="submit" disabled={loading} className="btn-primary w-full justify-center py-2.5 group">
            {loading ? <span className="spinner" /> : <>Sign in <ArrowRight size={15} className="transition-transform group-hover:translate-x-0.5" /></>}
          </button>
        </form>
      )}
    </AuthShell>
  );
}
