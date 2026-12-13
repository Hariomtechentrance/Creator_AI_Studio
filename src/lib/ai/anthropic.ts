import Anthropic from "@anthropic-ai/sdk";

// Backing LLM provider for every AI text feature in this app (ad copy,
// avatar/scene scripts, chatbot, business/lead analysis, agents, landing
// pages, Claude Studio Copilot, website analysis, ad-performance reviews).
// Primary provider: Anthropic Claude. Backup: Groq's OpenAI-compatible API,
// used only when Claude can't answer (missing/invalid key, outage).
//
// The backup used to kick in silently, so a bad ANTHROPIC_API_KEY meant every
// "Claude" feature quietly ran on another model. Every fallback is now logged
// as an error and recorded in providerState, and checkClaudeStatus() lets the
// Settings page show whether Claude is really active.

/** The model new code should use. Claude 3.x IDs are retired and are mapped to this. */
export const CLAUDE_MODEL = "claude-opus-5-5";
/** Server-side fallback if CLAUDE_MODEL declines a request on policy grounds (same API call, no extra round trip). */
const CLAUDE_REFUSAL_FALLBACK_MODEL = "claude-opus-4-8";
/** Thinking is always on for CLAUDE_MODEL and counts toward max_tokens, so small caps could cut the answer off. The cap is a ceiling, not a charge. */
const MIN_MAX_TOKENS = 16000;

const GROQ_MODEL = "openai/gpt-oss-120b";
const GROQ_API_BASE = "https://api.groq.com/openai/v1";

export type AiProvider = "claude" | "groq";

function hasAnthropicKey(): boolean {
  const key = process.env.ANTHROPIC_API_KEY;
  return !!key && key !== "your_anthropic_api_key";
}

function hasGroqKey(): boolean {
  const key = process.env.GROQ_API_KEY;
  return !!key && key !== "your_groq_api_key";
}

export function isAnthropicConfigured(): boolean {
  return hasAnthropicKey() || hasGroqKey();
}

interface LLMMessage {
  role: "user" | "assistant";
  content: string;
}

interface LLMCreateParams {
  model: string;
  max_tokens: number;
  system?: string;
  output_config?: { format: { type: "json_schema"; schema: Record<string, unknown> } };
  messages: LLMMessage[];
  /** Public image URLs shown to Claude with the last user message. The backup model can't see images. */
  images?: string[];
}

interface LLMTextBlock {
  type: "text";
  text: string;
}

interface LLMResponse {
  content: LLMTextBlock[];
  /** Which provider actually answered — "groq" means Claude was unavailable for this call. */
  provider: AiProvider;
  model: string;
}

interface LLMClient {
  messages: { create(params: LLMCreateParams): Promise<LLMResponse> };
}

/** Thrown when Claude declines a request on policy grounds. Never retried on the backup provider. */
export class ClaudeRefusalError extends Error {}

// Per server instance. Good enough to show "the last call fell back" in
// Settings; checkClaudeStatus() is the authoritative check.
const providerState: {
  lastProvider: AiProvider | null;
  lastClaudeError: string | null;
  lastClaudeErrorAt: string | null;
  lastClaudeSuccessAt: string | null;
} = { lastProvider: null, lastClaudeError: null, lastClaudeErrorAt: null, lastClaudeSuccessAt: null };

export function getAiProviderState() {
  return { ...providerState };
}

function resolveClaudeModel(requested: string): string {
  if (!requested.startsWith("claude-") || requested.startsWith("claude-3")) return CLAUDE_MODEL;
  return requested;
}

function jsonInstruction(params: LLMCreateParams): string {
  if (params.output_config?.format.type !== "json_schema") return "";
  return `\n\nRespond with ONLY valid JSON matching exactly this JSON Schema, no other text:\n${JSON.stringify(params.output_config.format.schema)}`;
}

/** Callers JSON.parse the text of JSON-schema requests; models occasionally wrap it in a ``` fence anyway. */
function cleanJsonText(text: string, params: LLMCreateParams): string {
  if (params.output_config?.format.type !== "json_schema") return text;
  const fenced = text.trim().match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
  return fenced ? fenced[1] : text.trim();
}

async function callGroqFallback(params: LLMCreateParams): Promise<LLMResponse> {
  const apiKey = process.env.GROQ_API_KEY;
  if (!apiKey) throw new Error("Claude is unavailable and GROQ_API_KEY isn't configured as a backup");

  const messages: Array<{ role: string; content: string }> = [];
  const system = (params.system ?? "") + jsonInstruction(params);
  if (system) messages.push({ role: "system", content: system });
  for (const m of params.messages) messages.push({ role: m.role, content: m.content });
  if (params.images?.length) {
    // The backup model is text-only: say so rather than let it pretend it saw the photos.
    messages.push({ role: "system", content: `(${params.images.length} photo(s) were attached but you cannot see them. Work only from the text above and do not describe the photos.)` });
  }

  const body: Record<string, unknown> = {
    model: GROQ_MODEL,
    max_tokens: params.max_tokens,
    reasoning_effort: "low",
    messages,
  };
  if (params.output_config?.format.type === "json_schema") {
    body.response_format = { type: "json_object" };
  }

  const res = await fetch(`${GROQ_API_BASE}/chat/completions`, {
    method: "POST",
    headers: { "content-type": "application/json", authorization: `Bearer ${apiKey}` },
    body: JSON.stringify(body),
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.error?.message ?? `Groq API error (${res.status})`);
  }

  const text = data.choices?.[0]?.message?.content ?? "";
  if (!text) {
    throw new Error(data.choices?.[0]?.finish_reason ? `Groq returned no content (${data.choices[0].finish_reason})` : "Groq returned no content");
  }

  return { content: [{ type: "text", text: cleanJsonText(text, params) }], provider: "groq", model: GROQ_MODEL };
}

async function callClaude(params: LLMCreateParams): Promise<LLMResponse> {
  const client = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });
  const model = resolveClaudeModel(params.model);
  const system = (params.system ?? "") + jsonInstruction(params);
  const request = {
    model,
    max_tokens: Math.max(params.max_tokens || 0, MIN_MAX_TOKENS),
    system: system || undefined,
    messages: params.messages.map((m, i) =>
      params.images?.length && m.role === "user" && i === params.messages.length - 1
        ? {
            role: m.role,
            content: [
              ...params.images.slice(0, 8).map((url) => ({ type: "image" as const, source: { type: "url" as const, url } })),
              { type: "text" as const, text: m.content },
            ],
          }
        : { role: m.role, content: m.content },
    ),
  };

  const res =
    model === CLAUDE_MODEL
      ? await client.beta.messages.create({
          ...request,
          output_config: { effort: "medium" },
          betas: ["server-side-fallback-2026-06-01"],
          fallbacks: [{ model: CLAUDE_REFUSAL_FALLBACK_MODEL }],
        })
      : await client.messages.create(request);

  if (res.stop_reason === "refusal") {
    throw new ClaudeRefusalError("Claude declined this request. Try rephrasing it.");
  }

  const content: LLMTextBlock[] = [];
  for (const block of res.content) {
    if (block.type === "text") content.push({ type: "text", text: block.text });
  }
  if (content.length === 0) throw new Error(`Claude returned no text (stop_reason: ${res.stop_reason})`);

  const last = content.length - 1;
  content[last] = { type: "text", text: cleanJsonText(content[last].text, params) };
  return { content, provider: "claude", model: res.model };
}

// Server-only — never import from a "use client" file.
export function getAnthropicClient(): LLMClient {
  return {
    messages: {
      async create(params: LLMCreateParams): Promise<LLMResponse> {
        if (hasAnthropicKey()) {
          try {
            const response = await callClaude(params);
            providerState.lastProvider = "claude";
            providerState.lastClaudeSuccessAt = new Date().toISOString();
            return response;
          } catch (err) {
            if (err instanceof ClaudeRefusalError) throw err;
            const message = err instanceof Error ? err.message : String(err);
            providerState.lastClaudeError = message;
            providerState.lastClaudeErrorAt = new Date().toISOString();
            console.error(`[AI] Claude call failed, using the Groq backup instead: ${message}`);
          }
        } else {
          providerState.lastClaudeError = "ANTHROPIC_API_KEY is not set";
        }

        const response = await callGroqFallback(params);
        providerState.lastProvider = "groq";
        return response;
      },
    },
  };
}

export interface ClaudeStatus {
  state: "active" | "missing_key" | "invalid_key" | "model_unavailable" | "error";
  detail: string;
  model: string;
  backupConfigured: boolean;
  checkedAt: string;
}

let statusCache: { at: number; value: ClaudeStatus } | null = null;
const STATUS_TTL_MS = 10 * 60 * 1000;

/**
 * Verifies the Claude key with a model lookup — free, no tokens used. Cached
 * for 10 minutes per server instance.
 */
export async function checkClaudeStatus(force = false): Promise<ClaudeStatus> {
  if (!force && statusCache && Date.now() - statusCache.at < STATUS_TTL_MS) return statusCache.value;

  const base = { model: CLAUDE_MODEL, backupConfigured: hasGroqKey(), checkedAt: new Date().toISOString() };
  let value: ClaudeStatus;

  if (!hasAnthropicKey()) {
    value = { ...base, state: "missing_key", detail: "ANTHROPIC_API_KEY isn't set. Create a key in the Claude Console (it starts with sk-ant-api)." };
  } else {
    const key = process.env.ANTHROPIC_API_KEY as string;
    try {
      const client = new Anthropic({ apiKey: key });
      await client.models.retrieve(CLAUDE_MODEL);
      value = { ...base, state: "active", detail: "Claude is answering AI requests." };
    } catch (err) {
      if (err instanceof Anthropic.AuthenticationError) {
        const hint = key.startsWith("sk-ant-api") ? "" : " Claude API keys start with sk-ant-api; this one doesn't.";
        value = { ...base, state: "invalid_key", detail: `Anthropic rejected ANTHROPIC_API_KEY.${hint} Create a new key in the Claude Console.` };
      } else if (err instanceof Anthropic.NotFoundError) {
        value = { ...base, state: "model_unavailable", detail: `This API key can't use ${CLAUDE_MODEL}.` };
      } else {
        value = { ...base, state: "error", detail: err instanceof Error ? err.message : "Couldn't reach Anthropic" };
      }
    }
  }

  statusCache = { at: Date.now(), value };
  return value;
}
