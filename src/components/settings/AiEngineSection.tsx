"use client";

import { useCallback, useEffect, useState } from "react";
import { CheckCircle2, XCircle, AlertTriangle, RefreshCw } from "lucide-react";

interface Status {
  state: "active" | "missing_key" | "invalid_key" | "model_unavailable" | "error";
  detail: string;
  model: string;
  backupConfigured: boolean;
  checkedAt: string;
  lastCall?: { lastProvider: string | null; lastClaudeError: string | null; lastClaudeErrorAt: string | null; lastClaudeSuccessAt: string | null };
}

/** Owner/admin view of whether Claude is really doing the AI work, or the backup model is. */
export default function AiEngineSection() {
  const [status, setStatus] = useState<Status | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const fetchStatus = useCallback((refresh: boolean) => {
    return fetch(`/api/ai/status${refresh ? "?refresh=1" : ""}`)
      .then(async (res) => {
        const data = await res.json();
        if (!res.ok) throw new Error(data.error ?? "Couldn't check");
        setStatus(data);
        setError("");
      })
      .catch((err) => setError(err instanceof Error ? err.message : "Couldn't check"))
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    fetchStatus(false);
  }, [fetchStatus]);

  const recheck = () => {
    setLoading(true);
    fetchStatus(true);
  };

  const active = status?.state === "active";
  const fellBack = status?.lastCall?.lastProvider === "groq";

  return (
    <div className="card space-y-3">
      <div className="flex items-center justify-between">
        <h2 className="font-bold text-white text-lg">AI engine</h2>
        <button onClick={recheck} disabled={loading} className="btn-secondary px-3 py-1.5 text-xs">
          {loading ? <span className="spinner" /> : <><RefreshCw size={12} /> Check again</>}
        </button>
      </div>
      {error && <p className="text-sm text-red-400">{error}</p>}
      {status && (
        <>
          <div className="flex items-start gap-2">
            {active ? <CheckCircle2 size={18} className="text-emerald-400 shrink-0" /> : <XCircle size={18} className="text-red-400 shrink-0" />}
            <div>
              <p className="text-sm font-semibold text-white">{active ? `Claude is active (${status.model})` : "Claude isn't working"}</p>
              <p className="text-xs" style={{ color: "var(--text-muted)" }}>{status.detail}</p>
            </div>
          </div>
          {!active && (
            <p className="text-xs rounded-lg px-3 py-2" style={{ background: "rgba(245,158,11,0.08)", color: "#a8640c" }}>
              {status.backupConfigured
                ? "AI features are running on the backup model (Groq) instead, so results are lower quality. "
                : "No backup model is set up either, so AI features will fail. "}
              {status.state === "missing_key" || status.state === "invalid_key"
                ? "Set ANTHROPIC_API_KEY on the server to a Claude API key from the Anthropic Console (it starts with sk-ant-api)."
                : null}
            </p>
          )}
          {active && fellBack && (
            <p className="text-xs flex gap-1.5" style={{ color: "#a8640c" }}>
              <AlertTriangle size={12} className="shrink-0 mt-0.5" /> The last AI request on this server fell back to the backup model{status.lastCall?.lastClaudeError ? `: ${status.lastCall.lastClaudeError}` : ""}.
            </p>
          )}
          <p className="text-[11px]" style={{ color: "var(--text-muted)" }}>Checked {new Date(status.checkedAt).toLocaleString("en-IN")}</p>
        </>
      )}
    </div>
  );
}
