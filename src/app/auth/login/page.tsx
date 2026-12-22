"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowRight, Eye, EyeOff } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { friendlyAuthError, getProviders, startGoogleSignIn } from "@/lib/auth/client";
import { useCaptcha } from "@/components/auth/Captcha";
import { EmailCodeStep } from "@/components/auth/Steps";
import AuthShell, { AuthDivider, FieldLabel, FormError, GoogleIcon, MethodSwitch, OtpFields } from "@/components/auth/AuthShell";

const LINK_ERRORS: Record<string, string> = {
  auth: "That link has expired, or was opened on a different device. If it confirmed your email, you're all set: sign in below.",
};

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
  const [otpSentTo, setOtpSentTo] = useState<string | null>(null);
  const [phoneLoading, setPhoneLoading] = useState(false);
  const [method, setMethod] = useState<"email" | "phone">("email");
  const [phoneEnabled, setPhoneEnabled] = useState(false);
  const [unconfirmedEmail, setUnconfirmedEmail] = useState<string | null>(null);
  const captcha = useCaptcha();

  useEffect(() => {
    const code = new URLSearchParams(window.location.search).get("error");
    // eslint-disable-next-line react-hooks/set-state-in-effect -- reading the URL once on load
    if (code) setError(LINK_ERRORS[code] ?? LINK_ERRORS.auth);
    getProviders().then((p) => setPhoneEnabled(p.phone));
  }, []);

  const goToApp = () => {
    router.replace("/dashboard");
    router.refresh();
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!captcha.ready) return setError("Finishing the security check. Try again in a second.");
    setLoading(true);
    setError("");

    try {
      const supabase = createClient();
      const { error } = await supabase.auth.signInWithPassword({
        email: email.trim().toLowerCase(),
        password,
        options: { captchaToken: captcha.token },
      });
      if (error) {
        if (error.code === "email_not_confirmed") return setUnconfirmedEmail(email.trim().toLowerCase());
        return setError(friendlyAuthError(error));
      }
      goToApp();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't reach the server");
    } finally {
      captcha.reset();
      setLoading(false);
    }
  };

  const handleGoogleLogin = async () => {
    setGoogleLoading(true);
    setError("");
    const message = await startGoogleSignIn();
    if (message) {
      setError(message);
      setGoogleLoading(false);
    }
  };

  const handleSendOtp = async () => {
    if (!captcha.ready) return setError("Finishing the security check. Try again in a second.");
    setPhoneLoading(true);
    setError("");
    try {
      const res = await fetch("/api/auth/otp/send", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ phone, captchaToken: captcha.token }),
      });
      const j = await res.json().catch(() => ({}));
      if (!res.ok) return setError(j?.error || "Failed to send code");
      setOtpSentTo(j.phone ?? phone);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't reach the server");
    } finally {
      captcha.reset();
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
        body: JSON.stringify({ phone: otpSentTo ?? phone, token: otp }),
      });
      if (!res.ok) {
        const j = await res.json().catch(() => ({}));
        return setError(j?.error || "Failed to verify code");
      }
      goToApp();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't reach the server");
    } finally {
      setPhoneLoading(false);
    }
  };

  if (unconfirmedEmail) {
    return (
      <AuthShell title="Confirm your email" subtitle="Your account isn't active until the email is confirmed.">
        <EmailCodeStep email={unconfirmedEmail} alreadySent={false} onVerified={goToApp} onChangeEmail={() => setUnconfirmedEmail(null)} />
      </AuthShell>
    );
  }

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
      {phoneEnabled && <MethodSwitch value={method} onChange={(m) => { setMethod(m); setError(""); }} />}

      {method === "phone" && phoneEnabled ? (
        <div className="space-y-4">
          <OtpFields phone={phone} setPhone={setPhone} otp={otp} setOtp={setOtp} otpSent={otpSentTo !== null} loading={phoneLoading} onSend={handleSendOtp} onVerify={handleVerifyOtp} />
          {captcha.widget}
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

          {captcha.widget}
          {error && <FormError text={error} />}

          <button type="submit" disabled={loading} className="btn-primary w-full justify-center py-2.5 group">
            {loading ? <span className="spinner" /> : <>Sign in <ArrowRight size={15} className="transition-transform group-hover:translate-x-0.5" /></>}
          </button>
        </form>
      )}
    </AuthShell>
  );
}
