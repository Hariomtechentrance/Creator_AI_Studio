"use client";

import { useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { formatPhone } from "@/lib/auth/phone";
import { callbackUrl, friendlyAuthError } from "@/lib/auth/client";
import { useCaptcha } from "@/components/auth/Captcha";
import { FieldLabel, FormError } from "@/components/auth/AuthShell";

/** Seconds left before "Resend" works again. */
function useCooldown(initial = 0) {
  const [left, setLeft] = useState(initial);
  useEffect(() => {
    if (left <= 0) return;
    const t = setTimeout(() => setLeft((s) => s - 1), 1000);
    return () => clearTimeout(t);
  }, [left]);
  return { left, start: (s = 30) => setLeft(s) };
}

async function postJson(url: string, body: unknown): Promise<{ ok: boolean; data: Record<string, unknown> }> {
  const res = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  return { ok: res.ok, data };
}

export function CodeInput({ id, value, onChange }: { id: string; value: string; onChange: (v: string) => void }) {
  return (
    <input
      id={id}
      type="text"
      inputMode="numeric"
      autoComplete="one-time-code"
      maxLength={10}
      value={value}
      onChange={(e) => onChange(e.target.value.replace(/\D/g, ""))}
      placeholder="123456"
      className="input tracking-[0.3em] font-mono"
    />
  );
}

/**
 * Adds a verified mobile number to the signed-in account: text a code, check
 * it. Used to finish registration and to change the number in Settings.
 */
export function PhoneVerify({ initialPhone = "", cta = "Verify and continue", onVerified }: {
  initialPhone?: string;
  cta?: string;
  onVerified: (phone: string) => void;
}) {
  const [phone, setPhone] = useState(initialPhone);
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState<"send" | "verify" | null>(null);
  const [error, setError] = useState("");
  const cooldown = useCooldown();

  const send = async () => {
    setBusy("send");
    setError("");
    try {
      const { ok, data } = await postJson("/api/auth/phone/send", { phone });
      if (!ok) return setError(String(data.error ?? "Couldn't send the code"));
      if (data.alreadyVerified) return onVerified(String(data.phone));
      setSentTo(String(data.phone));
      setCode("");
      cooldown.start(30);
    } catch {
      setError("Couldn't reach the server");
    } finally {
      setBusy(null);
    }
  };

  const verify = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!sentTo) return;
    setBusy("verify");
    setError("");
    try {
      const { ok, data } = await postJson("/api/auth/phone/verify", { phone: sentTo, token: code });
      if (!ok) return setError(String(data.error ?? "That code didn't work"));
      onVerified(sentTo);
    } catch {
      setError("Couldn't reach the server");
    } finally {
      setBusy(null);
    }
  };

  return (
    <form onSubmit={verify} className="space-y-4 animate-fade">
      <div>
        <FieldLabel htmlFor="verify-phone">Mobile number</FieldLabel>
        <div className="flex gap-2">
          <input id="verify-phone" type="tel" autoComplete="tel" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="98765 43210" className="input flex-1" />
          <button type="button" onClick={send} disabled={busy !== null || !phone.trim() || cooldown.left > 0} className="btn-secondary shrink-0">
            {busy === "send" ? <span className="spinner" /> : cooldown.left > 0 ? `Resend in ${cooldown.left}s` : sentTo ? "Resend" : "Send code"}
          </button>
        </div>
        <p className="text-[12px] mt-1.5" style={{ color: "var(--text-muted)" }}>
          Indian numbers need no prefix. For other countries, start with the code, e.g. +1.
        </p>
      </div>
      {sentTo && (
        <div className="animate-in space-y-4">
          <div>
            <FieldLabel htmlFor="verify-phone-code">Code sent to {formatPhone(sentTo)}</FieldLabel>
            <CodeInput id="verify-phone-code" value={code} onChange={setCode} />
          </div>
          <button type="submit" disabled={busy !== null || code.length < 4} className="btn-primary w-full justify-center py-2.5">
            {busy === "verify" ? <span className="spinner" /> : cta}
          </button>
        </div>
      )}
      {error && <FormError text={error} />}
    </form>
  );
}

/**
 * The 6-digit code from the sign-up email. The same email also has a link,
 * which works too; this saves switching apps on a phone.
 */
export function EmailCodeStep({ email, alreadySent = true, onVerified, onChangeEmail }: {
  email: string;
  alreadySent?: boolean;
  onVerified: () => void;
  onChangeEmail?: () => void;
}) {
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState<"verify" | "resend" | null>(null);
  const [error, setError] = useState("");
  const [info, setInfo] = useState("");
  const [sent, setSent] = useState(alreadySent);
  const cooldown = useCooldown(alreadySent ? 30 : 0);
  const captcha = useCaptcha();

  const verify = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy("verify");
    setError("");
    try {
      const { ok, data } = await postJson("/api/auth/email/verify", { email, token: code });
      if (!ok) return setError(String(data.error ?? "That code didn't work"));
      onVerified();
    } catch {
      setError("Couldn't reach the server");
    } finally {
      setBusy(null);
    }
  };

  const resend = async () => {
    if (!captcha.ready) return setError("Finishing the security check. Try again in a second.");
    setBusy("resend");
    setError("");
    setInfo("");
    try {
      const { error } = await createClient().auth.resend({
        type: "signup",
        email,
        options: { emailRedirectTo: callbackUrl("/dashboard"), captchaToken: captcha.token },
      });
      if (error) return setError(friendlyAuthError(error));
      setSent(true);
      setInfo("A new code is on its way.");
      cooldown.start(60);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't reach the server");
    } finally {
      captcha.reset();
      setBusy(null);
    }
  };

  return (
    <form onSubmit={verify} className="space-y-4 animate-in">
      <p className="text-[14px] leading-relaxed" style={{ color: "var(--text-secondary)" }}>
        {sent ? <>We sent a 6-digit code to </> : <>Confirm </>}
        <span className="text-white font-medium">{email}</span>
        {sent ? ". Enter it below, or open the link in that email." : " to continue. We'll email you a code."}
      </p>
      {sent && (
        <div>
          <FieldLabel htmlFor="email-code">Code from the email</FieldLabel>
          <CodeInput id="email-code" value={code} onChange={setCode} />
        </div>
      )}
      {captcha.widget}
      {error && <FormError text={error} />}
      {info && !error && <p className="text-[13px]" style={{ color: "#08805a" }}>{info}</p>}
      {sent ? (
        <button type="submit" disabled={busy !== null || code.length < 6} className="btn-primary w-full justify-center py-2.5">
          {busy === "verify" ? <span className="spinner" /> : "Verify email"}
        </button>
      ) : (
        <button type="button" onClick={resend} disabled={busy !== null} className="btn-primary w-full justify-center py-2.5">
          {busy === "resend" ? <span className="spinner" /> : "Email me a code"}
        </button>
      )}
      <div className="flex items-center justify-between text-[12.5px]">
        {sent ? (
          <button type="button" onClick={resend} disabled={busy !== null || cooldown.left > 0} className="hover:underline underline-offset-4 disabled:opacity-50" style={{ color: "var(--accent-text)" }}>
            {cooldown.left > 0 ? `Resend code in ${cooldown.left}s` : "Resend code"}
          </button>
        ) : <span />}
        {onChangeEmail && (
          <button type="button" onClick={onChangeEmail} className="hover:underline underline-offset-4" style={{ color: "var(--text-muted)" }}>
            Use a different email
          </button>
        )}
      </div>
    </form>
  );
}
