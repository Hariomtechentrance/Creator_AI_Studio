"use client";

import { useCallback, useState } from "react";
import Link from "next/link";
import { AnimatePresence, motion, useMotionValue, useReducedMotion, useSpring, useTransform } from "framer-motion";
import { ArrowLeft, ArrowRight } from "lucide-react";
import { EASE } from "@/components/marketing/primitives";
import { AdsVisual, ContentVisual, GbpVisual, LeadsVisual } from "@/components/marketing/HeroVisuals";

const SLIDES = [
  {
    key: "content",
    tab: "Content",
    eyebrow: "Content studio",
    lead: "Create videos, write posts and launch social ads from",
    finish: "one prompt.",
    body: "Stop switching between copywriting tools, video editors, and complicated Meta Ads Manager. Give a single prompt—Deployra CreatorAI writes your posts, generates viral reel scripts, and deploys high-converting Meta campaigns in 60 seconds.",
    tint: ["rgba(106,94,240,0.22)", "rgba(255,158,107,0.2)"],
  },
  {
    key: "ads",
    tab: "Ads",
    eyebrow: "Meta & Google Ads",
    lead: "Launch campaigns that are",
    finish: "reviewed every day.",
    body: "Launch awareness, website traffic, app install, or lead campaigns directly to Meta Ads Manager with safe paused review. Each day the numbers are checked, so you know what to scale and what to stop.",
    tint: ["rgba(61,107,227,0.2)", "rgba(106,94,240,0.18)"],
  },
  {
    key: "gbp",
    tab: "Business Profile",
    eyebrow: "Google Business Profile",
    lead: "Every review answered, every photo",
    finish: "turned into a post.",
    body: "Connect your Google Business Profile once. Replies are written in your tone, four- and five-star reviews can be answered automatically, and new product photos become posts ready to publish.",
    tint: ["rgba(47,191,138,0.2)", "rgba(61,107,227,0.14)"],
  },
  {
    key: "leads",
    tab: "Leads",
    eyebrow: "Lead CRM & AI qualification",
    lead: "Capture every enquiry and",
    finish: "follow up in seconds.",
    body: "Capture incoming ad enquiries, score lead quality with AI, and trigger instant WhatsApp or email follow-ups.",
    tint: ["rgba(255,158,107,0.2)", "rgba(106,94,240,0.16)"],
  },
] as const;

const DURATION_MS = 7000;

export default function HeroSlider() {
  const reduce = useReducedMotion();
  const [index, setIndex] = useState(0);
  const [dir, setDir] = useState(1);
  const [paused, setPaused] = useState(false);
  const slide = SLIDES[index];

  const go = useCallback((next: number, direction?: number) => {
    const n = (next + SLIDES.length) % SLIDES.length;
    setDir(direction ?? (n > index ? 1 : -1));
    setIndex(n);
  }, [index]);

  // Pointer-driven tilt for the 3D scene.
  const px = useMotionValue(0);
  const py = useMotionValue(0);
  const sx = useSpring(px, { stiffness: 120, damping: 18, mass: 0.6 });
  const sy = useSpring(py, { stiffness: 120, damping: 18, mass: 0.6 });
  const rotateY = useTransform(sx, [-0.5, 0.5], [-26, -4]);
  const rotateX = useTransform(sy, [-0.5, 0.5], [16, 4]);

  const onPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (reduce || e.pointerType !== "mouse") return;
    const r = e.currentTarget.getBoundingClientRect();
    px.set((e.clientX - r.left) / r.width - 0.5);
    py.set((e.clientY - r.top) / r.height - 0.5);
  };
  const resetTilt = () => { px.set(0); py.set(0); };

  const Visual = slide.key === "content" ? ContentVisual : slide.key === "ads" ? AdsVisual : slide.key === "gbp" ? GbpVisual : LeadsVisual;

  return (
    <section className="relative px-3 sm:px-5 pt-5 sm:pt-7" aria-roledescription="carousel" aria-label="Product highlights">
      <div className="mx-auto max-w-[1240px]">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-4 px-1">
          <span className="inline-flex items-center gap-2 pl-1.5 pr-3.5 py-1.5 rounded-full text-[12px] font-medium" style={{ background: "#fff", border: "1px solid var(--border)", color: "var(--text-secondary)", boxShadow: "var(--shadow-sm)" }}>
            <span className="px-2 py-0.5 rounded-full text-[10.5px] font-semibold" style={{ background: "var(--ink)", color: "#fff" }}>New</span>
            Built-in Claude AI &amp; Meta Ads API · No Anthropic Keys Required
          </span>
          <span className="hidden md:inline text-[12px] tabular-nums" style={{ color: "var(--text-muted)" }}>
            {String(index + 1).padStart(2, "0")} / {String(SLIDES.length).padStart(2, "0")}
          </span>
        </div>

        <div
          className="relative rounded-[28px] sm:rounded-[40px] overflow-hidden"
          style={{ background: "linear-gradient(180deg,#ffffff 0%,#fbfaf7 100%)", border: "1px solid rgba(23,23,28,0.07)", boxShadow: "0 50px 100px -50px rgba(23,23,28,0.28), inset 0 1px 0 #fff" }}
          onMouseEnter={() => setPaused(true)}
          onMouseLeave={() => { setPaused(false); resetTilt(); }}
          onPointerMove={onPointerMove}
          onKeyDown={(e) => { if (e.key === "ArrowRight") go(index + 1, 1); if (e.key === "ArrowLeft") go(index - 1, -1); }}
        >
          {/* Ambient colour that shifts with the slide */}
          <motion.div
            aria-hidden
            className="absolute inset-0 pointer-events-none"
            animate={{ background: `radial-gradient(60% 70% at 88% 30%, ${slide.tint[0]}, transparent 70%), radial-gradient(50% 60% at 60% 100%, ${slide.tint[1]}, transparent 70%)` }}
            transition={{ duration: 1.2, ease: "easeOut" }}
          />
          <div aria-hidden className="absolute inset-0 grid-bg opacity-70 pointer-events-none" />

          <motion.div
            className="relative grid grid-cols-[minmax(0,1fr)] lg:grid-cols-[minmax(0,1fr)_minmax(0,1.08fr)] items-center gap-4 lg:gap-6 px-6 sm:px-10 lg:px-14 pt-9 sm:pt-14 lg:pt-16 pb-4 lg:pb-10 lg:min-h-[580px] touch-pan-y"
            drag={reduce ? false : "x"}
            dragConstraints={{ left: 0, right: 0 }}
            dragElastic={0.12}
            dragSnapToOrigin
            onDragEnd={(_, info) => {
              if (info.offset.x < -60) go(index + 1, 1);
              else if (info.offset.x > 60) go(index - 1, -1);
            }}
          >
            <div className="relative min-h-[330px] sm:min-h-[300px] lg:min-h-0">
              <AnimatePresence mode="wait" custom={dir} initial={false}>
                <motion.div
                  key={slide.key}
                  custom={dir}
                  initial={reduce ? false : { opacity: 0, x: 36 * dir, filter: "blur(6px)" }}
                  animate={{ opacity: 1, x: 0, filter: "blur(0px)" }}
                  exit={reduce ? { opacity: 0 } : { opacity: 0, x: -36 * dir, filter: "blur(6px)" }}
                  transition={{ duration: 0.55, ease: EASE }}
                >
                  <span className="inline-flex items-center gap-2 text-[12.5px] font-medium" style={{ color: "var(--text-secondary)" }}>
                    <span className="tabular-nums" style={{ color: "var(--accent)" }}>0{index + 1}</span>
                    <span className="w-6 h-px" style={{ background: "var(--border-strong)" }} />
                    {slide.eyebrow}
                  </span>
                  <h1 className="mt-5 text-[36px] sm:text-[50px] lg:text-[58px] leading-[1.03] tracking-[-0.042em] font-medium text-balance" style={{ color: "var(--ink)" }}>
                    {slide.lead} <span className="font-display italic tracking-[-0.015em]" style={{ color: "var(--accent-text)" }}>{slide.finish}</span>
                  </h1>
                  <p className="mt-5 text-[15px] sm:text-[16.5px] leading-[1.65] max-w-[520px] text-pretty" style={{ color: "var(--text-secondary)" }}>{slide.body}</p>
                  <div className="mt-8 flex flex-wrap items-center gap-3">
                    <Link href="/auth/signup" className="btn-primary px-6 py-3.5 text-[14.5px] group">
                      Start Creating Free <ArrowRight size={16} className="transition-transform group-hover:translate-x-0.5" />
                    </Link>
                    <a href="#pricing" className="btn-secondary px-6 py-3.5 text-[14.5px]">View Plans &amp; Bundles</a>
                  </div>
                </motion.div>
              </AnimatePresence>
            </div>

            {/* 3D scene */}
            <div className="relative h-[330px] sm:h-[440px] lg:h-[500px] -mx-2 sm:mx-0" style={{ perspective: 1500 }}>
              <motion.div className="absolute inset-0" style={{ rotateX, rotateY, transformStyle: "preserve-3d" }}>
                <AnimatePresence mode="wait" initial={false}>
                  <motion.div
                    key={slide.key}
                    className="absolute inset-0"
                    style={{ transformStyle: "preserve-3d" }}
                    initial={reduce ? false : { opacity: 0, rotateY: 22 * dir, z: -120 }}
                    animate={{ opacity: 1, rotateY: 0, z: 0 }}
                    exit={reduce ? { opacity: 0 } : { opacity: 0, rotateY: -22 * dir, z: -120 }}
                    transition={{ duration: 0.6, ease: EASE }}
                  >
                    <Visual active />
                  </motion.div>
                </AnimatePresence>
              </motion.div>
            </div>
          </motion.div>

          {/* Slide controls: labelled progress tabs + arrows */}
          <div className="relative flex items-end gap-3 sm:gap-6 px-6 sm:px-10 lg:px-14 pb-6 sm:pb-9">
            <div role="tablist" aria-label="Choose a highlight" className="flex-1 grid grid-cols-4 gap-2 sm:gap-5">
              {SLIDES.map((s, i) => {
                const active = i === index;
                return (
                  <button key={s.key} role="tab" aria-selected={active} onClick={() => go(i)} className="group text-left">
                    <span className="hidden sm:block text-[12.5px] font-medium mb-2.5 transition-colors truncate" style={{ color: active ? "var(--ink)" : "var(--text-muted)" }}>{s.tab}</span>
                    <span className="block h-[3px] rounded-full overflow-hidden" style={{ background: "rgba(23,23,28,0.09)" }}>
                      {active && !reduce && (
                        <span
                          key={`${s.key}-${index}`}
                          className="block h-full rounded-full"
                          style={{ background: "var(--ink)", animation: `hero-progress ${DURATION_MS}ms linear forwards`, animationPlayState: paused ? "paused" : "running" }}
                          onAnimationEnd={() => go(index + 1, 1)}
                        />
                      )}
                      {active && reduce && <span className="block h-full w-full rounded-full" style={{ background: "var(--ink)" }} />}
                    </span>
                  </button>
                );
              })}
            </div>
            <div className="flex gap-2 shrink-0">
              <button onClick={() => go(index - 1, -1)} className="w-10 h-10 sm:w-11 sm:h-11 rounded-full flex items-center justify-center transition-all hover:-translate-x-0.5" style={{ background: "#fff", border: "1px solid var(--border-light)", boxShadow: "var(--shadow-sm)" }} aria-label="Previous highlight">
                <ArrowLeft size={16} />
              </button>
              <button onClick={() => go(index + 1, 1)} className="w-10 h-10 sm:w-11 sm:h-11 rounded-full flex items-center justify-center transition-all hover:translate-x-0.5" style={{ background: "var(--ink)", color: "#fff", boxShadow: "0 8px 18px -8px rgba(23,23,28,0.6)" }} aria-label="Next highlight">
                <ArrowRight size={16} />
              </button>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
