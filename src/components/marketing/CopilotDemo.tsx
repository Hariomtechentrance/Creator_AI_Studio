"use client";

import { useState } from "react";
import Link from "next/link";
import { AnimatePresence, motion } from "framer-motion";
import { ArrowRight, Flame } from "lucide-react";
import { EASE, Heading, Eyebrow, Reveal, Ring, useInViewOnce, useTypewriter } from "@/components/marketing/primitives";

const PROMPT = "Create our 1-month growth bundle: 8 engaging Instagram & Facebook posts, 8 high-retention reel scripts for our organic coffee brand, and a 10-day Meta Ads campaign with ₹500 daily budget targeting metro cities.";

const TABS = [
  { key: "posts", label: "8 Social Posts Generated" },
  { key: "reels", label: "8 Viral Reels & Hooks" },
  { key: "ad", label: "Meta Ad Campaign (₹500/day)" },
] as const;

export default function CopilotDemo() {
  const [tab, setTab] = useState<(typeof TABS)[number]["key"]>("posts");
  const { ref, inView } = useInViewOnce<HTMLDivElement>();
  const { shown, done } = useTypewriter(PROMPT, inView, 12);

  return (
    <section id="copilot" className="relative px-4 sm:px-6 py-24 sm:py-32 scroll-mt-24">
      <div className="mx-auto max-w-6xl grid grid-cols-[minmax(0,1fr)] lg:grid-cols-[minmax(0,0.8fr)_minmax(0,1.2fr)] gap-12 lg:gap-16 items-center">
        <Reveal className="space-y-5">
          <Eyebrow>Claude Copilot Prompt Bar</Eyebrow>
          <Heading lead="A month of marketing," finish="from a single prompt." />
          <p className="text-[16px] leading-[1.7] max-w-md" style={{ color: "var(--text-secondary)" }}>
            Our backend Claude engine writes custom copy, generates visual prompts, crafts viral reel hooks, and selects optimal Meta ad targeting.
          </p>
          <Link href="/auth/signup" className="inline-flex items-center gap-1.5 text-[14px] font-medium group" style={{ color: "var(--ink)" }}>
            Open Studio Now <ArrowRight size={15} className="transition-transform group-hover:translate-x-0.5" />
          </Link>
        </Reveal>

        <Reveal delay={0.1} className="relative">
          <Ring size={150} shade="peach" className="absolute -bottom-16 -left-16 hidden sm:block" />
          <div ref={ref} className="relative rounded-[24px] overflow-hidden" style={{ background: "#fff", border: "1px solid rgba(23,23,28,0.08)", boxShadow: "0 60px 120px -50px rgba(23,23,28,0.35), 0 12px 28px -16px rgba(23,23,28,0.12)" }}>
            <div className="flex items-center gap-1.5 px-4 h-11" style={{ borderBottom: "1px solid var(--border)", background: "#fbfaf7" }}>
              <span className="w-3 h-3 rounded-full" style={{ background: "#ff6159" }} />
              <span className="w-3 h-3 rounded-full" style={{ background: "#ffbd2e" }} />
              <span className="w-3 h-3 rounded-full" style={{ background: "#28c840" }} />
              <span className="ml-3 text-[12px] font-medium" style={{ color: "var(--text-muted)" }}>Live Studio Interface Preview</span>
              <span className="ml-auto flex items-center gap-1.5 text-[11px] font-medium" style={{ color: "#08805a" }}>
                <span className="w-1.5 h-1.5 rounded-full pulse-dot" style={{ background: "#0e9f6e", color: "#0e9f6e" }} /> Live
              </span>
            </div>

            <div className="p-4 sm:p-6 space-y-5">
              <div className="rounded-2xl p-4" style={{ background: "var(--bg-inset)", border: "1px solid var(--border)" }}>
                <p className="text-[11px] font-mono mb-2" style={{ color: "var(--text-muted)" }}>User prompt:</p>
                <p className={`text-[14px] leading-relaxed min-h-[66px] ${done ? "" : "caret"}`} style={{ color: "var(--ink)" }}>&ldquo;{shown}{done && "”"}</p>
              </div>

              <motion.div initial={{ opacity: 0 }} animate={{ opacity: done ? 1 : 0.35 }} transition={{ duration: 0.5 }}>
                <div className="tabs" role="tablist">
                  {TABS.map((t) => (
                    <button key={t.key} role="tab" aria-selected={tab === t.key} onClick={() => setTab(t.key)} className="tab">{t.label}</button>
                  ))}
                </div>

                <div className="pt-4 min-h-[150px]">
                  <AnimatePresence mode="wait">
                    <motion.div key={tab} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -6 }} transition={{ duration: 0.3, ease: EASE }}>
                      {tab === "posts" && (
                        <div className="grid sm:grid-cols-2 gap-3">
                          {[
                            { tag: "Post #1 · Instagram & FB", title: "Morning Brew Perfection", body: "Start your day with ethically sourced Arabica beans roasted to chocolatey perfection. No bitterness, pure morning energy. #ArtisanCoffee #DeployraGrowth" },
                            { tag: "Post #2 · Instagram & LinkedIn", title: "Behind The Roast Process", body: "Meet the farmers behind your cup. Our single-origin harvest supports 200+ local farming families across Coorg and Chikmagalur." },
                          ].map((p) => (
                            <div key={p.tag} className="p-4 rounded-2xl space-y-1.5" style={{ border: "1px solid var(--border)" }}>
                              <span className="text-[10.5px] font-semibold uppercase tracking-wide" style={{ color: "var(--accent-text)" }}>{p.tag}</span>
                              <h4 className="text-[13.5px] font-semibold" style={{ color: "var(--ink)" }}>{p.title}</h4>
                              <p className="text-[12.5px] leading-relaxed line-clamp-3" style={{ color: "var(--text-secondary)" }}>{p.body}</p>
                            </div>
                          ))}
                        </div>
                      )}
                      {tab === "reels" && (
                        <div className="p-4 rounded-2xl space-y-3" style={{ border: "1px solid var(--border)" }}>
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="text-[12px] font-semibold" style={{ color: "var(--ink)" }}>Reel #1 · 15 Seconds High Retention</span>
                            <span className="text-[11px]" style={{ color: "var(--text-muted)" }}>9:16 Vertical Video</span>
                          </div>
                          <div className="p-3 rounded-xl text-[12.5px]" style={{ background: "rgba(255,158,107,0.1)", border: "1px solid rgba(255,158,107,0.25)", color: "var(--ink)" }}>
                            <span className="font-semibold flex items-center gap-1.5 mb-1" style={{ color: "#c4532a" }}><Flame size={13} /> Hook (0-3s):</span>
                            &ldquo;Most people ruin their morning coffee in the first 10 seconds—here is the fix.&rdquo;
                          </div>
                          <p className="text-[12.5px]" style={{ color: "var(--text-secondary)" }}>Spoken Voiceover: &ldquo;Pour cold water? Wrong. Using boiling 100°C water burns the roast...&rdquo;</p>
                        </div>
                      )}
                      {tab === "ad" && (
                        <div className="p-4 rounded-2xl space-y-2" style={{ border: "1px solid rgba(61,107,227,0.2)", background: "rgba(61,107,227,0.04)" }}>
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="text-[12px] font-semibold" style={{ color: "#2c60d8" }}>Ready to Launch on Meta Ads</span>
                            <span className="text-[12px] font-semibold" style={{ color: "#08805a" }}>₹500 / Day (10 Days)</span>
                          </div>
                          <p className="text-[13px] font-semibold" style={{ color: "var(--ink)" }}>Headline: &ldquo;Freshly Roasted Single-Origin Coffee Delivered Free&rdquo;</p>
                          <p className="text-[12.5px]" style={{ color: "var(--text-secondary)" }}>Audience: Mumbai, Bengaluru, Delhi · Ages 22–45 · CTA: Shop Now / Get Offer</p>
                        </div>
                      )}
                    </motion.div>
                  </AnimatePresence>
                </div>
              </motion.div>
            </div>
          </div>
        </Reveal>
      </div>
    </section>
  );
}
