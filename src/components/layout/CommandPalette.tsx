"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import * as Dialog from "@radix-ui/react-dialog";
import { Search, CornerDownLeft, ArrowRight, Plus, UserPlus, Rocket, type LucideIcon } from "lucide-react";
import { NAV_SECTIONS } from "@/components/layout/nav";

export const OPEN_COMMAND_PALETTE = "gp:open-command-palette";

interface Entry {
  id: string;
  label: string;
  group: string;
  href: string;
  icon: LucideIcon;
  hint?: string;
  haystack: string;
}

const ACTIONS: Array<Omit<Entry, "haystack">> = [
  { id: "a-content", label: "Create content", group: "Quick actions", href: "/content", icon: Plus, hint: "Write a post with AI" },
  { id: "a-lead", label: "Add a lead", group: "Quick actions", href: "/leads", icon: UserPlus },
  { id: "a-ad", label: "Launch an ad campaign", group: "Quick actions", href: "/ad-campaign", icon: Rocket, hint: "One sentence → full campaign" },
];

const ENTRIES: Entry[] = [
  ...ACTIONS.map((a) => ({ ...a, haystack: `${a.label} ${a.hint ?? ""} ${a.group}`.toLowerCase() })),
  ...NAV_SECTIONS.flatMap((s) =>
    s.items.map((i) => ({
      id: i.href,
      label: i.label,
      group: s.title,
      href: i.href,
      icon: i.icon,
      haystack: `${i.label} ${s.title} ${i.keywords ?? ""}`.toLowerCase(),
    })),
  ),
];

export function openCommandPalette() {
  window.dispatchEvent(new Event(OPEN_COMMAND_PALETTE));
}

export default function CommandPalette() {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [index, setIndex] = useState(0);
  const listRef = useRef<HTMLDivElement>(null);

  const show = (next: boolean) => {
    setOpen(next);
    if (next) {
      setQuery("");
      setIndex(0);
    }
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setOpen((o) => {
          if (!o) {
            setQuery("");
            setIndex(0);
          }
          return !o;
        });
      }
    };
    const onOpen = () => {
      setQuery("");
      setIndex(0);
      setOpen(true);
    };
    window.addEventListener("keydown", onKey);
    window.addEventListener(OPEN_COMMAND_PALETTE, onOpen);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener(OPEN_COMMAND_PALETTE, onOpen);
    };
  }, []);

  const results = useMemo(() => {
    const terms = query.toLowerCase().split(/\s+/).filter(Boolean);
    const list = terms.length ? ENTRIES.filter((e) => terms.every((t) => e.haystack.includes(t))) : ENTRIES;
    // Exact label starts float to the top.
    return terms.length ? [...list].sort((a, b) => Number(b.label.toLowerCase().startsWith(terms[0])) - Number(a.label.toLowerCase().startsWith(terms[0]))) : list;
  }, [query]);

  const groups = useMemo(() => {
    const out: Array<{ group: string; items: Array<Entry & { i: number }> }> = [];
    results.forEach((e, i) => {
      const g = out.find((x) => x.group === e.group);
      if (g) g.items.push({ ...e, i });
      else out.push({ group: e.group, items: [{ ...e, i }] });
    });
    return out;
  }, [results]);

  const go = (entry: Entry | undefined) => {
    if (!entry) return;
    setOpen(false);
    router.push(entry.href);
  };

  const move = (delta: number) => {
    if (!results.length) return;
    const next = (index + delta + results.length) % results.length;
    setIndex(next);
    listRef.current?.querySelector(`[data-i="${next}"]`)?.scrollIntoView({ block: "nearest" });
  };

  return (
    <Dialog.Root open={open} onOpenChange={show}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-[70]" style={{ background: "rgba(255,255,255,0.6)" }} />
        <Dialog.Content
          className="fixed left-1/2 top-[14vh] -translate-x-1/2 z-[71] w-[min(640px,calc(100vw-32px))] rounded-2xl overflow-hidden"
          style={{ background: "rgba(255,255,255,0.94)", backdropFilter: "blur(20px) saturate(150%)", border: "1px solid var(--border-light)" }}
          aria-describedby={undefined}
        >
          <Dialog.Title className="sr-only">Go to</Dialog.Title>
          <div className="flex items-center gap-3 px-4 h-14" style={{ borderBottom: "1px solid var(--border)" }}>
            <Search size={17} style={{ color: "var(--text-muted)" }} />
            <input
              autoFocus
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setIndex(0);
              }}
              onKeyDown={(e) => {
                if (e.key === "ArrowDown") { e.preventDefault(); move(1); }
                else if (e.key === "ArrowUp") { e.preventDefault(); move(-1); }
                else if (e.key === "Enter") { e.preventDefault(); go(results[index]); }
              }}
              placeholder="Search pages and actions…"
              className="flex-1 bg-transparent outline-none text-[15px] text-white placeholder:text-[color:var(--text-muted)]"
              aria-label="Search pages and actions"
            />
            <span className="kbd">esc</span>
          </div>

          <div ref={listRef} className="max-h-[min(420px,60vh)] overflow-y-auto p-2" role="listbox">
            {results.length === 0 && <p className="text-sm text-center py-10" style={{ color: "var(--text-muted)" }}>No matches for “{query}”</p>}
            {groups.map((g) => (
              <div key={g.group} className="mb-1">
                <p className="menu-label">{g.group}</p>
                {g.items.map((e) => {
                  const active = e.i === index;
                  const Icon = e.icon;
                  return (
                    <button
                      key={e.id}
                      data-i={e.i}
                      role="option"
                      aria-selected={active}
                      onMouseMove={() => index !== e.i && setIndex(e.i)}
                      onClick={() => go(e)}
                      className="w-full flex items-center gap-3 px-2.5 h-10 rounded-lg text-left transition-colors"
                      style={{ background: active ? "rgba(23,23,28,0.065)" : "transparent" }}
                    >
                      <span
                        className="w-7 h-7 rounded-md flex items-center justify-center shrink-0"
                        style={{ background: active ? "rgba(104,92,232,0.18)" : "rgba(23,23,28,0.045)", border: "1px solid var(--border)", color: active ? "var(--accent-text)" : "var(--text-muted)" }}
                      >
                        <Icon size={14} />
                      </span>
                      <span className="text-[13.5px]" style={{ color: active ? "var(--text-primary)" : "var(--text-secondary)" }}>{e.label}</span>
                      {e.hint && <span className="text-xs truncate" style={{ color: "var(--text-muted)" }}>{e.hint}</span>}
                      <span className="ml-auto shrink-0" style={{ color: "var(--text-muted)", opacity: active ? 1 : 0 }}>
                        {e.group === "Quick actions" ? <ArrowRight size={14} /> : <CornerDownLeft size={14} />}
                      </span>
                    </button>
                  );
                })}
              </div>
            ))}
          </div>

          <div className="flex items-center gap-4 px-4 h-10 text-[11.5px]" style={{ borderTop: "1px solid var(--border)", color: "var(--text-muted)" }}>
            <span className="flex items-center gap-1.5"><span className="kbd">↑</span><span className="kbd">↓</span> to move</span>
            <span className="flex items-center gap-1.5"><span className="kbd">↵</span> to open</span>
            <span className="ml-auto flex items-center gap-1.5"><span className="kbd">⌘</span><span className="kbd">K</span> anywhere</span>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
