import prisma from "@/lib/db";
import { buildServiceSeoSlug, getSiteBaseUrl } from "@/lib/seo-utils";

/**
 * SİTE SAĞLIĞI DENETİMİ (haftalık + manuel): canlı site üzerinde
 *  1) PageSpeed Insights (mobil): performans/SEO puanı, LCP, CLS, TBT
 *  2) Yapılandırılmış veri (JSON-LD): ana sayfa / servis / koleksiyon / blog sayfalarında beklenen şema türleri
 *  3) Sitemap & robots.txt: URL sayısı, örneklenen URL'lerin HTTP durumu, robots içinde Sitemap satırı
 * Sonuç `SiteSetting.seo.siteHealth` içinde saklanır ve panelde gösterilir.
 */

const STORE_KEY = "seo.siteHealth";

export interface PageSpeedResult {
  url: string;
  label: string;
  ok: boolean;
  error?: string;
  performance?: number;
  seo?: number;
  lcpMs?: number;
  cls?: number;
  tbtMs?: number;
}

export interface SchemaResult {
  url: string;
  label: string;
  ok: boolean;
  httpStatus: number;
  types: string[];
  missing: string[];
}

export interface SiteHealthReport {
  generatedAt: string;
  pageSpeed: PageSpeedResult[];
  schema: SchemaResult[];
  sitemap: {
    ok: boolean;
    error?: string;
    urlCount: number;
    sampled: number;
    badStatus: Array<{ url: string; status: number }>;
    robotsHasSitemap: boolean;
    robotsBlocksAll: boolean;
  };
  issues: string[];
}

async function fetchText(url: string, timeoutMs = 12_000): Promise<{ status: number; text: string }> {
  try {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), timeoutMs);
    const res = await fetch(url, {
      signal: ctrl.signal,
      headers: { "User-Agent": "Mozilla/5.0 (compatible; OnayTR-SiteHealth/1.0)" },
      redirect: "follow",
    });
    clearTimeout(timer);
    return { status: res.status, text: await res.text() };
  } catch {
    return { status: 0, text: "" };
  }
}

function extractJsonLdTypes(html: string): { types: Set<string>; hasOffers: boolean } {
  const types = new Set<string>();
  let hasOffers = false;
  const re = /<script[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi;
  let m: RegExpExecArray | null;
  const visit = (node: unknown) => {
    if (Array.isArray(node)) return node.forEach(visit);
    if (!node || typeof node !== "object") return;
    const o = node as Record<string, unknown>;
    const t = o["@type"];
    for (const x of Array.isArray(t) ? t : t ? [t] : []) types.add(String(x));
    if (o.offers) hasOffers = true;
    if (o["@graph"]) visit(o["@graph"]);
    for (const v of Object.values(o)) if (v && typeof v === "object") visit(v);
  };
  while ((m = re.exec(html)) !== null) {
    try {
      visit(JSON.parse(m[1].trim()));
    } catch {
      // geçersiz JSON-LD bloğu
    }
  }
  return { types, hasOffers };
}

async function sampleUrls(site: string): Promise<Array<{ url: string; label: string; expect: string[] }>> {
  const [services, blogs, collection] = await Promise.all([
    prisma.service
      .findMany({ where: { isActive: true }, orderBy: { sortOrder: "asc" }, take: 2, select: { providerCode: true, slug: true } })
      .catch(() => []),
    prisma.blogPost
      .findMany({ where: { status: "PUBLISHED" }, orderBy: { publishedAt: "desc" }, take: 2, select: { slug: true } })
      .catch(() => []),
    prisma.seoCollectionPage
      .findFirst({ where: { isActive: true }, select: { slug: true } })
      .catch(() => null),
  ]);
  return [
    { url: `${site}/`, label: "Ana sayfa", expect: ["Organization|WebSite"] },
    { url: `${site}/services`, label: "Servisler Kataloğu", expect: ["BreadcrumbList|ItemList"] },
    ...services.map((s) => ({
      url: `${site}/${buildServiceSeoSlug(s.providerCode, s.slug)}`,
      label: "Servis",
      expect: ["Service|Product|SoftwareApplication", "BreadcrumbList"],
    })),
    ...(collection ? [{ url: `${site}/koleksiyon/${collection.slug}`, label: "Koleksiyon", expect: ["BreadcrumbList", "CollectionPage|ItemList|FAQPage"] }] : []),
    ...blogs.map((b) => ({ url: `${site}/blog/${b.slug}`, label: "Blog", expect: ["Article|BlogPosting", "BreadcrumbList"] })),
  ];
}

async function checkSchema(site: string): Promise<SchemaResult[]> {
  const out: SchemaResult[] = [];
  for (const s of await sampleUrls(site)) {
    const { status, text } = await fetchText(s.url);
    const { types } = extractJsonLdTypes(text);
    const missing = s.expect.filter((need) => !need.split("|").some((t) => types.has(t)));
    out.push({ url: s.url, label: s.label, ok: status === 200 && missing.length === 0, httpStatus: status, types: [...types], missing });
  }
  return out;
}

async function checkSitemap(site: string): Promise<SiteHealthReport["sitemap"]> {
  const base = {
    ok: false,
    urlCount: 0,
    sampled: 0,
    badStatus: [] as Array<{ url: string; status: number }>,
    robotsHasSitemap: false,
    robotsBlocksAll: false,
  };
  const robots = await fetchText(`${site}/robots.txt`);
  base.robotsHasSitemap = /^\s*sitemap\s*:/im.test(robots.text);
  base.robotsBlocksAll = /user-agent\s*:\s*\*\s*[\r\n]+(?:\s*(?:allow|crawl-delay)[^\r\n]*[\r\n]+)*\s*disallow\s*:\s*\/\s*$/im.test(robots.text);

  const sm = await fetchText(`${site}/sitemap.xml`, 20_000);
  if (sm.status !== 200) return { ...base, error: `sitemap.xml HTTP ${sm.status}` };
  let locs = [...sm.text.matchAll(/<loc>\s*([^<\s]+)\s*<\/loc>/gi)].map((m) => m[1]);
  if (/<sitemapindex/i.test(sm.text) && locs.length > 0) {
    const all: string[] = [];
    for (const child of locs.slice(0, 6)) {
      const c = await fetchText(child, 20_000);
      all.push(...[...c.text.matchAll(/<loc>\s*([^<\s]+)\s*<\/loc>/gi)].map((m) => m[1]));
    }
    locs = all;
  }
  base.urlCount = locs.length;
  const sample = [...locs].sort(() => Math.random() - 0.5).slice(0, 12);
  base.sampled = sample.length;
  for (const url of sample) {
    const { status } = await fetchText(url, 10_000);
    if (status !== 200) base.badStatus.push({ url, status });
  }
  return { ...base, ok: locs.length > 0 && base.badStatus.length === 0 && base.robotsHasSitemap && !base.robotsBlocksAll };
}

async function checkPageSpeed(site: string): Promise<PageSpeedResult[]> {
  const key = process.env.PAGESPEED_API_KEY || "";
  const targets = (await sampleUrls(site)).filter((s) => ["Ana sayfa", "Servisler Kataloğu", "Servis", "Blog"].includes(s.label));
  const seen = new Set<string>();
  const picks = targets.filter((t) => (seen.has(t.label) ? false : (seen.add(t.label), true)));
  const out: PageSpeedResult[] = [];
  for (const t of picks) {
    try {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 75_000);
      const api = `https://www.googleapis.com/pagespeedonline/v5/runPagespeed?url=${encodeURIComponent(t.url)}&strategy=mobile&category=performance&category=seo${key ? `&key=${key}` : ""}`;
      const res = await fetch(api, { signal: ctrl.signal });
      clearTimeout(timer);
      if (!res.ok) {
        out.push({ url: t.url, label: t.label, ok: false, error: `PageSpeed HTTP ${res.status}${res.status === 429 ? " (kota; PAGESPEED_API_KEY tanımlayın)" : ""}` });
        continue;
      }
      const j = (await res.json()) as {
        lighthouseResult?: {
          categories?: { performance?: { score?: number }; seo?: { score?: number } };
          audits?: Record<string, { numericValue?: number }>;
        };
      };
      const lr = j.lighthouseResult;
      out.push({
        url: t.url,
        label: t.label,
        ok: true,
        performance: Math.round((lr?.categories?.performance?.score ?? 0) * 100),
        seo: Math.round((lr?.categories?.seo?.score ?? 0) * 100),
        lcpMs: Math.round(lr?.audits?.["largest-contentful-paint"]?.numericValue ?? 0),
        cls: Number((lr?.audits?.["cumulative-layout-shift"]?.numericValue ?? 0).toFixed(3)),
        tbtMs: Math.round(lr?.audits?.["total-blocking-time"]?.numericValue ?? 0),
      });
    } catch (err) {
      out.push({ url: t.url, label: t.label, ok: false, error: err instanceof Error ? err.message : String(err) });
    }
  }
  return out;
}

export async function runSiteHealthCheck(): Promise<SiteHealthReport> {
  const site = (await getSiteBaseUrl()).replace(/\/$/, "");
  const [schema, sitemap, pageSpeed] = await Promise.all([checkSchema(site), checkSitemap(site), checkPageSpeed(site)]);
  const issues: string[] = [];
  for (const s of schema) {
    if (!s.ok) {
      issues.push(`${s.label} (${s.url.replace(site, "")}): ${s.httpStatus !== 200 ? `HTTP ${s.httpStatus}` : `eksik şema: ${s.missing.join(", ")}`}`);
    }
  }
  if (!sitemap.ok) {
    issues.push(
      sitemap.error ||
        [
          sitemap.badStatus.length ? `sitemap'te ${sitemap.badStatus.length}/${sitemap.sampled} örnek URL 200 dönmüyor` : "",
          !sitemap.robotsHasSitemap ? "robots.txt içinde Sitemap satırı yok" : "",
          sitemap.robotsBlocksAll ? "robots.txt tüm siteyi engelliyor olabilir!" : "",
        ]
          .filter(Boolean)
          .join("; ")
    );
  }
  for (const p of pageSpeed) {
    if (!p.ok) issues.push(`PageSpeed ${p.label}: ${p.error}`);
    else {
      if ((p.performance ?? 100) < 60) issues.push(`${p.label} mobil performans düşük (${p.performance}/100, LCP ${((p.lcpMs ?? 0) / 1000).toFixed(1)} sn)`);
      if ((p.cls ?? 0) > 0.1) issues.push(`${p.label} CLS yüksek (${p.cls})`);
    }
  }
  const report: SiteHealthReport = { generatedAt: new Date().toISOString(), pageSpeed, schema, sitemap, issues };
  const payload = report as unknown as object;
  await prisma.siteSetting.upsert({
    where: { key: STORE_KEY },
    create: { key: STORE_KEY, group: "SEO", valueJson: payload },
    update: { valueJson: payload },
  });
  return report;
}

export async function getCachedSiteHealth(): Promise<SiteHealthReport | null> {
  try {
    const row = await prisma.siteSetting.findUnique({ where: { key: STORE_KEY } });
    return (row?.valueJson as unknown as SiteHealthReport) || null;
  } catch {
    return null;
  }
}
