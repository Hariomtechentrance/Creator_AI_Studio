"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import * as DropdownMenu from "@radix-ui/react-dropdown-menu";
import * as Dialog from "@radix-ui/react-dialog";
import { Check, ChevronsUpDown, PlusCircle, X } from "lucide-react";
import { useSessionStore } from "@/store/useSessionStore";
import { createClient } from "@/lib/supabase/client";

/** A calm monogram tile; the hue is picked from the name so each business is recognisable. */
function OrgAvatar({ name, size = 28 }: { name?: string | null; size?: number }) {
  const hues = [250, 215, 160, 30, 330, 190];
  const hue = hues[((name ?? "G").charCodeAt(0) || 0) % hues.length];
  return (
    <span
      className="flex items-center justify-center font-semibold text-[#fff] shrink-0"
      style={{
        width: size,
        height: size,
        borderRadius: size * 0.28,
        fontSize: size * 0.42,
        background: `linear-gradient(145deg, hsl(${hue} 45% 42%), hsl(${hue} 50% 28%))`,
        boxShadow: "inset 0 1px 0 rgba(23,23,28,0.2), 0 0 0 1px rgba(23,23,28,0.06)",
      }}
    >
      {name?.[0]?.toUpperCase() ?? "G"}
    </span>
  );
}

export default function OrgSwitcher() {
  const router = useRouter();
  const org = useSessionStore((s) => s.org);
  const orgs = useSessionStore((s) => s.orgs);
  const [switching, setSwitching] = useState<string | null>(null);
  const [createOpen, setCreateOpen] = useState(false);

  const handleSwitch = async (orgId: string) => {
    if (orgId === org?.id) return;
    setSwitching(orgId);
    try {
      const res = await fetch("/api/org/switch", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ orgId }),
      });
      if (res.ok) {
        router.refresh();
      }
    } finally {
      setSwitching(null);
    }
  };

  return (
    <>
      <DropdownMenu.Root>
        <DropdownMenu.Trigger asChild>
          <button className="w-full flex items-center gap-2.5 p-1.5 rounded-lg cursor-pointer hover:bg-white/[0.045] transition-colors outline-none">
            <OrgAvatar name={org?.name} />
            <div className="flex-1 min-w-0 text-left">
              <p className="text-[13px] font-medium text-white truncate leading-tight">{org?.name ?? "My Organization"}</p>
              <p className="text-[11.5px] capitalize leading-tight mt-0.5" style={{ color: "var(--text-muted)" }}>{org ? `${org.plan_tier} plan` : "Free plan"}</p>
            </div>
            <ChevronsUpDown size={13} className="shrink-0" style={{ color: "var(--text-muted)" }} />
          </button>
        </DropdownMenu.Trigger>

        <DropdownMenu.Portal>
          <DropdownMenu.Content align="start" side="top" sideOffset={8} className="menu w-[216px]">
            <DropdownMenu.Label className="menu-label">Your businesses</DropdownMenu.Label>
            {orgs.map((o) => (
              <DropdownMenu.Item key={o.id} onSelect={() => handleSwitch(o.id)} className="menu-item">
                <OrgAvatar name={o.name} size={20} />
                <span className="flex-1 truncate">{o.name}</span>
                {o.id === org?.id && <Check size={13} className="shrink-0" style={{ color: "var(--accent-text)" }} />}
                {switching === o.id && <span className="spinner" style={{ width: 12, height: 12 }} />}
              </DropdownMenu.Item>
            ))}
            <DropdownMenu.Separator className="menu-separator" />
            <DropdownMenu.Item onSelect={() => setCreateOpen(true)} className="menu-item">
              <PlusCircle size={14} /> Add another business
            </DropdownMenu.Item>
          </DropdownMenu.Content>
        </DropdownMenu.Portal>
      </DropdownMenu.Root>

      <CreateBusinessDialog open={createOpen} onOpenChange={setCreateOpen} />
    </>
  );
}

function CreateBusinessDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const router = useRouter();
  const [name, setName] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError("");

    try {
      const supabase = createClient();
      const { data: newOrg, error: rpcError } = await supabase.rpc("create_organization_with_owner", {
        p_name: name.trim(),
      });
      if (rpcError) {
        setError(rpcError.message);
        return;
      }
      if (newOrg?.id) {
        await fetch("/api/org/switch", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ orgId: newOrg.id }),
        });
      }
      setName("");
      onOpenChange(false);
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't reach the server");
    } finally {
      setLoading(false);
    }
  };

  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50" style={{ background: "rgba(23,23,28,0.28)" }} />
        <Dialog.Content
          className="fixed left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 z-50 w-full max-w-md rounded-2xl p-5 space-y-4"
          style={{ background: "var(--bg-secondary)", border: "1px solid var(--border)" }}
        >
          <div className="flex items-center justify-between">
            <Dialog.Title className="text-lg font-bold text-white">Add another business</Dialog.Title>
            <Dialog.Close className="p-1 rounded-lg hover:bg-white/10">
              <X size={16} style={{ color: "var(--text-muted)" }} />
            </Dialog.Close>
          </div>

          <form onSubmit={handleSubmit} className="space-y-3">
            <div>
              <label className="block text-xs font-semibold mb-1.5 tracking-[0.01em]" style={{ color: "var(--text-secondary)" }}>
                Business name
              </label>
              <input
                className="input w-full"
                placeholder="Acme Marketing Co."
                value={name}
                onChange={(e) => setName(e.target.value)}
                required
                minLength={2}
                autoFocus
              />
            </div>

            {error && (
              <p className="text-sm rounded-lg px-3 py-2" style={{ background: "rgba(239,68,68,0.1)", color: "#d9363e", border: "1px solid rgba(239,68,68,0.2)" }}>
                {error}
              </p>
            )}

            <button type="submit" disabled={loading || !name.trim()} className="btn-primary w-full justify-center py-2.5">
              {loading ? <span className="spinner" /> : "Create business"}
            </button>
          </form>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
