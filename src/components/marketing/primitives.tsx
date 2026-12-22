"use client";

import { useEffect, useRef, useState } from "react";
import { motion, useInView, useReducedMotion } from "framer-motion";

export const EASE = [0.16, 1, 0.3, 1] as const;

/** Fades and lifts its children into view once, as the page scrolls. */
export function Reveal({ children, delay = 0, y = 24, className, as = "div" }: { children: React.ReactNode; delay?: number; y?: number; className?: string; as?: "div" | "li" | "section" }) {
  const reduce = useReducedMotion();
  const Comp = as === "li" ? motion.li : as === "section" ? motion.section : motion.div;
  return (
    <Comp
      className={className}
      initial={reduce ? false : { opacity: 0, y }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, margin: "-60px" }}
      transition={{ duration: 0.8, ease: EASE, delay }}
    >
      {children}
    </Comp>
  );
}

/** Types `text` out once `start` is true. Returns the visible part and whether it has finished. */
export function useTypewriter(text: string, start: boolean, msPerChar = 14) {
  const reduce = useReducedMotion();
  const [n, setN] = useState(0);
  useEffect(() => {
    if (!start || reduce) return;
    const id = window.setInterval(() => {
      setN((v) => {
        if (v >= text.length) { window.clearInterval(id); return v; }
        return v + 1;
      });
    }, msPerChar);
    return () => window.clearInterval(id);
  }, [text, start, msPerChar, reduce]);
  const count = reduce && start ? text.length : n;
  return { shown: text.slice(0, count), done: count >= text.length };
}

export function useInViewOnce<T extends Element>() {
  const ref = useRef<T>(null);
  const inView = useInView(ref, { once: true, margin: "-80px" });
  return { ref, inView };
}

export function Eyebrow({ children, className = "" }: { children: React.ReactNode; className?: string }) {
  return (
    <span className={`inline-flex items-center gap-2 text-[12px] font-medium tracking-[0.02em] ${className}`} style={{ color: "var(--text-secondary)" }}>
      <span className="w-1.5 h-1.5 rounded-full" style={{ background: "var(--accent)" }} />
      {children}
    </span>
  );
}

/** Section heading: sans lead-in with an italic serif finish. */
export function Heading({ lead, finish, className = "", size = "lg" }: { lead: string; finish?: string; className?: string; size?: "lg" | "xl" }) {
  const cls = size === "xl" ? "text-[38px] sm:text-[52px] lg:text-[60px]" : "text-[32px] sm:text-[42px] lg:text-[48px]";
  return (
    <h2 className={`${cls} leading-[1.04] tracking-[-0.035em] font-medium text-balance ${className}`} style={{ color: "var(--ink)" }}>
      {lead}
      {finish && <> <span className="font-display italic tracking-[-0.01em]" style={{ color: "var(--accent-text)" }}>{finish}</span></>}
    </h2>
  );
}

/* ─── 3D clay shapes (pure CSS) ─────────────────────────────────────────────── */

const SHADES = {
  iris: ["#c9c3ff", "#6a5ef0", "#2e2496"],
  azure: ["#c7dcff", "#4a7cf2", "#1d3d99"],
  peach: ["#ffe1cf", "#ff9e6b", "#c4532a"],
  mint: ["#c9f3e1", "#2fbf8a", "#0b6e4c"],
  ink: ["#6b6b78", "#26262d", "#0b0b0e"],
  pearl: ["#ffffff", "#ecebf2", "#b9b7c6"],
} as const;
export type Shade = keyof typeof SHADES;

export function Sphere({ size, shade = "iris", className = "", style }: { size: number; shade?: Shade; className?: string; style?: React.CSSProperties }) {
  const [hi, mid, lo] = SHADES[shade];
  return (
    <div
      aria-hidden
      className={`rounded-full pointer-events-none ${className}`}
      style={{
        width: size,
        height: size,
        background: `radial-gradient(circle at 30% 26%, ${hi} 0%, ${mid} 42%, ${lo} 100%)`,
        boxShadow: `inset ${-size * 0.06}px ${-size * 0.08}px ${size * 0.18}px rgba(0,0,0,0.22), inset ${size * 0.04}px ${size * 0.05}px ${size * 0.1}px rgba(255,255,255,0.35), 0 ${size * 0.3}px ${size * 0.45}px ${-size * 0.2}px rgba(23,23,28,0.35)`,
        ...style,
      }}
    />
  );
}

/** A torus seen at an angle: conic shading masked to a ring, tilted in 3D. */
export function Ring({ size, shade = "iris", tilt = 62, className = "", spin = true, style }: { size: number; shade?: Shade; tilt?: number; className?: string; spin?: boolean; style?: React.CSSProperties }) {
  const [hi, mid, lo] = SHADES[shade];
  return (
    <div aria-hidden className={`pointer-events-none ${className}`} style={{ width: size, height: size, perspective: 900, ...style }}>
      <div
        className="w-full h-full rounded-full"
        style={{
          transform: `rotateX(${tilt}deg) rotateZ(-18deg)`,
          transformStyle: "preserve-3d",
          filter: `drop-shadow(0 ${size * 0.12}px ${size * 0.1}px rgba(23,23,28,0.25))`,
        }}
      >
        <div
          className={`w-full h-full rounded-full ${spin ? "spin-slow" : ""}`}
          style={{
            background: `conic-gradient(from 210deg, ${hi}, ${mid} 25%, ${lo} 48%, ${mid} 70%, ${hi} 88%, ${hi})`,
            WebkitMask: "radial-gradient(circle, transparent 44%, #000 45.5%, #000 69%, transparent 70.5%)",
            mask: "radial-gradient(circle, transparent 44%, #000 45.5%, #000 69%, transparent 70.5%)",
          }}
        />
      </div>
    </div>
  );
}

export function Capsule({ w, h, shade = "azure", rotate = -24, className = "", style }: { w: number; h: number; shade?: Shade; rotate?: number; className?: string; style?: React.CSSProperties }) {
  const [hi, mid, lo] = SHADES[shade];
  return (
    <div
      aria-hidden
      className={`rounded-full pointer-events-none ${className}`}
      style={{
        width: w,
        height: h,
        transform: `rotate(${rotate}deg)`,
        background: `linear-gradient(160deg, ${hi} 0%, ${mid} 45%, ${lo} 100%)`,
        boxShadow: `inset 0 ${h * 0.12}px ${h * 0.2}px rgba(255,255,255,0.35), inset 0 ${-h * 0.15}px ${h * 0.25}px rgba(0,0,0,0.25), 0 ${h * 0.5}px ${h * 0.7}px ${-h * 0.3}px rgba(23,23,28,0.35)`,
        ...style,
      }}
    />
  );
}

/** A slowly turning glass cube with six translucent faces. */
export function GlassCube({ size = 120, className = "" }: { size?: number; className?: string }) {
  const half = size / 2;
  const faces = [
    `rotateY(0deg) translateZ(${half}px)`,
    `rotateY(90deg) translateZ(${half}px)`,
    `rotateY(180deg) translateZ(${half}px)`,
    `rotateY(-90deg) translateZ(${half}px)`,
    `rotateX(90deg) translateZ(${half}px)`,
    `rotateX(-90deg) translateZ(${half}px)`,
  ];
  return (
    <div aria-hidden className={`pointer-events-none ${className}`} style={{ width: size, height: size, perspective: size * 6 }}>
      <div className="relative w-full h-full cube-spin" style={{ transformStyle: "preserve-3d" }}>
        {faces.map((t, i) => (
          <div
            key={i}
            className="absolute inset-0 rounded-[14%]"
            style={{
              transform: t,
              background: `linear-gradient(${135 + i * 30}deg, rgba(172,165,255,0.34), rgba(91,79,224,0.12) 55%, rgba(80,132,247,0.22))`,
              border: "1px solid rgba(255,255,255,0.45)",
              boxShadow: "inset 0 0 24px rgba(255,255,255,0.18)",
            }}
          />
        ))}
      </div>
    </div>
  );
}

/** Infinite horizontal ticker; the list is rendered twice so the loop is seamless. */
export function Marquee({ items }: { items: string[] }) {
  return (
    <div
      className="relative overflow-hidden"
      style={{ WebkitMask: "linear-gradient(90deg, transparent, #000 12%, #000 88%, transparent)", mask: "linear-gradient(90deg, transparent, #000 12%, #000 88%, transparent)" }}
    >
      <div className="flex w-max marquee">
        {[0, 1].map((k) => (
          <ul key={k} className="flex shrink-0 items-center" aria-hidden={k === 1}>
            {items.map((t) => (
              <li key={t} className="px-6 sm:px-9 text-[17px] sm:text-[19px] font-medium tracking-[-0.02em] whitespace-nowrap flex items-center gap-3" style={{ color: "#9a9ba3" }}>
                <span className="w-1 h-1 rounded-full" style={{ background: "#c9c8c2" }} />
                {t}
              </li>
            ))}
          </ul>
        ))}
      </div>
    </div>
  );
}

/** Sets --mx/--my on the hovered element for the `.spotlight` effect. */
export function trackSpotlight(e: React.MouseEvent<HTMLElement>) {
  const r = e.currentTarget.getBoundingClientRect();
  e.currentTarget.style.setProperty("--mx", `${e.clientX - r.left}px`);
  e.currentTarget.style.setProperty("--my", `${e.clientY - r.top}px`);
}
