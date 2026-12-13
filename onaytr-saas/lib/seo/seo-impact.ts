import prisma from "@/lib/db";
import { fetchGscPageDaily } from "./seo-data-providers";

const STORE_KEY = "seo.impactReport";
const EXCLUDED_TYPES = new Set(["AUTO_404_REDIRECT", "ZOMBIE_ARCHIVE", "SELF_VERIFY_ROLLBACK", "INTERNAL_LINK"]);

export type ImpactVerdict = "WAITING" | "NODATA" | "UP" | "NEUTRAL" | "DOWN";

export interface ImpactRow {
  actionId: string;
  actionType: string;
  url: string;
  keyword: string | null;
  createdAt: string;
  ageDays: number;
  beforeImprPerDay: number;
  afterImprPerDay: number;
  beforeClicks: number;
  afterClicks: number;
  beforePos: number | null;
  afterPos: number | null;
  adjustedRatio: number | null;
  verdict: ImpactVerdict;
}

export interface ImpactReport {
  ok: boolean;
  error?: string;
  generatedAt: string;
  siteTrendRatio: number | null;
  summary: Record<string, Record<ImpactVerdict, number>>;
  overall: Record<ImpactVerdict, number>;
  rows: ImpactRow[];
}

const emptyCounts = (): Record<ImpactVerdict, number> => ({ WAITING: 0, NODATA: 0, UP: 0, NEUTRAL: 0, DOWN: 0 });

function toPath(url: string): string {
  const p = url.replace(/^https?:\/\/[^/]+/i, "").split("?")[0].split("#")[0];
  return (p.length > 1 ? p.replace(/\/+$/, "") : p || "/").toLowerCase();
}

const day = (d: Date) => d.toISOString().slice(0, 10);

export async function computeImpactReport(): Promise<ImpactReport> {
  const generatedAt = new Date().toISOString();
  const gsc = await fetchGscPageDaily(80);
  if (!gsc.ok) {
    return { ok: false, error: gsc.error, generatedAt, siteTrendRatio: null, summary: {}, overall: emptyCounts(), rows: [] };
  }

  const byPage = new Map<string, Map<string, { c: number; i: number; posW: number }>>();
  const siteByDate = new Map<string, number>();
  let maxDate = "";
  for (const r of gsc.rows) {
    const path = toPath(r.page);
    let m = byPage.get(path);
    if (!m) byPage.set(path, (m = new Map()));
    const cur = m.get(r.date) || { c: 0, i: 0, posW: 0 };
    cur.c += r.clicks;
    cur.i += r.impressions;
    cur.posW += r.position * r.impressions;
    m.set(r.date, cur);
    siteByDate.set(r.date, (siteByDate.get(r.date) || 0) + r.impressions);
    if (r.date > maxDate) maxDate = r.date;
  }
  if (!maxDate) {
    return { ok: true, generatedAt, siteTrendRatio: null, summary: {}, overall: emptyCounts(), rows: [] };
  }

  const maxD = new Date(`${maxDate}T00:00:00Z`);
  const sumSite = (from: Date, to: Date) => {
    let s = 0;
    for (let d = new Date(from); d <= to; d = new Date(d.getTime() + 86400000)) s += siteByDate.get(day(d)) || 0;
    return s;
  };
  const recent = sumSite(new Date(maxD.getTime() - 13 * 86400000), maxD) / 14;
  const prev = sumSite(new Date(maxD.getTime() - 27 * 86400000), new Date(maxD.getTime() - 14 * 86400000)) / 14;
  const siteTrendRatio = prev > 0 ? recent / prev : null;

  const actions = await prisma.seoAutonomousAction.findMany({
    where: { createdAt: { gte: new Date(Date.now() - 80 * 86400000) }, status: { not: "ROLLED_BACK" } },
    orderBy: { createdAt: "desc" },
    take: 400,
    select: { id: true, actionType: true, targetUrl: true, keyword: true, createdAt: true },
  });

  const rows: ImpactRow[] = [];
  for (const a of actions) {
    if (EXCLUDED_TYPES.has(a.actionType) || !a.targetUrl.startsWith("/")) continue;
    const pageDays = byPage.get(toPath(a.targetUrl)) || new Map();
    const t0 = new Date(`${day(a.createdAt)}T00:00:00Z`);
    const ageDays = Math.floor((Date.now() - a.createdAt.getTime()) / 86400000);

    const agg = (from: Date, to: Date) => {
      let c = 0, i = 0, posW = 0, n = 0;
      for (let d = new Date(from); d <= to; d = new Date(d.getTime() + 86400000)) {
        const row = pageDays.get(day(d));
        if (row) { c += row.c; i += row.i; posW += row.posW; }
        n++;
      }
      return { c, i, pos: i > 0 ? posW / i : null, n };
    };
    const before = agg(new Date(t0.getTime() - 14 * 86400000), new Date(t0.getTime() - 86400000));
    const afterFrom = new Date(t0.getTime() + 3 * 86400000);
    const after = afterFrom <= maxD ? agg(afterFrom, maxD) : { c: 0, i: 0, pos: null, n: 0 };

    const bRate = before.i / 14;
    const aRate = after.n > 0 ? after.i / after.n : 0;
    let verdict: ImpactVerdict;
    let adjusted: number | null = null;
    if (ageDays < 10 || after.n < 7) verdict = "WAITING";
    else if (before.i + after.i < 20) verdict = "NODATA";
    else {
      const raw = bRate > 0 ? aRate / bRate : aRate > 0 ? 3 : 1;
      adjusted = siteTrendRatio && siteTrendRatio > 0 ? raw / siteTrendRatio : raw;
      verdict = adjusted >= 1.25 ? "UP" : adjusted <= 0.75 ? "DOWN" : "NEUTRAL";
    }
    rows.push({
      actionId: a.id,
      actionType: a.actionType,
      url: a.targetUrl,
      keyword: a.keyword,
      createdAt: a.createdAt.toISOString(),
      ageDays,
      beforeImprPerDay: Number(bRate.toFixed(2)),
      afterImprPerDay: Number(aRate.toFixed(2)),
      beforeClicks: before.c,
      afterClicks: after.c,
      beforePos: before.pos ? Number(before.pos.toFixed(1)) : null,
      afterPos: after.pos ? Number(after.pos.toFixed(1)) : null,
      adjustedRatio: adjusted !== null ? Number(adjusted.toFixed(2)) : null,
      verdict,
    });
  }

  const summary: Record<string, Record<ImpactVerdict, number>> = {};
  const overall = emptyCounts();
  for (const r of rows) {
    (summary[r.actionType] ||= emptyCounts())[r.verdict]++;
    overall[r.verdict]++;
  }
  return { ok: true, generatedAt, siteTrendRatio: siteTrendRatio !== null ? Number(siteTrendRatio.toFixed(2)) : null, summary, overall, rows };
}

export async function refreshImpactReport(): Promise<ImpactReport> {
  const report = await computeImpactReport();
  if (report.ok) {
    const payload = { ...report, rows: report.rows.slice(0, 150) } as unknown as object;
    await prisma.siteSetting.upsert({
      where: { key: STORE_KEY },
      create: { key: STORE_KEY, group: "SEO", valueJson: payload },
      update: { valueJson: payload },
    });
  }
  return report;
}

export async function getCachedImpactReport(): Promise<ImpactReport | null> {
  try {
    const row = await prisma.siteSetting.findUnique({ where: { key: STORE_KEY } });
    return (row?.valueJson as unknown as ImpactReport) || null;
  } catch {
    return null;
  }
}
