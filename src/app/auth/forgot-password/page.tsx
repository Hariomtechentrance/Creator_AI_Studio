"use client";

import { useState } from "react";
import Link from "next/link";
import { ArrowLeft, MailCheck } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import AuthShell, { FieldLabel, FormError } from "@/components/auth/AuthShell";

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [sent, setSent] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError("");

    try {
      const supabase = createClient();
      const { error } = await supabase.auth.resetPasswordForEmail(email, {
        redirectTo: `${window.location.origin}/auth/callback?next=/settings`,
      });
      if (error) {
        setError(error.message);
        return;
      }
      setSent(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't reach the server");
    } finally {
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
            If an account exists for <span className="text-white font-medium">{email}</span>, a reset link is on its way.
          </p>
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <FieldLabel htmlFor="reset-email">Email</FieldLabel>
            <input id="reset-email" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@example.com" required className="input" />
          </div>

          {error && <FormError text={error} />}

          <button type="submit" disabled={loading} className="btn-primary w-full justify-center py-2.5">
            {loading ? <span className="spinner" /> : "Send reset link"}
          </button>
        </form>
      )}
    </AuthShell>
  );
}
