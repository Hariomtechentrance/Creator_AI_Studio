"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Eye, EyeOff } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { friendlyAuthError } from "@/lib/auth/client";
import AuthShell, { FieldLabel, FormError } from "@/components/auth/AuthShell";

/** The reset email's link signs the person in and lands here (the proxy sends anyone without that session to /auth/forgot-password). */
export default function ResetPasswordPage() {
  const router = useRouter();
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [show, setShow] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    if (password.length < 8 || !/[a-zA-Z]/.test(password) || !/\d/.test(password)) {
      return setError("Use at least 8 characters, with both letters and numbers.");
    }
    if (password !== confirm) return setError("The two passwords don't match.");

    setLoading(true);
    try {
      const { error } = await createClient().auth.updateUser({ password });
      if (error) return setError(friendlyAuthError(error));
      router.replace("/dashboard");
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't reach the server");
    } finally {
      setLoading(false);
    }
  };

  return (
    <AuthShell title="Set a new password" subtitle="Choose a password you don't use anywhere else.">
      <form onSubmit={handleSubmit} className="space-y-4">
        <div>
          <FieldLabel htmlFor="new-password">New password</FieldLabel>
          <div className="relative">
            <input id="new-password" type={show ? "text" : "password"} autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="At least 8 characters, letters and numbers" required minLength={8} maxLength={72} className="input pr-10" />
            <button type="button" onClick={() => setShow(!show)} aria-label={show ? "Hide password" : "Show password"} className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 rounded-md hover:text-white transition-colors" style={{ color: "var(--text-muted)" }}>
              {show ? <EyeOff size={15} /> : <Eye size={15} />}
            </button>
          </div>
        </div>
        <div>
          <FieldLabel htmlFor="confirm-password">Confirm new password</FieldLabel>
          <input id="confirm-password" type={show ? "text" : "password"} autoComplete="new-password" value={confirm} onChange={(e) => setConfirm(e.target.value)} required minLength={8} maxLength={72} className="input" />
        </div>

        {error && <FormError text={error} />}

        <button type="submit" disabled={loading} className="btn-primary w-full justify-center py-2.5">
          {loading ? <span className="spinner" /> : "Save password and continue"}
        </button>
      </form>
    </AuthShell>
  );
}
