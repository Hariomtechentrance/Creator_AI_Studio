"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowLeft, MailCheck } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { callbackUrl, friendlyAuthError } from "@/lib/auth/client";
import { useCaptcha } from "@/components/auth/Captcha";
import AuthShell, { FieldLabel, FormError } from "@/components/auth/AuthShell";

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [sent, setSent] = useState(false);
  const captcha = useCaptcha();

  useEffect(() => {
    if (new URLSearchParams(window.location.search).get("expired")) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- reading the URL once on load
      setError("That reset link has expired or was already used. Request a new one.");
    }
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!captcha.ready) return setError("Finishing the security check. Try again in a second.");
    setLoading(true);
    setError("");

    try {
      const supabase = createClient();
      const { error } = await supabase.auth.resetPasswordForEmail(email.trim().toLowerCase(), {
        redirectTo: callbackUrl("/auth/reset-password"),
        captchaToken: captcha.token,
      });
      if (error) return setError(friendlyAuthError(error));
      setSent(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't reach the server");
    } finally {
      captcha.reset();
      setLoading(false);
    }
  };

  return (
    <AuthShell
      title={sent ? "Check your email" : "Reset your password"}
      subtitle={sent ? undefined : "We'll email you a link to set a new one"}
      footer={<Link href="/auth/login" className="inline-flex items-center gap-1.5 font-medium hover:text-white transition-colors"><ArrowLeft size={14} /> Back to sign in</Link>}
    >
      {sent ? (
        <div className="surface p-6 space-y-3 animate-in">
          <span className="w-10 h-10 rounded-xl flex items-center justify-center" style={{ background: "rgba(34,196,147,0.12)", color: "#0e9f6e" }}>
            <MailCheck size={20} />
          </span>
          <p className="text-[14px] leading-relaxed" style={{ color: "var(--text-secondary)" }}>
            If an account exists for <span className="text-white font-medium">{email}</span>, a reset link is on its way. Open it on this device.
          </p>
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <FieldLabel htmlFor="reset-email">Email</FieldLabel>
            <input id="reset-email" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@example.com" required className="input" />
          </div>

          {captcha.widget}
          {error && <FormError text={error} />}

          <button type="submit" disabled={loading} className="btn-primary w-full justify-center py-2.5">
            {loading ? <span className="spinner" /> : "Send reset link"}
          </button>
        </form>
      )}
    </AuthShell>
  );
}
