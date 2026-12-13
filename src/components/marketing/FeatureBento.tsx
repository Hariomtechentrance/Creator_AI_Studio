"use client";

import { CalendarDays, Lock, Megaphone, MessagesSquare, Play, ShieldCheck, Users, Video } from "lucide-react";
import { Reveal, Ring, Sphere, trackSpotlight } from "@/components/marketing/primitives";

function Tile({ icon, title, body, children, className = "", delay = 0 }: { icon: React.ReactNode; title: string; body: string; children?: React.ReactNode; className?: string; delay?: number }) {
  return (
    <Reveal delay={delay} className={className}>
      <div
        onMouseMove={trackSpotlight}
        className="spotlight group h-full rounded-[24px] p-6 sm:p-7 flex flex-col overflow-hidden transition-[box-shadow,transform] duration-500 hover:-translate-y-1"
        style={{ background: "#fff", border: "1px solid rgba(23,23,28,0.07)", boxShadow: "0 1px 2px rgba(23,23,28,0.04), 0 20px 40px -30px rgba(23,23,28,0.25)" }}
      >
        <span className="w-10 h-10 rounded-xl flex items-center justify-center mb-5" style={{ background: "var(--bg-inset)", border: "1px solid var(--border)", color: "var(--ink)" }}>{icon}</span>
        <h3 className="text-[18px] font-semibold tracking-[-0.02em]" style={{ color: "var(--ink)" }}>{title}</h3>
        <p className="mt-2 text-[14px] leading-[1.65] max-w-md" style={{ color: "var(--text-secondary)" }}>{body}</p>
        {children && <div className="mt-6 flex-1 flex items-end">{children}</div>}
      </div>
    </Reveal>
  );
}

const bar = (w: string, o = 0.08, h = 7) => <span className="block rounded-full" style={{ width: w, height: h, background: `rgba(23,23,28,${o})` }} />;

export default function FeatureBento() {
  return (
    <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-4 sm:gap-5 lg:auto-rows-[minmax(300px,auto)]">
      <Tile className="md:col-span-2" icon={<MessagesSquare size={18} />} title="Claude Studio Copilot" body="Access Claude directly through our platform. Zero Anthropic keys required—just prompt and execute.">
        <div className="w-full relative h-[120px]">
          <div className="absolute left-0 right-[30%] top-0 rounded-full px-4 py-3 flex items-center gap-3" style={{ background: "var(--bg-inset)", border: "1px solid var(--border)" }}>
            {bar("70%", 0.12)}
            <span className="ml-auto w-7 h-7 rounded-full shrink-0" style={{ background: "var(--ink)" }} />
          </div>
          {[
            { t: "8 posts", x: "0%", c: "#ebe8ff", tc: "#4c40c8" },
            { t: "8 reels", x: "26%", c: "#ffe9dd", tc: "#c4532a" },
            { t: "Meta campaign", x: "52%", c: "#e3f6ee", tc: "#08805a" },
          ].map((p, i) => (
            <span key={p.t} className="absolute bottom-0 px-3.5 py-2 rounded-xl text-[12.5px] font-semibold transition-transform duration-500 group-hover:-translate-y-1" style={{ left: p.x, background: p.c, color: p.tc, transitionDelay: `${i * 60}ms` }}>
              {p.t}
            </span>
          ))}
        </div>
      </Tile>

      <Tile className="lg:row-span-2" delay={0.05} icon={<Video size={18} />} title="AI Video & Reel Studio" body="Render viral 15s/30s short-form videos with hook scripts, voiceover narration, and Kling AI visual models.">
        <div className="w-full relative h-[260px] lg:h-[340px]" style={{ perspective: 900 }}>
          {[
            { l: "6%", r: -14, z: 0, bg: "linear-gradient(170deg,#2a2440,#6a5ef0 60%,#ff9e6b)" },
            { l: "40%", r: 8, z: 40, bg: "linear-gradient(170deg,#1d3d99,#4a7cf2 55%,#c7dcff)" },
          ].map((f, i) => (
            <div key={i} className="absolute top-2 w-[48%] rounded-[22px] p-1.5 transition-transform duration-700 group-hover:rotate-0" style={{ left: f.l, transform: `rotateY(${f.r}deg) translateZ(${f.z}px)`, background: "#17171c", aspectRatio: "9/16", boxShadow: "0 30px 50px -24px rgba(23,23,28,0.5)" }}>
              <div className="w-full h-full rounded-[17px] relative overflow-hidden" style={{ background: f.bg }}>
                <span className="absolute inset-0 m-auto w-10 h-10 rounded-full flex items-center justify-center" style={{ background: "rgba(255,255,255,0.9)" }}><Play size={14} fill="#17171c" color="#17171c" /></span>
                <span className="absolute bottom-3 left-3 right-3 space-y-1.5">{bar("85%", 0.45, 5)}{bar("60%", 0.3, 5)}</span>
              </div>
            </div>
          ))}
        </div>
      </Tile>

      <Tile delay={0.1} icon={<Megaphone size={18} />} title="Meta & Google Ads Launcher" body="Launch awareness, website traffic, app install, or lead campaigns directly to Meta Ads Manager with safe paused review.">
        <div className="w-full flex items-end gap-1.5 h-[72px]">
          {[34, 48, 40, 62, 55, 78, 70, 92].map((h, i) => (
            <span key={i} className="flex-1 rounded-md transition-all duration-500" style={{ height: `${h}%`, background: i === 7 ? "var(--ink)" : "rgba(23,23,28,0.08)", transitionDelay: `${i * 30}ms` }} />
          ))}
        </div>
      </Tile>

      <Tile delay={0.15} icon={<CalendarDays size={18} />} title="Publishing Hub & Calendar" body="Auto-publish organic posts directly to your Facebook Pages, Instagram Business, LinkedIn Profiles, and YouTube.">
        <div className="w-full grid grid-cols-7 gap-1.5">
          {Array.from({ length: 21 }).map((_, i) => {
            const dot = [2, 5, 8, 9, 13, 16, 19].includes(i);
            const colors = ["#5b4fe0", "#ff9e6b", "#2fbf8a", "#3d6be3"];
            return (
              <span key={i} className="aspect-square rounded-md flex items-center justify-center" style={{ background: dot ? "#fff" : "var(--bg-inset)", border: dot ? "1px solid var(--border-light)" : "1px solid transparent" }}>
                {dot && <span className="w-1.5 h-1.5 rounded-full" style={{ background: colors[i % 4] }} />}
              </span>
            );
          })}
        </div>
      </Tile>

      <Tile className="md:col-span-2" delay={0.05} icon={<Users size={18} />} title="Lead CRM & AI Qualification" body="Capture incoming ad enquiries, score lead quality with AI, and trigger instant WhatsApp or email follow-ups.">
        <div className="w-full grid sm:grid-cols-3 gap-3">
          {[
            { s: "New", c: "#5b5d66", n: 3 },
            { s: "Qualified", c: "#4c40c8", n: 2 },
            { s: "Converted", c: "#08805a", n: 1 },
          ].map((col) => (
            <div key={col.s} className="rounded-2xl p-3 space-y-2" style={{ background: "var(--bg-inset)" }}>
              <span className="text-[11.5px] font-semibold" style={{ color: col.c }}>{col.s}</span>
              {Array.from({ length: col.n }).map((_, i) => (
                <div key={i} className="rounded-xl p-2.5 flex items-center gap-2 transition-transform duration-500 group-hover:translate-x-0.5" style={{ background: "#fff", border: "1px solid var(--border)" }}>
                  <span className="w-5 h-5 rounded-full shrink-0" style={{ background: `${col.c}22` }} />
                  {bar(`${55 + i * 12}%`, 0.1, 6)}
                </div>
              ))}
            </div>
          ))}
        </div>
      </Tile>

      <Tile delay={0.1} icon={<ShieldCheck size={18} />} title="Deployra Cloud Infrastructure" body="Enterprise data isolation, atomic credit ledger, bank-grade encryption, and 99.9% uptime backed by Deployra.in.">
        <div className="w-full relative h-[120px] flex items-center justify-center">
          <Ring size={130} shade="pearl" tilt={66} className="absolute" />
          <Sphere size={56} shade="ink" className="relative" />
          <Lock size={18} color="#fff" className="absolute" />
        </div>
      </Tile>
    </div>
  );
}
