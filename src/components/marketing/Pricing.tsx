"use client";

import { useState } from "react";
import Link from "next/link";
import { AnimatePresence, motion } from "framer-motion";
import { ArrowRight, Check, Rocket, Wrench } from "lucide-react";
import { EASE } from "@/components/marketing/primitives";

interface Feature { text: string; kind?: "spend" | "note" }
interface Plan { name: string; tag?: string; price: string; desc: string; features: Feature[]; cta: string; featured?: boolean }

const MANAGED: Plan[] = [
  {
    name: "Monthly Growth Pack", tag: "Most Popular For SMBs", price: "₹10,000", featured: true,
    desc: "Full-service hands-off content & 10-day Meta ad campaign.",
    features: [
      { text: "8 Custom Social Media Posts (IG, FB, LinkedIn)" },
      { text: "8 Viral Video Reel Scripts & Hooks" },
      { text: "₹5,000 Meta Ad Spend included (₹500/day)", kind: "spend" },
      { text: "10-Day Brand Awareness / Leads Campaign" },
      { text: "20,000 AI Platform Tokens" },
      { text: "Zero Meta setup required by client" },
    ],
    cta: "Get Started with ₹10k Pack",
  },
  {
    name: "Clickable & Traffic Plan", tag: "Website Traffic", price: "₹15,000",
    desc: "Engineered to drive qualified visitors & store purchases.",
    features: [
      { text: "15 High-converting Social Posts with CTA" },
      { text: "10 Video Reels with Link-in-Bio hooks" },
      { text: "₹7,500 Meta Ad Spend included", kind: "spend" },
      { text: "High-CTR Clickable Ads Setup" },
      { text: "Pixel & UTM Conversion Tracking" },
      { text: "35,000 AI Platform Tokens" },
    ],
    cta: "Choose Traffic Plan",
  },
  {
    name: "App Download & Install Plan", tag: "Mobile Apps", price: "₹25,000",
    desc: "Dedicated to driving iOS & Android verified installs.",
    features: [
      { text: "20 App Promo Posts + 15 Viral Reels" },
      { text: "₹12,000 Meta Ad Spend included", kind: "spend" },
      { text: "App Store & Play Store Deep Linking" },
      { text: "Cost-Per-Install (CPI) Optimization" },
      { text: "60,000 AI Platform Tokens" },
      { text: "Dedicated Growth Strategy Support" },
    ],
    cta: "Choose App Install Plan",
  },
];

const SOFTWARE: Plan[] = [
  {
    name: "Apprentice", price: "₹999", desc: "For creators managing their own cards on Meta.",
    features: [
      { text: "8,500 credits / month" },
      { text: "Claude Copilot Prompt access" },
      { text: "1-Click Meta Campaign builder" },
      { text: "You pay Meta directly on your card", kind: "note" },
    ],
    cta: "Subscribe Apprentice",
  },
  {
    name: "Artisan Pro", tag: "Creator Favorite", price: "₹1,999", featured: true, desc: "For active businesses & studios.",
    features: [
      { text: "25,000 credits / month" },
      { text: "Video Reels (Kling AI model)" },
      { text: "Auto-publishing to IG & FB" },
      { text: "You pay Meta directly on your card", kind: "note" },
    ],
    cta: "Subscribe Artisan",
  },
  {
    name: "Maestro Agency", price: "₹3,999", desc: "For agencies managing client accounts.",
    features: [
      { text: "60,000 credits / month" },
      { text: "Multi-brand workspace & White-label" },
      { text: "Dedicated priority generation queue" },
      { text: "You pay Meta directly on your card", kind: "note" },
    ],
    cta: "Subscribe Maestro",
  },
];

function PlanCard({ plan, index }: { plan: Plan; index: number }) {
  const dark = plan.featured;
  const fg = dark ? "#fff" : "var(--ink)";
  const sub = dark ? "rgba(255,255,255,0.62)" : "var(--text-secondary)";
  return (
    <motion.div
      initial={{ opacity: 0, y: 24 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -12 }}
      transition={{ duration: 0.55, ease: EASE, delay: index * 0.07 }}
      className={`relative rounded-[26px] p-7 flex flex-col ${dark ? "lg:-my-4 lg:py-11" : ""}`}
      style={dark
        ? { background: "radial-gradient(120% 80% at 100% 0%, rgba(106,94,240,0.45), transparent 55%), #17171c", boxShadow: "0 50px 90px -40px rgba(23,23,28,0.6)" }
        : { background: "#fff", border: "1px solid rgba(23,23,28,0.08)", boxShadow: "0 1px 2px rgba(23,23,28,0.04)" }}
    >
      <div className="flex items-center justify-between gap-3 min-h-[24px]">
        <h3 className="text-[15px] font-semibold tracking-[-0.01em]" style={{ color: fg }}>{plan.name}</h3>
        {plan.tag && (
          <span className="text-[10.5px] font-semibold px-2.5 py-1 rounded-full whitespace-nowrap" style={dark ? { background: "rgba(255,255,255,0.12)", color: "#fff" } : { background: "var(--bg-inset)", color: "var(--text-secondary)", border: "1px solid var(--border)" }}>
            {plan.tag}
          </span>
        )}
      </div>
      <div className="mt-6 flex items-baseline gap-1.5">
        <span className="text-[44px] leading-none font-medium tracking-[-0.045em] tabular-nums" style={{ color: fg }}>{plan.price}</span>
        <span className="text-[13px]" style={{ color: sub }}>/ month</span>
      </div>
      <p className="mt-3 text-[13.5px] leading-relaxed" style={{ color: sub }}>{plan.desc}</p>

      <ul className="mt-6 pt-6 space-y-3 flex-1" style={{ borderTop: `1px solid ${dark ? "rgba(255,255,255,0.1)" : "var(--border)"}` }}>
        {plan.features.map((f) => {
          const spend = f.kind === "spend";
          const note = f.kind === "note";
          return (
            <li key={f.text} className="flex items-start gap-2.5 text-[13.5px] leading-snug" style={{ color: spend ? (dark ? "#7ee2bb" : "#08805a") : note ? (dark ? "#c9c3ff" : "var(--accent-text)") : dark ? "rgba(255,255,255,0.86)" : "var(--text-primary)", fontWeight: spend ? 600 : 400 }}>
              <span className="mt-[1px] w-[18px] h-[18px] rounded-full flex items-center justify-center shrink-0" style={{ background: dark ? "rgba(255,255,255,0.12)" : spend ? "rgba(14,159,110,0.1)" : "var(--bg-inset)" }}>
                <Check size={11} strokeWidth={3} />
              </span>
              {f.text}
            </li>
          );
        })}
      </ul>

      <Link
        href="/auth/signup"
        className={`mt-8 w-full py-3 text-[14px] group ${dark ? "" : "btn-secondary"}`}
        style={dark ? { display: "inline-flex", alignItems: "center", justifyContent: "center", gap: 8, borderRadius: 999, background: "#fff", color: "#17171c", fontWeight: 560, boxShadow: "0 10px 24px -10px rgba(0,0,0,0.5)" } : undefined}
      >
        {plan.cta} <ArrowRight size={15} className="transition-transform group-hover:translate-x-0.5" />
      </Link>
    </motion.div>
  );
}

export default function Pricing() {
  const [mode, setMode] = useState<"managed" | "software">("managed");
  const plans = mode === "managed" ? MANAGED : SOFTWARE;
  const options = [
    { key: "managed" as const, label: "All-Inclusive Bundles", hint: "Pay Once in Wallet", icon: <Rocket size={14} /> },
    { key: "software" as const, label: "Software Only", hint: "You Pay Meta Directly", icon: <Wrench size={14} /> },
  ];

  return (
    <div>
      <div className="flex justify-center">
        <div className="relative inline-flex p-1.5 rounded-full" role="group" aria-label="Pricing model" style={{ background: "rgba(23,23,28,0.05)", border: "1px solid var(--border)" }}>
          {options.map((o) => {
            const active = mode === o.key;
            return (
              <button key={o.key} onClick={() => setMode(o.key)} aria-pressed={active} className="relative px-4 sm:px-6 py-2.5 rounded-full text-[13px] font-medium flex items-center gap-2 transition-colors" style={{ color: active ? "#fff" : "var(--text-secondary)" }}>
                {active && <motion.span layoutId="pricing-pill" className="absolute inset-0 rounded-full" style={{ background: "var(--ink)", boxShadow: "0 8px 18px -8px rgba(23,23,28,0.6)" }} transition={{ type: "spring", stiffness: 420, damping: 34 }} />}
                <span className="relative flex items-center gap-2">
                  {o.icon}
                  <span>{o.label}<span className="hidden sm:inline opacity-70"> ({o.hint})</span></span>
                </span>
              </button>
            );
          })}
        </div>
      </div>

      <div className="mt-14 grid md:grid-cols-3 gap-5 items-stretch">
        <AnimatePresence mode="popLayout" initial={false}>
          {plans.map((p, i) => <PlanCard key={`${mode}-${p.name}`} plan={p} index={i} />)}
        </AnimatePresence>
      </div>
    </div>
  );
}
