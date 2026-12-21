import Link from "next/link";
import { Check, Image as ImageIcon, MapPin, Megaphone, Star } from "lucide-react";
import { LogoMark } from "@/components/layout/LogoMark";
import { GlassCube, Sphere } from "@/components/marketing/primitives";

const POINTS = [
  "Posts and reels written in your brand voice",
  "Meta & Google ad campaigns from one sentence",
  "Every Google review answered, every lead tracked",
];

/** Decorative product preview: shapes, not numbers, so nothing reads as a real result. */
function Preview() {
  const bar = (w: string, o = 0.08) => <div className="h-2 rounded-full" style={{ width: w, background: `rgba(23,23,28,${o})` }} />;
  const card = "absolute rounded-2xl p-4 animate-in";
  const cardStyle: React.CSSProperties = { background: "#fff", boxShadow: "0 30px 60px -24px rgba(0,0,0,0.6), 0 0 0 1px rgba(255,255,255,0.06)" };
  return (
    <div className="relative h-[320px] max-w-[470px]">
      <div className={`${card} left-0 top-0 w-[290px] space-y-3`} style={{ ...cardStyle, animationDelay: "0.15s" }}>
        <div className="flex items-center gap-2">
          <span className="w-7 h-7 rounded-lg flex items-center justify-center" style={{ background: "#ebe8ff", color: "#4c40c8" }}><ImageIcon size={13} /></span>
          <span className="text-[12.5px] font-semibold" style={{ color: "#17171c" }}>Instagram post</span>
          <span className="ml-auto badge badge-purple">Draft</span>
        </div>
        <div className="space-y-1.5">{bar("92%")}{bar("74%")}{bar("50%")}</div>
        <div className="grid grid-cols-3 gap-1.5">
          {["linear-gradient(140deg,#ffcfb0,#ff8a5c)", "linear-gradient(140deg,#d8d3ff,#6a5ef0)", "linear-gradient(140deg,#cde4ff,#3d6be3)"].map((bg) => <div key={bg} className="aspect-square rounded-lg" style={{ background: bg }} />)}
        </div>
      </div>

      <div className={`${card} right-0 top-14 w-[250px] space-y-2.5`} style={{ ...cardStyle, animationDelay: "0.3s" }}>
        <div className="flex items-center gap-2">
          <span className="w-7 h-7 rounded-lg flex items-center justify-center" style={{ background: "#e3f6ee", color: "#08805a" }}><MapPin size={13} /></span>
          <span className="text-[12.5px] font-semibold" style={{ color: "#17171c" }}>New Google review</span>
        </div>
        <div className="flex gap-0.5">{[0, 1, 2, 3, 4].map((i) => <Star key={i} size={11} fill="#f5a524" color="#f5a524" />)}</div>
        <div className="space-y-1.5">{bar("88%")}{bar("62%")}</div>
        <p className="text-[11px] font-semibold flex items-center gap-1 rounded-lg px-2.5 py-1.5" style={{ color: "#08805a", background: "rgba(14,159,110,0.08)" }}><Check size={11} strokeWidth={3} /> Reply ready</p>
      </div>

      <div className={`${card} left-14 bottom-0 w-[270px] space-y-3`} style={{ ...cardStyle, animationDelay: "0.45s" }}>
        <div className="flex items-center gap-2">
          <span className="w-7 h-7 rounded-lg flex items-center justify-center" style={{ background: "#e8efff", color: "#2c60d8" }}><Megaphone size={13} /></span>
          <span className="text-[12.5px] font-semibold" style={{ color: "#17171c" }}>Lead campaign</span>
          <span className="ml-auto flex items-center gap-1.5 text-[11px] font-medium" style={{ color: "#08805a" }}><span className="w-1.5 h-1.5 rounded-full pulse-dot" style={{ background: "#0e9f6e", color: "#0e9f6e" }} /> Live</span>
        </div>
        <div className="flex items-end gap-1 h-12">
          {[30, 45, 38, 60, 52, 74, 68, 90].map((h, i) => (
            <div key={i} className="flex-1 rounded-[4px]" style={{ height: `${h}%`, background: i === 7 ? "#17171c" : "rgba(23,23,28,0.08)" }} />
          ))}
        </div>
      </div>
    </div>
  );
}

export default function AuthShell({ title, subtitle, children, footer }: { title: string; subtitle?: string; children: React.ReactNode; footer?: React.ReactNode }) {
  return (
    <div className="min-h-[100dvh] grid lg:grid-cols-[1.05fr_1fr] lg:p-3">
      {/* Brand side: an ink panel with a little depth */}
      <aside className="hidden lg:flex relative flex-col justify-between p-12 overflow-hidden rounded-[32px]" style={{ background: "radial-gradient(70% 60% at 100% 0%, rgba(106,94,240,0.45), transparent 60%), radial-gradient(60% 50% at 0% 100%, rgba(255,158,107,0.16), transparent 60%), #17171c" }}>
        <div aria-hidden className="absolute inset-0 opacity-[0.07]" style={{ backgroundImage: "linear-gradient(#fff 1px, transparent 1px), linear-gradient(90deg, #fff 1px, transparent 1px)", backgroundSize: "44px 44px", maskImage: "radial-gradient(ellipse at 60% 40%, #000, transparent 70%)", WebkitMaskImage: "radial-gradient(ellipse at 60% 40%, #000, transparent 70%)" }} />
        <GlassCube size={96} className="absolute right-12 top-14" />
        <Sphere size={46} shade="peach" className="absolute right-[34%] top-[16%] float-y" />

        <Link href="/" className="relative flex items-center gap-2.5 w-fit">
          <span className="rounded-[10px]" style={{ boxShadow: "0 0 0 1px rgba(255,255,255,0.14)" }}><LogoMark size={32} /></span>
          <span className="text-[15px] font-semibold tracking-tight" style={{ color: "#fff" }}>CreatorAI Studio</span>
        </Link>

        <div className="relative space-y-10">
          <div className="space-y-5 max-w-[470px]">
            <h2 className="text-[40px] leading-[1.04] font-medium tracking-[-0.04em] text-balance" style={{ color: "#fff" }}>
              Your marketing team, <span className="font-display italic tracking-[-0.01em]" style={{ color: "#c9c3ff" }}>always on.</span>
            </h2>
            <ul className="space-y-3">
              {POINTS.map((p) => (
                <li key={p} className="flex items-center gap-3 text-[14px]" style={{ color: "rgba(255,255,255,0.72)" }}>
                  <span className="w-5 h-5 rounded-full flex items-center justify-center shrink-0" style={{ background: "rgba(255,255,255,0.1)", color: "#fff" }}>
                    <Check size={11} strokeWidth={3} />
                  </span>
                  {p}
                </li>
              ))}
            </ul>
          </div>
          <Preview />
        </div>

        <p className="relative text-[12px]" style={{ color: "rgba(255,255,255,0.45)" }}>
          <Link href="/terms" className="hover:text-[#fff] transition-colors">Terms</Link>
          <span className="mx-2">·</span>
          <Link href="/privacy" className="hover:text-[#fff] transition-colors">Privacy</Link>
        </p>
      </aside>

      {/* Form side */}
      <main className="relative flex items-center justify-center px-5 py-10 sm:p-10">
        <div className="w-full max-w-[390px] animate-in">
          <Link href="/" className="lg:hidden flex items-center gap-2.5 mb-10">
            <LogoMark size={34} />
            <span className="text-[15px] font-semibold tracking-tight" style={{ color: "var(--ink)" }}>CreatorAI Studio</span>
          </Link>
          <div className="mb-8">
            <h1 className="text-[30px] sm:text-[34px] leading-[1.08] font-medium tracking-[-0.035em]" style={{ color: "var(--ink)" }}>{title}</h1>
            {subtitle && <p className="text-[14.5px] mt-2" style={{ color: "var(--text-secondary)" }}>{subtitle}</p>}
          </div>
          {children}
          {footer && <p className="text-[13.5px] mt-8" style={{ color: "var(--text-muted)" }}>{footer}</p>}
        </div>
      </main>
    </div>
  );
}

export function GoogleIcon() {
  return (
    <svg viewBox="0 0 24 24" width="17" height="17" aria-hidden>
      <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" />
      <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" />
      <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z" />
      <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" />
    </svg>
  );
}

export function FieldLabel({ children, htmlFor }: { children: React.ReactNode; htmlFor?: string }) {
  return <label htmlFor={htmlFor} className="block text-[13px] font-medium mb-1.5" style={{ color: "var(--text-secondary)" }}>{children}</label>;
}

export function AuthDivider({ text = "or" }: { text?: string }) {
  return (
    <div className="flex items-center gap-3 my-5">
      <div className="flex-1 h-px" style={{ background: "var(--border)" }} />
      <span className="text-[12px]" style={{ color: "var(--text-muted)" }}>{text}</span>
      <div className="flex-1 h-px" style={{ background: "var(--border)" }} />
    </div>
  );
}

export function FormError({ text }: { text: string }) {
  return (
    <p className="text-[13px] rounded-lg px-3 py-2.5 animate-fade" role="alert" style={{ background: "rgba(217,54,62,0.06)", color: "#c02a33", border: "1px solid rgba(217,54,62,0.18)" }}>
      {text}
    </p>
  );
}

export function MethodSwitch({ value, onChange }: { value: "email" | "phone"; onChange: (v: "email" | "phone") => void }) {
  return (
    <div className="segmented w-full mb-5" role="group" aria-label="Sign-in method">
      <button type="button" className="flex-1" aria-pressed={value === "email"} onClick={() => onChange("email")}>Email</button>
      <button type="button" className="flex-1" aria-pressed={value === "phone"} onClick={() => onChange("phone")}>Mobile (SMS code)</button>
    </div>
  );
}

export function OtpFields({ phone, setPhone, otp, setOtp, otpSent, loading, onSend, onVerify }: {
  phone: string; setPhone: (v: string) => void;
  otp: string; setOtp: (v: string) => void;
  otpSent: boolean; loading: boolean;
  onSend: () => void; onVerify: () => void;
}) {
  return (
    <div className="space-y-4 animate-fade">
      <div>
        <FieldLabel htmlFor="auth-phone">Mobile number</FieldLabel>
        <div className="flex gap-2">
          <input id="auth-phone" type="tel" autoComplete="tel" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="98765 43210" className="input flex-1" />
          <button type="button" onClick={onSend} disabled={loading || !phone} className="btn-secondary shrink-0">
            {loading && !otpSent ? <span className="spinner" /> : otpSent ? "Resend" : "Send code"}
          </button>
        </div>
        <p className="text-[12px] mt-1.5" style={{ color: "var(--text-muted)" }}>
          For accounts that already have this mobile number verified.
        </p>
      </div>
      {otpSent && (
        <div className="animate-in">
          <FieldLabel htmlFor="auth-otp">Verification code</FieldLabel>
          <input id="auth-otp" type="text" inputMode="numeric" autoComplete="one-time-code" maxLength={10} value={otp} onChange={(e) => setOtp(e.target.value.replace(/\D/g, ""))} placeholder="123456" className="input tracking-[0.3em] font-mono" />
          <button type="button" onClick={onVerify} disabled={loading || !otp} className="btn-primary w-full justify-center py-2.5 mt-4">
            {loading ? <span className="spinner" /> : "Verify and continue"}
          </button>
        </div>
      )}
    </div>
  );
}
