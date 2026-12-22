"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { AnimatePresence, motion } from "framer-motion";
import { ArrowRight, ArrowUpRight } from "lucide-react";
import { LogoMark } from "@/components/layout/LogoMark";
import { EASE } from "@/components/marketing/primitives";

const LINKS = [
  { href: "#features", label: "Features" },
  { href: "#how-it-works", label: "How It Works" },
  { href: "#copilot", label: "Claude Copilot" },
  { href: "#pricing", label: "Plans & Pricing" },
  { href: "#contact", label: "Contact" },
];

function Brand() {
  return (
    <Link href="/" className="flex items-center gap-2.5 shrink-0" aria-label="Deployra CreatorAI home">
      <LogoMark size={32} />
      <span className="leading-none">
        <span className="flex items-center gap-1.5">
          <span className="text-[15px] font-semibold tracking-[-0.02em]" style={{ color: "var(--ink)" }}>Deployra CreatorAI</span>
          <span className="text-[9.5px] font-semibold px-1.5 py-[3px] rounded-md tracking-wide" style={{ background: "var(--ink)", color: "#fff" }}>PRO</span>
        </span>
        <span className="hidden sm:block text-[10.5px] mt-1" style={{ color: "var(--text-muted)" }}>By Deployra Private Limited (deployra.in)</span>
      </span>
    </Link>
  );
}

export default function SiteNav() {
  const [open, setOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 12);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  useEffect(() => {
    if (!open) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    window.addEventListener("keydown", onKey);
    const mq = window.matchMedia("(min-width: 1024px)");
    const onMq = () => { if (mq.matches) setOpen(false); };
    mq.addEventListener("change", onMq);
    return () => { document.body.style.overflow = prev; window.removeEventListener("keydown", onKey); mq.removeEventListener("change", onMq); };
  }, [open]);

  return (
    <>
      {/* Announcement */}
      <div className="relative z-50 px-4 py-2 text-[11.5px] sm:text-[12px] flex items-center justify-center gap-2 sm:gap-3 text-center" style={{ background: "var(--ink)", color: "rgba(255,255,255,0.72)" }}>
        <span className="hidden sm:inline px-2 py-0.5 rounded-full text-[10px] font-semibold uppercase tracking-wider" style={{ background: "rgba(255,255,255,0.12)", color: "#fff" }}>Official Deployra Product</span>
        <span>
          Developed &amp; Maintained by <strong className="font-medium" style={{ color: "#fff" }}>Deployra Private Limited</strong>
          <span className="hidden sm:inline"> (<a href="https://deployra.in" target="_blank" rel="noreferrer" className="underline underline-offset-2 hover:opacity-80" style={{ color: "#fff" }}>deployra.in</a>)</span>
        </span>
        <ArrowRight size={12} className="hidden sm:inline" />
      </div>

      {/* Floating bar */}
      <header className="sticky top-0 z-50 px-3 sm:px-5 pt-3">
        <div
          className="mx-auto max-w-6xl flex items-center justify-between gap-3 h-[60px] pl-4 pr-2.5 sm:pl-5 rounded-full transition-all duration-500"
          style={{
            background: scrolled || open ? "rgba(255,255,255,0.82)" : "rgba(255,255,255,0.55)",
            backdropFilter: "blur(18px) saturate(170%)",
            WebkitBackdropFilter: "blur(18px) saturate(170%)",
            border: "1px solid rgba(23,23,28,0.08)",
            boxShadow: scrolled ? "0 12px 32px -16px rgba(23,23,28,0.25), 0 1px 0 rgba(255,255,255,0.8) inset" : "0 1px 0 rgba(255,255,255,0.8) inset",
          }}
        >
          <Brand />

          <nav className="hidden lg:flex items-center gap-1" aria-label="Primary">
            {LINKS.map((l) => (
              <a key={l.href} href={l.href} className="px-3.5 py-2 rounded-full text-[13.5px] transition-colors hover:bg-[rgba(23,23,28,0.05)]" style={{ color: "var(--text-secondary)" }}>
                {l.label}
              </a>
            ))}
          </nav>

          <div className="flex items-center gap-1.5">
            <Link href="/auth/login" className="hidden sm:inline-flex btn-ghost text-[13.5px]">Sign In</Link>
            <Link href="/auth/signup" className="hidden sm:inline-flex btn-primary text-[13.5px] py-2.5 group">
              Get Started Free <ArrowRight size={14} className="transition-transform group-hover:translate-x-0.5" />
            </Link>

            {/* Hamburger: three lines that fold into an X */}
            <button
              onClick={() => setOpen((v) => !v)}
              className="lg:hidden relative w-11 h-11 rounded-full flex items-center justify-center transition-colors"
              style={{ background: open ? "var(--ink)" : "rgba(23,23,28,0.05)" }}
              aria-label={open ? "Close menu" : "Open menu"}
              aria-expanded={open}
              aria-controls="site-menu"
            >
              <span className="relative w-[18px] h-3 block">
                <span className="absolute left-0 h-[1.6px] w-full rounded-full transition-all duration-300" style={{ top: open ? 5 : 0, transform: open ? "rotate(45deg)" : "none", background: open ? "#fff" : "var(--ink)" }} />
                <span className="absolute left-0 top-[5px] h-[1.6px] rounded-full transition-all duration-300" style={{ width: open ? 0 : "100%", opacity: open ? 0 : 1, background: "var(--ink)" }} />
                <span className="absolute left-0 h-[1.6px] rounded-full transition-all duration-300" style={{ top: open ? 5 : 10, width: open ? "100%" : "62%", transform: open ? "rotate(-45deg)" : "none", background: open ? "#fff" : "var(--ink)" }} />
              </span>
            </button>
          </div>
        </div>
      </header>

      {/* Mobile menu */}
      <AnimatePresence>
        {open && (
          <motion.div
            id="site-menu"
            className="lg:hidden fixed inset-0 z-40 pt-[120px] px-5 pb-8 flex flex-col overflow-y-auto"
            style={{ background: "rgba(246,245,241,0.97)", backdropFilter: "blur(20px)", WebkitBackdropFilter: "blur(20px)" }}
            initial={{ clipPath: "circle(0% at calc(100% - 44px) 64px)" }}
            animate={{ clipPath: "circle(150% at calc(100% - 44px) 64px)" }}
            exit={{ clipPath: "circle(0% at calc(100% - 44px) 64px)" }}
            transition={{ duration: 0.6, ease: EASE }}
          >
            <nav className="flex flex-col" aria-label="Mobile">
              {LINKS.map((l, i) => (
                <motion.a
                  key={l.href}
                  href={l.href}
                  onClick={() => setOpen(false)}
                  className="group flex items-center justify-between py-4 border-b"
                  style={{ borderColor: "var(--border)" }}
                  initial={{ opacity: 0, y: 18 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.5, ease: EASE, delay: 0.12 + i * 0.05 }}
                >
                  <span className="flex items-baseline gap-4">
                    <span className="text-[12px] tabular-nums" style={{ color: "var(--text-muted)" }}>0{i + 1}</span>
                    <span className="font-display text-[34px] leading-none" style={{ color: "var(--ink)" }}>{l.label}</span>
                  </span>
                  <ArrowUpRight size={20} className="transition-transform group-active:translate-x-0.5" style={{ color: "var(--text-muted)" }} />
                </motion.a>
              ))}
            </nav>
            <motion.div className="mt-auto pt-10 grid grid-cols-2 gap-2.5" initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.5, ease: EASE, delay: 0.4 }}>
              <Link href="/auth/login" className="btn-secondary py-3.5 text-[14px]">Sign In</Link>
              <Link href="/auth/signup" className="btn-primary py-3.5 text-[14px]">Get Started Free</Link>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}
