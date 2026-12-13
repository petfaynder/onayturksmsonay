import prisma from "@/lib/db";
import { buildServiceSeoSlug, getEnvSiteUrl, getSiteBaseUrl } from "@/lib/seo-utils";
import { getGoogleAccessToken, getSeoAutopilotConfig } from "./seo-data-providers";

const STORE_KEY = "seo.indexMonitor";

export interface IndexInspectionResult {
  url: string;
  label: string;
  ok: boolean;
  error?: string;
  verdict?: string;
  coverageState?: string;
  indexed?: boolean;
  robotsBlocked?: boolean;
  userCanonical?: string;
  googleCanonical?: string;
  canonicalMismatch?: boolean;
  lastCrawlTime?: string;
}

export interface IndexMonitorReport {
  generatedAt: string;
  siteUrl: string;
  results: IndexInspectionResult[];
  indexedCount: number;
  notIndexedCount: number;
  errorCount: number;
  issues: string[];
}

async function inspectUrl(token: string, siteUrl: string, inspectionUrl: string): Promise<Omit<IndexInspectionResult, "url" | "label">> {
  try {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 15_000);
    const res = await fetch("https://searchconsole.googleapis.com/v1/urlInspection/index:inspect", {
      method: "POST",
      signal: ctrl.signal,
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify({ inspectionUrl, siteUrl }),
    });
    clearTimeout(timer);
    if (!res.ok) {
      return { ok: false, error: `GSC URL Inspection HTTP ${res.status}` };
    }
    const json = (await res.json()) as {
      inspectionResult?: {
        indexStatusResult?: {
          verdict?: string;
          coverageState?: string;
          robotsTxtState?: string;
          indexingState?: string;
          userCanonical?: string;
          googleCanonical?: string;
          lastCrawlTime?: string;
        };
      };
    };
    const r = json.inspectionResult?.indexStatusResult;
    if (!r) return { ok: false, error: "inspectionResult boş döndü" };
    const indexed = r.verdict === "PASS" && /indexed/i.test(r.coverageState || "");
    return {
      ok: true,
      verdict: r.verdict,
      coverageState: r.coverageState,
      indexed,
      robotsBlocked: r.robotsTxtState === "DISALLOWED",
      userCanonical: r.userCanonical,
      googleCanonical: r.googleCanonical,
      canonicalMismatch: Boolean(r.userCanonical && r.googleCanonical && r.userCanonical !== r.googleCanonical),
      lastCrawlTime: r.lastCrawlTime,
    };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : String(err) };
  }
}

async function pickSampleUrls(): Promise<Array<{ url: string; label: string }>> {
  const site = (await getSiteBaseUrl().catch(() => getEnvSiteUrl())).replace(/\/$/, "");
  const [services, blogs] = await Promise.all([
    prisma.service.findMany({ where: { isActive: true }, orderBy: { sortOrder: "asc" }, take: 8, select: { providerCode: true, slug: true, name: true } }),
    prisma.blogPost.findMany({ where: { status: "PUBLISHED" }, orderBy: { publishedAt: "desc" }, take: 6, select: { slug: true, title: true } }),
  ]);
  const out: Array<{ url: string; label: string }> = [
    { url: `${site}/`, label: "Ana sayfa" },
    { url: `${site}/services`, label: "Servisler & Fiyat Kataloğu" },
    { url: `${site}/numara-kiralama`, label: "Sanal Numara Kiralama" },
    { url: `${site}/blog`, label: "Blog Ana Sayfa" },
  ];
  for (const s of services) {
    const slug = buildServiceSeoSlug(s.providerCode, s.slug);
    out.push({ url: `${site}/${slug}`, label: `Servis: ${s.name}` });
  }
  for (const b of blogs) out.push({ url: `${site}/blog/${b.slug}`, label: `Blog: ${b.title.slice(0, 40)}` });
  return out;
}

export async function runIndexMonitorCheck(): Promise<IndexMonitorReport> {
  const cfg = await getSeoAutopilotConfig();
  const token = await getGoogleAccessToken(cfg.gscServiceAccountJson);
  const siteUrl = cfg.gscSiteUrl;
  const targets = await pickSampleUrls();

  if (!token) {
    const report: IndexMonitorReport = {
      generatedAt: new Date().toISOString(),
      siteUrl,
      results: [],
      indexedCount: 0,
      notIndexedCount: 0,
      errorCount: 0,
      issues: ["Search Console servis hesabı token'ı alınamadı (seo.autopilot.gscServiceAccountJson eksik/geçersiz)."],
    };
    await persist(report);
    return report;
  }

  const results: IndexInspectionResult[] = [];
  for (const t of targets) {
    const r = await inspectUrl(token, siteUrl, t.url);
    results.push({ url: t.url, label: t.label, ...r });
    await new Promise((res) => setTimeout(res, 250));
  }

  const indexedCount = results.filter((r) => r.indexed).length;
  const notIndexedCount = results.filter((r) => r.ok && !r.indexed).length;
  const errorCount = results.filter((r) => !r.ok).length;
  const issues: string[] = [];
  for (const r of results) {
    if (!r.ok) continue;
    if (r.robotsBlocked) issues.push(`${r.label}: robots.txt tarafından engellenmiş!`);
    else if (r.canonicalMismatch) issues.push(`${r.label}: canonical uyuşmazlığı (biz: ${r.userCanonical} / Google: ${r.googleCanonical})`);
    else if (!r.indexed) issues.push(`${r.label}: indekslenmemiş (${r.coverageState || r.verdict})`);
  }

  const report: IndexMonitorReport = {
    generatedAt: new Date().toISOString(),
    siteUrl,
    results,
    indexedCount,
    notIndexedCount,
    errorCount,
    issues,
  };
  await persist(report);
  return report;
}

async function persist(report: IndexMonitorReport): Promise<void> {
  const payload = report as unknown as object;
  await prisma.siteSetting.upsert({
    where: { key: STORE_KEY },
    create: { key: STORE_KEY, group: "SEO", valueJson: payload },
    update: { valueJson: payload },
  });
}

export async function getCachedIndexMonitor(): Promise<IndexMonitorReport | null> {
  try {
    const row = await prisma.siteSetting.findUnique({ where: { key: STORE_KEY } });
    return (row?.valueJson as unknown as IndexMonitorReport) || null;
  } catch {
    return null;
  }
}
