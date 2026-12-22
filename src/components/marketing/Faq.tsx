"use client";

import { useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Plus } from "lucide-react";
import { EASE } from "@/components/marketing/primitives";

const QA = [
  {
    q: "Do I need my own Anthropic or Claude API key?",
    a: "No. Claude is built in and runs through our platform, so there are no Anthropic keys to set up and no direct Claude fees—just prompt and execute.",
  },
  {
    q: "Who pays Meta for the ads?",
    a: "With an All-Inclusive Bundle, the Meta ad spend is included in the price you pay once in your wallet. With a Software Only plan, you pay Meta directly on your own card.",
  },
  {
    q: "Where can I publish?",
    a: "Organic posts publish to your connected Facebook Pages, Instagram Business, LinkedIn Profiles, and YouTube. Ad campaigns deploy to Meta Ads Manager, with Google Ads supported too.",
  },
  {
    q: "Who builds and supports CreatorAI?",
    a: "Deployra CreatorAI is developed and maintained by Deployra Private Limited (deployra.in), Nashik, Maharashtra. Write to support@deployra.in or contact@deployra.in.",
  },
];

export default function Faq() {
  const [open, setOpen] = useState<number | null>(0);
  return (
    <div className="divide-y" style={{ borderTop: "1px solid var(--border)", borderBottom: "1px solid var(--border)", borderColor: "var(--border)" }}>
      {QA.map((item, i) => {
        const isOpen = open === i;
        return (
          <div key={item.q} style={{ borderColor: "var(--border)" }}>
            <button onClick={() => setOpen(isOpen ? null : i)} aria-expanded={isOpen} className="w-full flex items-center justify-between gap-6 py-6 text-left group">
              <span className="text-[17px] sm:text-[19px] font-medium tracking-[-0.02em]" style={{ color: "var(--ink)" }}>{item.q}</span>
              <span className="w-9 h-9 rounded-full flex items-center justify-center shrink-0 transition-all duration-300" style={{ background: isOpen ? "var(--ink)" : "#fff", color: isOpen ? "#fff" : "var(--ink)", border: "1px solid var(--border-light)", transform: isOpen ? "rotate(45deg)" : "none" }}>
                <Plus size={16} />
              </span>
            </button>
            <AnimatePresence initial={false}>
              {isOpen && (
                <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={{ duration: 0.4, ease: EASE }} className="overflow-hidden">
                  <p className="pb-6 pr-14 text-[15px] leading-[1.7] max-w-2xl" style={{ color: "var(--text-secondary)" }}>{item.a}</p>
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        );
      })}
    </div>
  );
}
