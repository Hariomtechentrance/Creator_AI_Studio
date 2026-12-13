"use client";

import { Check, Calendar, Image as ImageIcon, MapPin, MessageCircle, Play, Star, TrendingDown, TrendingUp } from "lucide-react";
import { Capsule, Ring, Sphere, useTypewriter } from "@/components/marketing/primitives";

/* Shared bits for the layered product mocks. Every layer sits at its own Z depth
   inside a preserve-3d parent, so the whole scene tilts as one object. */

const Z = (z: number, extra = ""): React.CSSProperties => ({ transform: `translateZ(${z}px) ${extra}`.trim() });

function Win({ title, children, className = "", style }: { title: string; children: React.ReactNode; className?: string; style?: React.CSSProperties }) {
  return (
    <div
      className={`absolute rounded-[18px] overflow-hidden ${className}`}
      style={{ background: "#fff", border: "1px solid rgba(23,23,28,0.08)", boxShadow: "0 40px 80px -32px rgba(23,23,28,0.35), 0 10px 24px -12px rgba(23,23,28,0.12)", ...style }}
    >
      <div className="flex items-center gap-1.5 px-3.5 h-9" style={{ borderBottom: "1px solid rgba(23,23,28,0.06)", background: "#fbfaf7" }}>
        <span className="w-2.5 h-2.5 rounded-full" style={{ background: "#ff6159" }} />
        <span className="w-2.5 h-2.5 rounded-full" style={{ background: "#ffbd2e" }} />
        <span className="w-2.5 h-2.5 rounded-full" style={{ background: "#28c840" }} />
        <span className="ml-2 text-[11px] font-medium" style={{ color: "#8a8b93" }}>{title}</span>
      </div>
      {children}
    </div>
  );
}

function Float({ children, className = "", style }: { children: React.ReactNode; className?: string; style?: React.CSSProperties }) {
  return (
    <div
      className={`absolute rounded-2xl ${className}`}
      style={{ background: "rgba(255,255,255,0.97)", border: "1px solid rgba(23,23,28,0.07)", boxShadow: "0 30px 60px -24px rgba(23,23,28,0.38), 0 8px 18px -10px rgba(23,23,28,0.14)", ...style }}
    >
      {children}
    </div>
  );
}

const line = (w: string, o = 0.08, h = 7) => <div className="rounded-full" style={{ width: w, height: h, background: `rgba(23,23,28,${o})` }} />;

/* ─── 1. Content ───────────────────────────────────────────────────────────── */

export function ContentVisual({ active }: { active: boolean }) {
  const { shown, done } = useTypewriter("8 posts and 8 reels for our organic coffee brand, launching Monday", active, 28);
  const swatches = ["linear-gradient(140deg,#ffcfb0,#ff8a5c)", "linear-gradient(140deg,#d8d3ff,#6a5ef0)", "linear-gradient(140deg,#cde4ff,#3d6be3)", "linear-gradient(140deg,#ffe6a8,#f0a020)", "linear-gradient(140deg,#c9f3e1,#2fbf8a)", "linear-gradient(140deg,#f1d9ff,#a35bf0)"];
  return (
    <>
      <Sphere size={86} shade="peach" className="absolute -top-2 left-[6%] float-y" style={Z(140)} />
      <Win title="Content Studio" className="left-[2%] top-[12%] w-[78%] sm:w-[72%]" style={Z(0)}>
        <div className="p-4 space-y-4">
          <div className="flex items-center gap-2 rounded-xl px-3 py-2.5" style={{ background: "#f6f5f1", border: "1px solid rgba(23,23,28,0.06)" }}>
            <span className={`flex-1 text-[11.5px] leading-snug ${done ? "" : "caret"}`} style={{ color: "#3d3e46" }}>{shown}</span>
            <span className="w-6 h-6 rounded-full flex items-center justify-center shrink-0" style={{ background: "#17171c" }}><TrendingUp size={11} color="#fff" /></span>
          </div>
          <div className="grid grid-cols-3 gap-2">
            {swatches.map((bg, i) => (
              <div key={i} className="rounded-lg overflow-hidden" style={{ opacity: done ? 1 : 0.25, transition: `opacity .5s ${i * 0.08}s` }}>
                <div className="aspect-square" style={{ background: bg }} />
                <div className="py-1.5 space-y-1">{line("90%", 0.1, 5)}{line("60%", 0.06, 5)}</div>
              </div>
            ))}
          </div>
        </div>
      </Win>
      <Float className="right-[2%] top-[4%] w-[30%] max-w-[150px] p-2" style={Z(90, "rotate(3deg)")}>
        <div className="relative rounded-xl overflow-hidden" style={{ aspectRatio: "9/16", background: "linear-gradient(170deg,#2a2440 0%,#6a5ef0 55%,#ff9e6b 100%)" }}>
          <span className="absolute inset-0 m-auto w-9 h-9 rounded-full flex items-center justify-center" style={{ background: "rgba(255,255,255,0.9)" }}><Play size={14} fill="#17171c" color="#17171c" /></span>
          <div className="absolute bottom-2 left-2 right-2 space-y-1">{line("80%", 0.5, 5)}{line("55%", 0.35, 5)}</div>
        </div>
        <p className="text-[10px] font-medium mt-1.5 px-0.5" style={{ color: "#3d3e46" }}>Reel · 15s hook</p>
      </Float>
      <Float className="left-[30%] bottom-[4%] px-3.5 py-2.5 flex items-center gap-2.5" style={Z(130)}>
        <span className="w-7 h-7 rounded-full flex items-center justify-center" style={{ background: "rgba(14,159,110,0.12)" }}><Calendar size={13} color="#0e9f6e" /></span>
        <span>
          <span className="block text-[11.5px] font-semibold" style={{ color: "#17171c" }}>16 pieces scheduled</span>
          <span className="block text-[10px]" style={{ color: "#8a8b93" }}>Instagram · Facebook · LinkedIn</span>
        </span>
      </Float>
    </>
  );
}

/* ─── 2. Ads ───────────────────────────────────────────────────────────────── */

export function AdsVisual() {
  return (
    <>
      <Ring size={150} shade="iris" className="absolute -right-4 -top-6" style={Z(150)} />
      <Win title="Campaigns" className="left-[2%] top-[10%] w-[84%] sm:w-[76%]" style={Z(0)}>
        <div className="p-4 space-y-3">
          {[
            { name: "Lead campaign", chan: "Meta", state: "Live", c: "#0e9f6e" },
            { name: "Search campaign", chan: "Google Ads", state: "Paused for review", c: "#a8640c" },
          ].map((r) => (
            <div key={r.name} className="flex items-center gap-3 rounded-xl px-3 py-2.5" style={{ border: "1px solid rgba(23,23,28,0.07)" }}>
              <span className="w-8 h-8 rounded-lg flex items-center justify-center text-[10px] font-bold" style={{ background: r.chan === "Meta" ? "rgba(24,119,242,0.1)" : "rgba(66,133,244,0.1)", color: r.chan === "Meta" ? "#1877f2" : "#4285f4" }}>{r.chan === "Meta" ? "M" : "G"}</span>
              <span className="flex-1 min-w-0">
                <span className="block text-[12px] font-semibold truncate" style={{ color: "#17171c" }}>{r.name}</span>
                <span className="block text-[10.5px]" style={{ color: "#8a8b93" }}>{r.chan}</span>
              </span>
              <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full whitespace-nowrap" style={{ color: r.c, background: `${r.c}14` }}>{r.state}</span>
            </div>
          ))}
          <svg viewBox="0 0 300 90" className="w-full h-[90px]" preserveAspectRatio="none" aria-hidden>
            <defs>
              <linearGradient id="adfill" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor="#6a5ef0" stopOpacity="0.28" /><stop offset="1" stopColor="#6a5ef0" stopOpacity="0" /></linearGradient>
            </defs>
            <path d="M0,70 C30,66 45,52 75,55 S120,40 150,42 S200,22 225,26 S270,10 300,8 L300,90 L0,90 Z" fill="url(#adfill)" />
            <path d="M0,70 C30,66 45,52 75,55 S120,40 150,42 S200,22 225,26 S270,10 300,8" fill="none" stroke="#5b4fe0" strokeWidth="2.2" strokeLinecap="round" />
          </svg>
        </div>
      </Win>
      <Float className="right-[0%] bottom-[6%] w-[54%] sm:w-[46%] p-3.5 space-y-2.5" style={Z(110)}>
        <p className="text-[11.5px] font-semibold flex items-center gap-1.5" style={{ color: "#17171c" }}>Today&apos;s review</p>
        <div className="flex items-center gap-2 text-[11px]" style={{ color: "#3d3e46" }}><TrendingUp size={13} color="#0e9f6e" /> Scale the reel ad</div>
        <div className="flex items-center gap-2 text-[11px]" style={{ color: "#3d3e46" }}><TrendingDown size={13} color="#d9363e" /> Pause the weakest carousel</div>
      </Float>
      <Float className="left-[8%] bottom-[2%] px-3.5 py-2 text-[12px] font-semibold tabular-nums" style={{ ...Z(160), color: "#17171c" }}>₹500 / day</Float>
    </>
  );
}

/* ─── 3. Google Business Profile ───────────────────────────────────────────── */

export function GbpVisual() {
  const stars = (n = 5, s = 11) => <span className="flex gap-0.5">{Array.from({ length: n }).map((_, i) => <Star key={i} size={s} fill="#f5a524" color="#f5a524" />)}</span>;
  return (
    <>
      <Sphere size={70} shade="mint" className="absolute right-[6%] top-[0%] float-y" style={Z(150)} />
      <div
        className="absolute left-[24%] sm:left-[28%] top-[2%] h-[90%] rounded-[32px] p-2"
        style={{ ...Z(0), aspectRatio: "9/18", background: "#17171c", boxShadow: "0 50px 90px -30px rgba(23,23,28,0.5)" }}
      >
        <div className="w-full h-full rounded-[25px] overflow-hidden" style={{ background: "#fff" }}>
          <div className="h-[30%] relative" style={{ background: "linear-gradient(160deg,#e3f2e7,#d6e6fb)" }}>
            <span className="absolute inset-0 m-auto w-8 h-8 rounded-full flex items-center justify-center" style={{ background: "#ea4335", boxShadow: "0 6px 14px -4px rgba(234,67,53,0.6)" }}><MapPin size={15} color="#fff" /></span>
          </div>
          <div className="p-3 space-y-2">
            {line("70%", 0.14, 8)}
            <div className="flex items-center gap-1.5">{stars(5, 9)}{line("30%", 0.08, 5)}</div>
            <div className="flex gap-1.5 pt-1">
              {["#e8f0fe", "#e6f4ea", "#fef7e0"].map((c) => <span key={c} className="flex-1 h-6 rounded-full" style={{ background: c }} />)}
            </div>
            <div className="grid grid-cols-3 gap-1 pt-1">
              {["#ffcfb0", "#d8d3ff", "#c9f3e1"].map((c) => <span key={c} className="aspect-square rounded-md" style={{ background: c }} />)}
            </div>
          </div>
        </div>
      </div>
      <Float className="left-[0%] top-[30%] w-[52%] sm:w-[44%] p-3.5 space-y-2" style={Z(100)}>
        <div className="flex items-center gap-2">
          <span className="w-6 h-6 rounded-full text-[10px] font-semibold flex items-center justify-center" style={{ background: "#e8f0fe", color: "#1a73e8" }}>R</span>
          {stars()}
        </div>
        {line("95%")}{line("70%")}
        <div className="rounded-lg px-2.5 py-2 mt-1" style={{ background: "rgba(14,159,110,0.07)", border: "1px solid rgba(14,159,110,0.16)" }}>
          <p className="text-[10.5px] font-semibold flex items-center gap-1" style={{ color: "#08805a" }}><Check size={11} strokeWidth={3} /> Reply posted</p>
        </div>
      </Float>
      <Float className="right-[0%] bottom-[8%] w-[44%] sm:w-[36%] p-2.5" style={Z(140, "rotate(2deg)")}>
        <div className="rounded-lg aspect-[4/3] flex items-end p-2" style={{ background: "linear-gradient(150deg,#ffe1cf,#ff9e6b)" }}>
          <span className="text-[9.5px] font-semibold px-1.5 py-0.5 rounded-md flex items-center gap-1" style={{ background: "rgba(255,255,255,0.92)", color: "#17171c" }}><ImageIcon size={10} /> New post</span>
        </div>
        <div className="pt-2 space-y-1">{line("85%", 0.1, 5)}{line("55%", 0.06, 5)}</div>
      </Float>
    </>
  );
}

/* ─── 4. Leads ─────────────────────────────────────────────────────────────── */

export function LeadsVisual() {
  const rows = [
    { i: "AK", src: "Instagram ad", s: "Converted", c: "#08805a" },
    { i: "PS", src: "Website form", s: "Qualified", c: "#4c40c8" },
    { i: "RM", src: "Google search", s: "Hot", c: "#c42a34" },
    { i: "NV", src: "Facebook ad", s: "New", c: "#5b5d66" },
  ];
  return (
    <>
      <Capsule w={130} h={48} shade="azure" rotate={-28} className="absolute right-[4%] -top-1" style={Z(150)} />
      <Win title="Leads" className="left-[2%] top-[10%] w-[86%] sm:w-[76%]" style={Z(0)}>
        <div className="p-3 space-y-1.5">
          {rows.map((r) => (
            <div key={r.i} className="flex items-center gap-3 px-2 py-2 rounded-lg" style={{ background: "#fbfaf7" }}>
              <span className="w-7 h-7 rounded-full text-[10px] font-semibold flex items-center justify-center" style={{ background: "#17171c", color: "#fff" }}>{r.i}</span>
              <span className="flex-1 min-w-0">
                {line("60%", 0.12, 6)}
                <span className="block text-[10px] mt-1" style={{ color: "#8a8b93" }}>{r.src}</span>
              </span>
              <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full" style={{ color: r.c, background: `${r.c}14` }}>{r.s}</span>
            </div>
          ))}
        </div>
      </Win>
      <Float className="right-[0%] bottom-[4%] w-[58%] sm:w-[50%] p-3" style={Z(120)}>
        <p className="text-[10.5px] font-semibold flex items-center gap-1.5 mb-2" style={{ color: "#128c4a" }}><MessageCircle size={12} /> WhatsApp follow-up</p>
        <div className="rounded-xl rounded-tl-sm px-3 py-2 text-[11px] leading-snug" style={{ background: "#e7f8ee", color: "#1f2a22" }}>
          Thanks for your interest! Here are the details you asked for.
        </div>
        <p className="text-[9.5px] text-right mt-1" style={{ color: "#8a8b93" }}>Sent automatically</p>
      </Float>
      <Float className="left-[4%] bottom-[0%] p-3 flex items-center gap-3" style={Z(160)}>
        <svg width="40" height="40" viewBox="0 0 40 40" aria-hidden>
          <circle cx="20" cy="20" r="16" fill="none" stroke="rgba(23,23,28,0.08)" strokeWidth="4" />
          <circle cx="20" cy="20" r="16" fill="none" stroke="#5b4fe0" strokeWidth="4" strokeLinecap="round" strokeDasharray="100.5" strokeDashoffset="22" transform="rotate(-90 20 20)" />
        </svg>
        <span>
          <span className="block text-[11.5px] font-semibold" style={{ color: "#17171c" }}>Lead score</span>
          <span className="block text-[10px]" style={{ color: "#8a8b93" }}>High intent</span>
        </span>
      </Float>
    </>
  );
}
