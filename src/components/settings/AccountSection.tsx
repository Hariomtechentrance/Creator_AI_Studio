"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { formatPhone } from "@/lib/auth/phone";
import { friendlyAuthError } from "@/lib/auth/client";
import { PhoneVerify } from "@/components/auth/Steps";

export interface AccountInfo {
  userId: string;
  fullName: string;
  email: string | null;
  emailConfirmed: boolean;
  phone: string | null;
  phoneConfirmed: boolean;
  hasGoogle: boolean;
  hasPassword: boolean;
}

function Verified({ ok }: { ok: boolean }) {
  return ok
    ? <span className="badge badge-green">Verified</span>
    : <span className="badge">Not verified</span>;
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 py-3" style={{ borderTop: "1px solid var(--border)" }}>
      <span className="text-[13px] font-medium" style={{ color: "var(--text-secondary)" }}>{label}</span>
      <div className="flex items-center gap-2 text-[14px] text-white">{children}</div>
    </div>
  );
}

export default function AccountSection({ account }: { account: AccountInfo }) {
  const router = useRouter();
  const [name, setName] = useState(account.fullName);
  const [savingName, setSavingName] = useState(false);
  const [editPhone, setEditPhone] = useState(false);
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [savingPwd, setSavingPwd] = useState(false);
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null);
  const say = (ok: boolean, text: string) => setNote({ ok, text });

  const saveName = async () => {
    setSavingName(true);
    try {
      const { error } = await createClient().from("profiles").update({ full_name: name.trim() }).eq("id", account.userId);
      if (error) throw error;
      say(true, "Name saved.");
      router.refresh();
    } catch {
      say(false, "Couldn't save your name.");
    } finally {
      setSavingName(false);
    }
  };

  const savePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (password.length < 8 || !/[a-zA-Z]/.test(password) || !/\d/.test(password)) {
      return say(false, "Use at least 8 characters, with both letters and numbers.");
    }
    if (password !== confirm) return say(false, "The two passwords don't match.");
    setSavingPwd(true);
    try {
      const { error } = await createClient().auth.updateUser({ password });
      if (error) return say(false, friendlyAuthError(error));
      setPassword("");
      setConfirm("");
      say(true, account.hasPassword ? "Password changed." : "Password set. You can now sign in with email too.");
      router.refresh();
    } finally {
      setSavingPwd(false);
    }
  };

  return (
    <div className="card space-y-4">
      <h2 className="font-bold text-white text-lg">Account &amp; sign-in</h2>
      {note && (
        <p role="status" className="text-[13px] rounded-lg px-3 py-2" style={note.ok
          ? { background: "rgba(14,159,110,0.08)", color: "#08805a" }
          : { background: "rgba(217,54,62,0.06)", color: "#c02a33" }}>{note.text}</p>
      )}

      <div>
        <label htmlFor="account-name" className="block text-xs font-semibold tracking-[0.01em] mb-1.5" style={{ color: "var(--text-secondary)" }}>Full name</label>
        <div className="flex gap-2">
          <input id="account-name" value={name} onChange={(e) => setName(e.target.value)} maxLength={100} className="input flex-1" />
          <button onClick={saveName} disabled={savingName || name.trim() === account.fullName} className="btn-primary px-4 shrink-0">
            {savingName ? <span className="spinner" /> : "Save"}
          </button>
        </div>
      </div>

      <div>
        <Row label="Email">
          <span>{account.email ?? "None"}</span>
          {account.email && <Verified ok={account.emailConfirmed} />}
        </Row>
        <Row label="Mobile">
          <span>{account.phone ? formatPhone(account.phone) : "None"}</span>
          {account.phone && <Verified ok={account.phoneConfirmed} />}
          <button onClick={() => setEditPhone((v) => !v)} className="text-[13px] hover:underline underline-offset-4" style={{ color: "var(--accent-text)" }}>
            {editPhone ? "Cancel" : account.phone ? "Change" : "Add"}
          </button>
        </Row>
        {editPhone && (
          <div className="pb-4">
            <PhoneVerify cta="Verify number" onVerified={() => { setEditPhone(false); say(true, "Mobile number verified."); router.refresh(); }} />
          </div>
        )}
        <Row label="Google sign-in">
          {account.hasGoogle
            ? <span className="badge badge-green">Connected</span>
            : <span className="text-[13px] text-right max-w-[300px]" style={{ color: "var(--text-muted)" }}>Use &quot;Continue with Google&quot; with {account.email ?? "this account's email"} to connect it.</span>}
        </Row>
      </div>

      <form onSubmit={savePassword} className="space-y-3" style={{ borderTop: "1px solid var(--border)", paddingTop: "1rem" }}>
        <p className="text-[13px] font-medium" style={{ color: "var(--text-secondary)" }}>{account.hasPassword ? "Change password" : "Set a password (optional, to sign in with email as well as Google)"}</p>
        <input type="password" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="New password" minLength={8} maxLength={72} className="input" />
        <input type="password" autoComplete="new-password" value={confirm} onChange={(e) => setConfirm(e.target.value)} placeholder="Confirm new password" minLength={8} maxLength={72} className="input" />
        <button type="submit" disabled={savingPwd || !password} className="btn-secondary px-5 py-2.5">
          {savingPwd ? <span className="spinner" /> : account.hasPassword ? "Change password" : "Set password"}
        </button>
      </form>
    </div>
  );
}
