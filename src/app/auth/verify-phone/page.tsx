"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { SIGNUP_PHONE_KEY } from "@/lib/auth/phone";
import { PhoneVerify } from "@/components/auth/Steps";
import AuthShell from "@/components/auth/AuthShell";

/**
 * The last registration step, for everyone: email sign-ups land here after
 * confirming their email, Google sign-ups after their first Google sign-in.
 * The proxy keeps accounts without a verified mobile on this page.
 */
export default function VerifyPhonePage() {
  const router = useRouter();
  const [email, setEmail] = useState<string | null>(null);
  const [initialPhone, setInitialPhone] = useState<string | null>(null);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- sessionStorage only exists in the browser
    setInitialPhone(sessionStorage.getItem(SIGNUP_PHONE_KEY) ?? "");
    createClient().auth.getUser().then(({ data }) => setEmail(data.user?.email ?? null)).catch(() => {});
  }, []);

  const done = () => {
    sessionStorage.removeItem(SIGNUP_PHONE_KEY);
    router.replace("/dashboard");
    router.refresh();
  };

  const signOut = async () => {
    try {
      await createClient().auth.signOut();
    } finally {
      router.replace("/auth/login");
      router.refresh();
    }
  };

  return (
    <AuthShell
      title="Verify your mobile number"
      subtitle="Last step. We'll text you a code; you only do this once."
      footer={<>{email ? <>Signed in as <span className="text-white font-medium">{email}</span>. </> : null}<button type="button" onClick={signOut} className="font-medium text-white hover:underline underline-offset-4">Sign out</button></>}
    >
      {initialPhone !== null && <PhoneVerify initialPhone={initialPhone} onVerified={done} />}
    </AuthShell>
  );
}
