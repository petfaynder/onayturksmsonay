import crypto from "crypto";
import { getSystemSetting } from "@/lib/settings";

export type AmuraAiRole =
  | "document-generator"
  | "reasoning-model"
  | "chat-model"
  | "vision-model"
  | "fast-model"
  | "embedding-model"
  | "whisper-tr";

export interface RoleFallbackChain {
  role: AmuraAiRole;
  label: string;
  candidates: Array<{ alias: string; provider: "anthropic" | "google" | "nvidia" | "groq" | "cloudflare" }>;
}

/**
 * BOTAŞ LiteLLM sunucusundaki (botas-litellm:4000) 5 sağlayıcılı (Anthropic Claude + NVIDIA + Google + Groq + Cloudflare)
 * görev bazlı yedekli model zinciri.
 */
export const AMURA_ROLE_CHAINS: Record<AmuraAiRole, RoleFallbackChain> = {
  "document-generator": {
    role: "document-generator",
    label: "Baş Editör (Rehber, Servis, Ülke & PR)",
    candidates: [
      { alias: "claude-sonnet-5", provider: "anthropic" },
      { alias: "claude-opus-5", provider: "anthropic" },
      { alias: "document-generator", provider: "nvidia" },
      { alias: "groq-qwen3.8-27b", provider: "groq" },
      { alias: "gemini-3.5-flash-lite", provider: "google" },
      { alias: "chat-model", provider: "google" },
      { alias: "groq-gpt-oss-120b", provider: "groq" },
      { alias: "cf-gpt-oss-120b", provider: "cloudflare" },
    ],
  },
  "reasoning-model": {
    role: "reasoning-model",
    label: "Baş Stratejist & Konsey Başhakemi",
    candidates: [
      { alias: "claude-opus-5", provider: "anthropic" },
      { alias: "claude-sonnet-5", provider: "anthropic" },
      { alias: "reasoning-model", provider: "nvidia" },
      { alias: "document-generator", provider: "nvidia" },
      { alias: "groq-qwen3.8-27b", provider: "groq" },
      { alias: "gemini-3.5-flash-lite", provider: "google" },
      { alias: "cf-gpt-oss-120b", provider: "cloudflare" },
    ],
  },
  "chat-model": {
    role: "chat-model",
    label: "Yapısal SEO, Araştırma, Tablo & Meta Mimarı",
    candidates: [
      { alias: "claude-sonnet-5", provider: "anthropic" },
      { alias: "gemini-3.5-flash-lite", provider: "google" },
      { alias: "groq-qwen3.8-27b", provider: "groq" },
      { alias: "chat-model", provider: "google" },
      { alias: "fast-model", provider: "nvidia" },
      { alias: "document-generator", provider: "nvidia" },
      { alias: "groq-gpt-oss-120b", provider: "groq" },
    ],
  },
  "vision-model": {
    role: "vision-model",
    label: "Görsel SEO Denetçisi",
    candidates: [
      { alias: "vision-model", provider: "google" },
      { alias: "gemini-3.5-flash-lite", provider: "google" },
      { alias: "chat-model", provider: "google" },
    ],
  },
  "fast-model": {
    role: "fast-model",
    label: "Şimşek Hızlı Seri İşçi",
    candidates: [
      { alias: "fast-model", provider: "nvidia" },
      { alias: "groq-qwen3.8-27b", provider: "groq" },
      { alias: "gemini-3.5-flash-lite", provider: "google" },
      { alias: "groq-gpt-oss-120b", provider: "groq" },
      { alias: "chat-model", provider: "google" },
      { alias: "cf-gemma-4-26b", provider: "cloudflare" },
    ],
  },
  "embedding-model": {
    role: "embedding-model",
    label: "768-Boyutlu Vektör Hafıza & İç Linkleme",
    candidates: [
      { alias: "embedding-model", provider: "nvidia" },
    ],
  },
  "whisper-tr": {
    role: "whisper-tr",
    label: "Türkçe Sesli Kural Girişi (Whisper)",
    candidates: [
      { alias: "whisper-tr", provider: "groq" },
    ],
  },
};

export interface LiteLlmChatMessage {
  role: "system" | "user" | "assistant";
  content: string;
}

export interface LiteLlmCallResult {
  ok: boolean;
  text: string;
  modelUsed: string;
  provider: string;
  promptTokens: number;
  completionTokens: number;
  latencyMs: number;
  error?: string;
}

export function getLiteLlmConfig(): { baseUrl: string; apiKey: string; configured: boolean } {
  const baseUrl = (process.env.LITELLM_BASE_URL || "http://botas-litellm:4000").replace(/\/$/, "");
  const apiKey = (process.env.LITELLM_API_KEY || "").trim();
  return {
    baseUrl,
    apiKey,
    configured: Boolean(baseUrl && apiKey),
  };
}

export function hasDegenerateRepetitionLoop(raw: string): boolean {
  const plain = raw.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
  const words = plain.split(/\s+/);
  if (words.length < 30) return false;
  const counts = new Map<string, number>();
  let consecutive = 1;
  for (let i = 0; i < words.length - 3; i++) {
    const gram = words.slice(i, i + 4).join(" ").toLowerCase();
    if (i >= 4 && gram === words.slice(i - 4, i).join(" ").toLowerCase()) {
      consecutive++;
      if (consecutive >= 4) return true;
    } else {
      consecutive = 1;
    }
    const next = (counts.get(gram) || 0) + 1;
    if (next >= Math.max(30, Math.floor(words.length * 0.035))) return true;
    counts.set(gram, next);
  }
  return false;
}

export interface AiTraceEntry {
  alias: string;
  ok: boolean;
  error?: string;
  latencyMs: number;
}

const aiTraceBuffer: AiTraceEntry[] = [];

export function resetAiTrace(): void {
  aiTraceBuffer.length = 0;
}

export function drainAiTrace(): AiTraceEntry[] {
  return aiTraceBuffer.splice(0, aiTraceBuffer.length);
}

function pushAiTrace(entry: AiTraceEntry): void {
  aiTraceBuffer.push(entry);
  if (aiTraceBuffer.length > 400) aiTraceBuffer.splice(0, aiTraceBuffer.length - 400);
}

function defaultTimeoutMs(maxTokens: number): number {
  if (maxTokens >= 4000) return 170_000;
  if (maxTokens >= 2000) return 120_000;
  if (maxTokens >= 1000) return 90_000;
  return 60_000;
}

async function callSingleLiteLlmModel(params: {
  baseUrl: string;
  apiKey: string;
  model: string;
  messages: LiteLlmChatMessage[];
  temperature?: number;
  maxTokens?: number;
  responseFormatJson?: boolean;
  timeoutMs?: number;
}): Promise<{
  ok: boolean;
  text: string;
  promptTokens: number;
  completionTokens: number;
  latencyMs: number;
  error?: string;
}> {
  const started = Date.now();
  try {
    const ctrl = new AbortController();
    const timer = setTimeout(
      () => ctrl.abort(),
      params.timeoutMs ?? defaultTimeoutMs(params.maxTokens ?? 2600)
    );
    const isHeavyThinkingAlias =
      params.model === "document-generator" || params.model === "reasoning-model";
    const isReasoningBackend = /gpt-oss|qwen3/i.test(params.model);
    const effectiveMaxTokens = isHeavyThinkingAlias
      ? Math.max(params.maxTokens ?? 2600, 4096)
      : isReasoningBackend
        ? Math.max(params.maxTokens ?? 2600, 2400)
        : params.maxTokens ?? 2600;

    const body: Record<string, unknown> = {
      model: params.model,
      messages: params.messages,
      temperature: params.temperature ?? 0.4,
      max_tokens: effectiveMaxTokens,
    };
    if (/gpt-oss/i.test(params.model)) {
      body.reasoning_effort = "low";
    }

    const res = await fetch(`${params.baseUrl}/v1/chat/completions`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${params.apiKey}`,
      },
      body: JSON.stringify(body),
      signal: ctrl.signal,
    });
    clearTimeout(timer);

    const latencyMs = Date.now() - started;
    if (!res.ok) {
      const errTxt = await res.text().catch(() => "");
      return {
        ok: false,
        text: "",
        promptTokens: 0,
        completionTokens: 0,
        latencyMs,
        error: `HTTP ${res.status}: ${errTxt.slice(0, 220)}`,
      };
    }

    const data = (await res.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
      usage?: { prompt_tokens?: number; completion_tokens?: number };
    };
    const text = (data.choices?.[0]?.message?.content || "").trim();
    const minLen = (params.maxTokens ?? 2600) >= 100 ? 15 : 1;
    const missingJsonShape =
      Boolean(params.responseFormatJson) &&
      (!text.includes("{") || !text.includes("}")) &&
      (!text.includes("[") || !text.includes("]"));

    if (!text || text.length < minLen || missingJsonShape || hasDegenerateRepetitionLoop(text)) {
      return {
        ok: false,
        text: "",
        promptTokens: 0,
        completionTokens: 0,
        latencyMs,
        error: hasDegenerateRepetitionLoop(text)
          ? "Tekrar döngüsü (repetition loop) tespit edildi — sonraki modele geçiliyor"
          : `Eksik/kesik model yanıtı (${text.length} kr) — sonraki yedeğe geçiliyor`,
      };
    }

    return {
      ok: true,
      text,
      promptTokens: data.usage?.prompt_tokens || 0,
      completionTokens: data.usage?.completion_tokens || 0,
      latencyMs,
    };
  } catch (err) {
    return {
      ok: false,
      text: "",
      promptTokens: 0,
      completionTokens: 0,
      latencyMs: Date.now() - started,
      error: err instanceof Error ? err.message : String(err),
    };
  }
}

async function callDirectGeminiFallback(params: {
  messages: LiteLlmChatMessage[];
  temperature?: number;
  responseFormatJson?: boolean;
}): Promise<LiteLlmCallResult | null> {
  const dbKey = await getSystemSetting("GEMINI_API_KEY", "").catch(() => "");
  const apiKey = dbKey || process.env.GEMINI_API_KEY || "";
  if (!apiKey) return null;

  const model = process.env.GEMINI_MODEL || "gemini-2.5-flash";
  const systemText = params.messages
    .filter((m) => m.role === "system")
    .map((m) => m.content)
    .join("\n\n");
  const userText = params.messages
    .filter((m) => m.role !== "system")
    .map((m) => `${m.role === "assistant" ? "[Önceki Yanıt]\n" : ""}${m.content}`)
    .join("\n\n");

  const started = Date.now();
  try {
    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;
    const res = await fetch(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        ...(systemText ? { systemInstruction: { parts: [{ text: systemText }] } } : {}),
        contents: [{ role: "user", parts: [{ text: userText }] }],
        generationConfig: {
          temperature: params.temperature ?? 0.4,
          ...(params.responseFormatJson ? { responseMimeType: "application/json" } : {}),
        },
      }),
    });
    const latencyMs = Date.now() - started;
    if (!res.ok) return null;
    const json = (await res.json()) as {
      candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
      usageMetadata?: { promptTokenCount?: number; candidatesTokenCount?: number };
    };
    const text = (json.candidates?.[0]?.content?.parts?.[0]?.text || "").trim();
    if (!text) return null;
    return {
      ok: true,
      text,
      modelUsed: `direct-gemini/${model}`,
      provider: "google",
      promptTokens: json.usageMetadata?.promptTokenCount || 0,
      completionTokens: json.usageMetadata?.candidatesTokenCount || 0,
      latencyMs,
    };
  } catch {
    return null;
  }
}

const modelCooldownUntil = new Map<string, number>();
const CIRCUIT_BREAKER_COOLDOWN_MS = 15 * 60 * 1000;
const TIMEOUT_COOLDOWN_MS = 3 * 60 * 1000;

function isModelInCooldown(alias: string): boolean {
  const until = modelCooldownUntil.get(alias);
  if (!until) return false;
  if (Date.now() >= until) {
    modelCooldownUntil.delete(alias);
    return false;
  }
  return true;
}

function shouldTripCircuitBreaker(errMsg?: string): boolean {
  if (!errMsg) return false;
  return /HTTP (429|502|503|504)/i.test(errMsg);
}

function isTimeoutError(errMsg?: string): boolean {
  return Boolean(errMsg && /abort|timeout|timed out/i.test(errMsg));
}

export async function callLiteLlmChat(params: {
  role?: AmuraAiRole;
  explicitModels?: Array<{ alias: string; provider: string }>;
  excludeProviders?: string[];
  messages: LiteLlmChatMessage[];
  temperature?: number;
  maxTokens?: number;
  responseFormatJson?: boolean;
  timeoutMs?: number;
}): Promise<LiteLlmCallResult> {
  const cfg = getLiteLlmConfig();
  const role = params.role || "chat-model";
  const baseCandidates =
    params.explicitModels && params.explicitModels.length > 0
      ? params.explicitModels
      : AMURA_ROLE_CHAINS[role].candidates;

  const excluded = new Set((params.excludeProviders || []).map((p) => p.toLowerCase()));
  const filtered = baseCandidates.filter((c) => !excluded.has(c.provider.toLowerCase()));
  const pool = filtered.length > 0 ? filtered : baseCandidates;

  const healthyPool = pool.filter((c) => !isModelInCooldown(c.alias));
  const candidates = healthyPool.length > 0 ? healthyPool : pool;

  const errors: string[] = [];

  if (cfg.configured) {
    for (const candidate of candidates) {
      const attempt = await callSingleLiteLlmModel({
        baseUrl: cfg.baseUrl,
        apiKey: cfg.apiKey,
        model: candidate.alias,
        messages: params.messages,
        temperature: params.temperature,
        maxTokens: params.maxTokens,
        responseFormatJson: params.responseFormatJson,
        timeoutMs: params.timeoutMs,
      });
      pushAiTrace({
        alias: candidate.alias,
        ok: attempt.ok,
        error: attempt.error,
        latencyMs: attempt.latencyMs,
      });
      if (attempt.ok) {
        modelCooldownUntil.delete(candidate.alias);
        return {
          ok: true,
          text: attempt.text,
          modelUsed: candidate.alias,
          provider: candidate.provider,
          promptTokens: attempt.promptTokens,
          completionTokens: attempt.completionTokens,
          latencyMs: attempt.latencyMs,
        };
      }
      if (shouldTripCircuitBreaker(attempt.error)) {
        modelCooldownUntil.set(candidate.alias, Date.now() + CIRCUIT_BREAKER_COOLDOWN_MS);
      } else if (isTimeoutError(attempt.error)) {
        modelCooldownUntil.set(candidate.alias, Date.now() + TIMEOUT_COOLDOWN_MS);
      }
      errors.push(`${candidate.alias}: ${attempt.error || "failed"}`);
    }
  }

  const direct = await callDirectGeminiFallback({
    messages: params.messages,
    temperature: params.temperature,
    responseFormatJson: params.responseFormatJson,
  });
  pushAiTrace({
    alias: "direct-gemini",
    ok: Boolean(direct),
    error: direct ? undefined : "Doğrudan Gemini yedeği yanıt vermedi veya anahtar tanımlı değil",
    latencyMs: direct?.latencyMs || 0,
  });
  if (direct) return direct;

  return {
    ok: false,
    text: "",
    modelUsed: "none",
    provider: "none",
    promptTokens: 0,
    completionTokens: 0,
    latencyMs: 0,
    error: errors.join(" | ") || "LITELLM_API_KEY veya GEMINI_API_KEY tanımlı değil.",
  };
}

export interface LiteLlmQuotaSnapshot {
  connected: boolean;
  keyAlias: string | null;
  spendUsd: number;
  maxBudgetUsd: number | null;
  remainingBudgetUsd: number | null;
  budgetResetAt: string | null;
  rpmLimit: number | null;
  tpmLimit: number | null;
  softBudgetCooldown: boolean;
  modelSpend: Array<{ model: string; spendUsd: number }>;
  circuitBreaker: Array<{ alias: string; remainingSec: number }>;
  error?: string;
}

export function getCircuitBreakerSnapshot(): Array<{ alias: string; remainingSec: number }> {
  const now = Date.now();
  const list: Array<{ alias: string; remainingSec: number }> = [];
  for (const [alias, until] of modelCooldownUntil.entries()) {
    const rem = Math.ceil((until - now) / 1000);
    if (rem > 0) {
      list.push({ alias, remainingSec: rem });
    } else {
      modelCooldownUntil.delete(alias);
    }
  }
  return list.sort((a, b) => b.remainingSec - a.remainingSec);
}

export async function getLiteLlmQuotaSnapshot(): Promise<LiteLlmQuotaSnapshot> {
  const cfg = getLiteLlmConfig();
  const circuitBreaker = getCircuitBreakerSnapshot();
  if (!cfg.configured) {
    return {
      connected: false,
      keyAlias: null,
      spendUsd: 0,
      maxBudgetUsd: null,
      remainingBudgetUsd: null,
      budgetResetAt: null,
      rpmLimit: null,
      tpmLimit: null,
      softBudgetCooldown: false,
      modelSpend: [],
      circuitBreaker,
      error: "LITELLM_API_KEY tanımlı değil.",
    };
  }

  try {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 4000);
    const res = await fetch(`${cfg.baseUrl}/key/info`, {
      signal: ctrl.signal,
      headers: { Authorization: `Bearer ${cfg.apiKey}` },
    });
    clearTimeout(timer);
    if (!res.ok) {
      return {
        connected: false,
        keyAlias: null,
        spendUsd: 0,
        maxBudgetUsd: null,
        remainingBudgetUsd: null,
        budgetResetAt: null,
        rpmLimit: null,
        tpmLimit: null,
        softBudgetCooldown: false,
        modelSpend: [],
        circuitBreaker,
        error: `LiteLLM HTTP ${res.status}`,
      };
    }

    const data = (await res.json()) as {
      info?: {
        key_alias?: string;
        spend?: number;
        max_budget?: number | null;
        budget_reset_at?: string | null;
        rpm_limit?: number | null;
        tpm_limit?: number | null;
        soft_budget_cooldown?: boolean;
        model_spend?: Record<string, number>;
      };
    };
    const info = data.info || {};
    const spendUsd = Number((info.spend || 0).toFixed(4));
    const maxBudgetUsd = typeof info.max_budget === "number" ? Number(info.max_budget.toFixed(2)) : null;
    const remainingBudgetUsd =
      maxBudgetUsd != null ? Number(Math.max(0, maxBudgetUsd - spendUsd).toFixed(4)) : null;

    const modelSpend = Object.entries(info.model_spend || {})
      .map(([model, val]) => ({ model, spendUsd: Number(Number(val || 0).toFixed(4)) }))
      .filter((x) => x.spendUsd > 0)
      .sort((a, b) => b.spendUsd - a.spendUsd)
      .slice(0, 12);

    return {
      connected: true,
      keyAlias: info.key_alias || null,
      spendUsd,
      maxBudgetUsd,
      remainingBudgetUsd,
      budgetResetAt: info.budget_reset_at || null,
      rpmLimit: typeof info.rpm_limit === "number" ? info.rpm_limit : null,
      tpmLimit: typeof info.tpm_limit === "number" ? info.tpm_limit : null,
      softBudgetCooldown: Boolean(info.soft_budget_cooldown),
      modelSpend,
      circuitBreaker,
    };
  } catch (err) {
    return {
      connected: false,
      keyAlias: null,
      spendUsd: 0,
      maxBudgetUsd: null,
      remainingBudgetUsd: null,
      budgetResetAt: null,
      rpmLimit: null,
      tpmLimit: null,
      softBudgetCooldown: false,
      modelSpend: [],
      circuitBreaker,
      error: err instanceof Error ? err.message : String(err),
    };
  }
}

export async function callLiteLlmEmbedding(text: string): Promise<{
  embedding: number[];
  modelUsed: string;
}> {
  const cleanText = text.replace(/\s+/g, " ").trim().slice(0, 6000);
  const cfg = getLiteLlmConfig();

  if (cfg.configured && cleanText.length > 0) {
    for (const candidate of AMURA_ROLE_CHAINS["embedding-model"].candidates) {
      try {
        const ctrl = new AbortController();
        const timer = setTimeout(() => ctrl.abort(), 15000);
        const res = await fetch(`${cfg.baseUrl}/v1/embeddings`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${cfg.apiKey}`,
          },
          body: JSON.stringify({
            model: candidate.alias,
            input: cleanText,
            dimensions: 768,
          }),
          signal: ctrl.signal,
        });
        clearTimeout(timer);
        if (res.ok) {
          const json = (await res.json()) as {
            data?: Array<{ embedding?: number[] }>;
          };
          const vec = json.data?.[0]?.embedding;
          if (Array.isArray(vec) && vec.length >= 256) {
            return {
              embedding: normalizeTo768(vec),
              modelUsed: candidate.alias,
            };
          }
        }
      } catch {
        // fallback
      }
    }
  }

  return {
    embedding: buildDeterministicFallbackEmbedding(cleanText),
    modelUsed: "local-trigram-768",
  };
}

function normalizeTo768(vec: number[]): number[] {
  const out = new Array<number>(768).fill(0);
  for (let i = 0; i < Math.min(vec.length, 768); i++) {
    out[i] = Number(vec[i]) || 0;
  }
  let norm = 0;
  for (let i = 0; i < 768; i++) norm += out[i] * out[i];
  const denom = Math.sqrt(norm) || 1;
  return out.map((v) => v / denom);
}

function buildDeterministicFallbackEmbedding(text: string): number[] {
  const vec = new Array<number>(768).fill(0);
  const normalized = text.toLocaleLowerCase("tr-TR").replace(/[^a-zçğıöşü0-9\s]/g, " ");
  const tokens = normalized.split(/\s+/).filter((t) => t.length >= 2);
  for (const tok of tokens) {
    const hash = crypto.createHash("sha256").update(tok).digest();
    const idx1 = hash.readUInt16BE(0) % 768;
    const idx2 = hash.readUInt16BE(2) % 768;
    vec[idx1] += 1;
    vec[idx2] += 0.5;
  }
  return normalizeTo768(vec);
}

export async function fetchLiteLlmModelsInfo(): Promise<{
  reachable: boolean;
  totalModels: number;
  models: Array<{ modelName: string; litellmModel: string; provider: string }>;
  error?: string;
}> {
  const cfg = getLiteLlmConfig();
  if (!cfg.configured) {
    return {
      reachable: false,
      totalModels: 0,
      models: [],
      error: "LITELLM_BASE_URL veya LITELLM_API_KEY tanımlı değil.",
    };
  }
  try {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 5000);
    const res = await fetch(`${cfg.baseUrl}/model/info`, {
      headers: { Authorization: `Bearer ${cfg.apiKey}` },
      signal: ctrl.signal,
    });
    clearTimeout(timer);
    if (!res.ok) {
      return { reachable: false, totalModels: 0, models: [], error: `HTTP ${res.status}` };
    }
    const json = (await res.json()) as {
      data?: Array<{
        model_name?: string;
        litellm_params?: { model?: string };
      }>;
    };
    const models = (json.data || []).map((item) => {
      const mName = item.model_name || "unknown";
      const raw = item.litellm_params?.model || mName;
      const provider = /claude|anthropic/i.test(raw) || /claude/i.test(mName)
        ? "anthropic"
        : raw.includes("gemini")
          ? "google"
          : raw.includes("nvidia") || raw.includes("nemotron")
            ? "nvidia"
            : raw.includes("groq")
              ? "groq"
              : raw.includes("cloudflare") || raw.includes("@cf")
                ? "cloudflare"
                : "other";
      return { modelName: mName, litellmModel: raw, provider };
    });
    return { reachable: true, totalModels: models.length, models };
  } catch (err) {
    return {
      reachable: false,
      totalModels: 0,
      models: [],
      error: err instanceof Error ? err.message : String(err),
    };
  }
}

export async function transcribeTurkishVoice(audioBlob: Blob, filename = "voice.webm"): Promise<{
  ok: boolean;
  text: string;
  error?: string;
}> {
  const cfg = getLiteLlmConfig();
  if (!cfg.configured) {
    return { ok: false, text: "", error: "LITELLM_API_KEY yapılandırılmamış." };
  }
  try {
    const fd = new FormData();
    fd.append("file", audioBlob, filename);
    fd.append("model", "whisper-tr");
    fd.append("language", "tr");

    const res = await fetch(`${cfg.baseUrl}/v1/audio/transcriptions`, {
      method: "POST",
      headers: { Authorization: `Bearer ${cfg.apiKey}` },
      body: fd,
    });
    if (!res.ok) {
      return { ok: false, text: "", error: `HTTP ${res.status}` };
    }
    const data = (await res.json()) as { text?: string };
    return { ok: true, text: (data.text || "").trim() };
  } catch (err) {
    return { ok: false, text: "", error: err instanceof Error ? err.message : String(err) };
  }
}
