import prisma from "@/lib/db";
import { drainAiTrace, resetAiTrace, type AiTraceEntry } from "@/lib/ai/litellm-client";

export type SeoStepStatus = "OK" | "WARN" | "FAILED";

export interface SeoRunAiModelStat {
  model: string;
  ok: number;
  fail: number;
  lastError?: string;
}

export interface SeoRunStep {
  name: string;
  label: string;
  status: SeoStepStatus;
  durationMs: number;
  detail?: string;
  error?: string;
  aiModels?: SeoRunAiModelStat[];
}

export interface SeoRunRecord {
  id: string;
  task: string;
  startedAt: string;
  finishedAt: string | null;
  durationMs: number;
  status: SeoStepStatus;
  steps: SeoRunStep[];
}

export interface SeoRunHandle {
  id: string;
  task: string;
  startedAt: number;
  steps: SeoRunStep[];
}

const MAIN_KEY = "seo.runLog";
const SENTINEL_KEY = "seo.runLog.sentinel";
const MAIN_MAX = 60;
const SENTINEL_MAX = 12;

let runningShift: { task: string; since: number } | null = null;
const SHIFT_STALE_MS = 90 * 60 * 1000;

export function tryAcquireShift(task: string): { ok: true } | { ok: false; runningTask: string; sinceMinutes: number } {
  if (runningShift && Date.now() - runningShift.since < SHIFT_STALE_MS) {
    return {
      ok: false,
      runningTask: runningShift.task,
      sinceMinutes: Math.round((Date.now() - runningShift.since) / 60000),
    };
  }
  runningShift = { task, since: Date.now() };
  return { ok: true };
}

export function releaseShift(task: string): void {
  if (runningShift?.task === task) runningShift = null;
}

export function beginRun(task: string): SeoRunHandle {
  resetAiTrace();
  return {
    id: `${task}-${Date.now().toString(36)}`,
    task,
    startedAt: Date.now(),
    steps: [],
  };
}

function summarizeTrace(trace: AiTraceEntry[]): SeoRunAiModelStat[] {
  const map = new Map<string, SeoRunAiModelStat>();
  for (const t of trace) {
    const cur = map.get(t.alias) || { model: t.alias, ok: 0, fail: 0 };
    if (t.ok) cur.ok++;
    else {
      cur.fail++;
      cur.lastError = (t.error || "bilinmeyen hata").slice(0, 160);
    }
    map.set(t.alias, cur);
  }
  return [...map.values()];
}

function shortDetail(value: unknown): string {
  if (value == null) return "";
  if (typeof value === "string") return value.slice(0, 420);
  try {
    return JSON.stringify(value).slice(0, 420);
  } catch {
    return String(value).slice(0, 420);
  }
}

export async function runLoggedStep<T>(
  run: SeoRunHandle,
  name: string,
  label: string,
  fn: () => Promise<T>,
  fallback: T,
  summarize?: (result: T) => string
): Promise<T> {
  const started = Date.now();
  drainAiTrace();
  try {
    const result = await fn();
    const aiModels = summarizeTrace(drainAiTrace());
    const hadFailover = aiModels.some((m) => m.fail > 0);
    const totalOk = aiModels.reduce((a, m) => a + m.ok, 0);
    const totalFail = aiModels.reduce((a, m) => a + m.fail, 0);
    const allAiCallsFailed = aiModels.length > 0 && totalOk === 0 && totalFail > 0;
    const resultErr =
      result && typeof result === "object" && "error" in (result as Record<string, unknown>)
        ? String((result as Record<string, unknown>).error || "")
        : "";
    run.steps.push({
      name,
      label,
      status: allAiCallsFailed ? "FAILED" : resultErr ? "WARN" : hadFailover ? "WARN" : "OK",
      durationMs: Date.now() - started,
      detail: summarize ? summarize(result).slice(0, 420) : shortDetail(result),
      ...(resultErr
        ? { error: resultErr.slice(0, 300) }
        : allAiCallsFailed
          ? { error: "Bu adımdaki tüm yapay zeka çağrıları başarısız oldu." }
          : {}),
      ...(aiModels.length > 0 ? { aiModels } : {}),
    });
    return result;
  } catch (err) {
    const aiModels = summarizeTrace(drainAiTrace());
    run.steps.push({
      name,
      label,
      status: "FAILED",
      durationMs: Date.now() - started,
      error: (err instanceof Error ? err.message : String(err)).slice(0, 400),
      ...(aiModels.length > 0 ? { aiModels } : {}),
    });
    return fallback;
  }
}

let writeChain: Promise<unknown> = Promise.resolve();

export async function finishRun(run: SeoRunHandle): Promise<SeoRunRecord> {
  const failed = run.steps.filter((s) => s.status === "FAILED").length;
  const warn = run.steps.filter((s) => s.status === "WARN").length;
  const record: SeoRunRecord = {
    id: run.id,
    task: run.task,
    startedAt: new Date(run.startedAt).toISOString(),
    finishedAt: new Date().toISOString(),
    durationMs: Date.now() - run.startedAt,
    status: failed > 0 ? "FAILED" : warn > 0 ? "WARN" : "OK",
    steps: run.steps,
  };

  const key = run.task === "seo_sentinel" ? SENTINEL_KEY : MAIN_KEY;
  const max = run.task === "seo_sentinel" ? SENTINEL_MAX : MAIN_MAX;
  const write = async () => {
    try {
      const row = await prisma.siteSetting.findUnique({ where: { key } });
      const existing = Array.isArray(row?.valueJson) ? (row.valueJson as unknown as SeoRunRecord[]) : [];
      const next = [record, ...existing].slice(0, max);
      await prisma.siteSetting.upsert({
        where: { key },
        create: { key, group: "SEO", valueJson: next as unknown as object },
        update: { valueJson: next as unknown as object },
      });
    } catch (err) {
      console.error("[SEO_RUN_LOG_WRITE_FAILED]", run.task, err instanceof Error ? err.message : err);
    }
  };
  writeChain = writeChain.then(write, write);
  await writeChain;
  return record;
}

export async function getSeoRunLogs(): Promise<{
  runs: SeoRunRecord[];
  sentinelRuns: SeoRunRecord[];
}> {
  const [main, sentinel] = await Promise.all([
    prisma.siteSetting.findUnique({ where: { key: MAIN_KEY } }).catch(() => null),
    prisma.siteSetting.findUnique({ where: { key: SENTINEL_KEY } }).catch(() => null),
  ]);
  return {
    runs: Array.isArray(main?.valueJson) ? (main.valueJson as unknown as SeoRunRecord[]) : [],
    sentinelRuns: Array.isArray(sentinel?.valueJson)
      ? (sentinel.valueJson as unknown as SeoRunRecord[])
      : [],
  };
}
