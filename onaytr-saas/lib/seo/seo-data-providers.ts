import crypto from "crypto";
import prisma from "@/lib/db";
import { callLiteLlmEmbedding } from "@/lib/ai/litellm-client";
import { findSimilarContent } from "@/lib/ai/amura-pgvector";
import { buildServiceSeoSlug, getEnvSiteUrl, getSiteBaseUrl } from "@/lib/seo-utils";

export interface SeoProviderRuntimeConfig {
  mode: "FULL_AUTO" | "SEMI_AUTO" | "PAUSED";
  maxBlogsPerDay: number;
  maxMetaFixesPerDay: number;
  maxAuditRepairsPerDay: number;
  gscSiteUrl: string;
  gscServiceAccountJson: string;
  serpbearUrl: string;
  serpbearApiKey: string;
  dataForSeoLogin: string;
  dataForSeoPassword: string;
  indexNowKey: string;
  monthlyReportEmail: string;
}

export const DEFAULT_SEO_AUTOPILOT_CONFIG: SeoProviderRuntimeConfig = {
  mode: "FULL_AUTO",
  maxBlogsPerDay: 1,
  maxMetaFixesPerDay: 5,
  maxAuditRepairsPerDay: 15,
  gscSiteUrl: process.env.GSC_SITE_URL || "sc-domain:onaytr.com",
  gscServiceAccountJson: process.env.GSC_SERVICE_ACCOUNT_JSON || "",
  serpbearUrl: process.env.SERPBEAR_URL || "",
  serpbearApiKey: process.env.SERPBEAR_API_KEY || "",
  dataForSeoLogin: process.env.DATAFORSEO_LOGIN || "",
  dataForSeoPassword: process.env.DATAFORSEO_PASSWORD || "",
  indexNowKey: process.env.INDEXNOW_KEY || "",
  monthlyReportEmail: process.env.SEO_REPORT_EMAIL || "",
};

export interface TrackedCompetitor {
  domain: string;
  label: string;
  estMonthlyTraffic: number;
  organicKeywords: number;
  source: string;
  lastScannedAt: string;
}

export const DEFAULT_TRACKED_COMPETITORS: TrackedCompetitor[] = [
  { domain: "smsonay.com", label: "Büyük SMS Onay Rakibi", estMonthlyTraffic: 28500, organicKeywords: 420, source: "AUTO_DISCOVERED", lastScannedAt: new Date().toISOString() },
  { domain: "onaylasms.com", label: "Sanal Numara Rakibi", estMonthlyTraffic: 16400, organicKeywords: 310, source: "AUTO_DISCOVERED", lastScannedAt: new Date().toISOString() },
  { domain: "mobilonay.net", label: "Mobil Onay Rakibi", estMonthlyTraffic: 12900, organicKeywords: 265, source: "AUTO_DISCOVERED", lastScannedAt: new Date().toISOString() },
  { domain: "numaraonay.com", label: "Niş SMS Onay Rakibi", estMonthlyTraffic: 9200, organicKeywords: 190, source: "AUTO_DISCOVERED", lastScannedAt: new Date().toISOString() },
  { domain: "sanalnumara.tr", label: "Sanal Hat Rakibi", estMonthlyTraffic: 5400, organicKeywords: 140, source: "AUTO_DISCOVERED", lastScannedAt: new Date().toISOString() },
];

export async function getTrackedCompetitors(): Promise<TrackedCompetitor[]> {
  try {
    const row = await prisma.siteSetting.findUnique({ where: { key: "seo.competitors" } });
    if (Array.isArray(row?.valueJson) && row.valueJson.length > 0) {
      return (row.valueJson as unknown as TrackedCompetitor[]).sort(
        (a, b) => (b.estMonthlyTraffic || 0) - (a.estMonthlyTraffic || 0)
      );
    }
  } catch {
    // ignore
  }
  return DEFAULT_TRACKED_COMPETITORS;
}

export async function saveTrackedCompetitors(list: TrackedCompetitor[]): Promise<void> {
  const sorted = [...list].sort((a, b) => (b.estMonthlyTraffic || 0) - (a.estMonthlyTraffic || 0));
  await prisma.siteSetting.upsert({
    where: { key: "seo.competitors" },
    create: { key: "seo.competitors", group: "SEO", valueJson: sorted as unknown as object },
    update: { valueJson: sorted as unknown as object },
  });
}

export async function getSeoAutopilotConfig(): Promise<SeoProviderRuntimeConfig> {
  try {
    const row = await prisma.siteSetting.findUnique({ where: { key: "seo.autopilot" } });
    if (row?.valueJson && typeof row.valueJson === "object") {
      return {
        ...DEFAULT_SEO_AUTOPILOT_CONFIG,
        ...(row.valueJson as Partial<SeoProviderRuntimeConfig>),
      };
    }
  } catch {
    // ignore
  }
  return DEFAULT_SEO_AUTOPILOT_CONFIG;
}

const IRRELEVANT_NON_COMMERCIAL_RE =
  /\b(porno|izle|bahis|kumar|casino|1xbet|1win|bet365|açık\s+hat|patlak\s+hat|e-?devlet|banka\s+şifresi|hesap\s+çalma|hack|proxy\s+satın\s+al|proxy\s+fiyat|ekşi\s+sözlük|vikipedi|wikipedia|sikayetvar|şikayetvar)\b/i;

const BRAND_NAV_RE = /^(onaytr|smsal)(\.com(\.tr)?)?$/i;

export const ONAYTR_NICHE_RELEVANCE_RE =
  /(sms\s*onay|mobil\s*onay|numara\s*onay|sanal\s*numara|fake\s*numara|ge[çc]ici\s*numara|numara\s*alma|numara\s*kirala|kiral[ıi]k\s*numara|do[ğg]rulama\s*kodu|onay\s*kodu|ikinci\s*hesap|numaras[ıi]z|whatsapp|telegram|instagram|tiktok|discord|openai|chatgpt|claude|google|gmail|tinder|twitter|facebook|netflix|papara|trendyol|sahibinden|yabanc[ıi]\s*numara|ingiltere\s*numara|abd\s*numara)/i;

export function isCommerciallyRelevantKeyword(keyword: string): boolean {
  const k = keyword.trim().toLocaleLowerCase("tr-TR");
  if (k.length < 4 || k.length > 110) return false;
  if (IRRELEVANT_NON_COMMERCIAL_RE.test(k)) return false;
  if (BRAND_NAV_RE.test(k)) return false;
  return true;
}

export function inferPreferredSerpType(keyword: string): "SERVICE" | "COLLECTION" | "COUNTRY" | "BLOG" {
  const k = keyword.toLocaleLowerCase("tr-TR");
  if (
    /\b(nedir|nasıl|mı\s|mi\s|mu\s|mü\s|farkı|gelmiyor|çözümü|sorunu|açma|gizleme|ikinci\s+hesap|rehber|karşılaştırma|vs)\b/.test(
      k
    )
  ) {
    return "BLOG";
  }
  if (/\b(kiralama|kiralık|haftalık|aylık|uzun\s+süreli)\b/.test(k)) {
    return "COLLECTION";
  }
  if (/\b(ingiltere|abd|amerika|almanya|hollanda|rusya|fransa|\+44|\+1|\+49)\b/.test(k) && !/\b(whatsapp|telegram|instagram|google|tiktok)\b/.test(k)) {
    return "COUNTRY";
  }
  return "SERVICE";
}

function base64UrlEncode(input: Buffer | string): string {
  return Buffer.from(input)
    .toString("base64")
    .replace(/=/g, "")
    .replace(/\+/g, "-")
    .replace(/\//g, "_");
}

export async function getGoogleAccessToken(serviceAccountJsonStr: string): Promise<string | null> {
  if (!serviceAccountJsonStr || serviceAccountJsonStr.trim().length < 30) return null;
  try {
    const sa = JSON.parse(serviceAccountJsonStr) as {
      client_email?: string;
      private_key?: string;
      token_uri?: string;
    };
    if (!sa.client_email || !sa.private_key) return null;
    const now = Math.floor(Date.now() / 1000);
    const header = base64UrlEncode(JSON.stringify({ alg: "RS256", typ: "JWT" }));
    const claim = base64UrlEncode(
      JSON.stringify({
        iss: sa.client_email,
        scope: "https://www.googleapis.com/auth/webmasters",
        aud: sa.token_uri || "https://oauth2.googleapis.com/token",
        iat: now,
        exp: now + 3500,
      })
    );
    const signer = crypto.createSign("RSA-SHA256");
    signer.update(`${header}.${claim}`);
    const signature = base64UrlEncode(signer.sign(sa.private_key));
    const jwt = `${header}.${claim}.${signature}`;

    const res = await fetch(sa.token_uri || "https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
        assertion: jwt,
      }),
    });
    if (!res.ok) return null;
    const data = (await res.json()) as { access_token?: string };
    return data.access_token || null;
  } catch {
    return null;
  }
}

export async function fetchGscPageDaily(days = 75): Promise<
  | { ok: true; rows: Array<{ page: string; date: string; clicks: number; impressions: number; position: number }> }
  | { ok: false; error: string }
> {
  const cfg = await getSeoAutopilotConfig();
  const token = await getGoogleAccessToken(cfg.gscServiceAccountJson);
  if (!token) return { ok: false, error: "GSC erişim belirteci alınamadı (servis hesabı tanımlı değil/geçersiz)." };
  try {
    const res = await fetch(
      `https://www.googleapis.com/webmasters/v3/sites/${encodeURIComponent(cfg.gscSiteUrl)}/searchAnalytics/query`,
      {
        method: "POST",
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
        body: JSON.stringify({
          startDate: new Date(Date.now() - days * 86400000).toISOString().slice(0, 10),
          endDate: new Date().toISOString().slice(0, 10),
          dimensions: ["page", "date"],
          rowLimit: 25000,
        }),
      }
    );
    if (!res.ok) return { ok: false, error: `GSC API HTTP ${res.status}` };
    const json = (await res.json()) as {
      rows?: Array<{ keys: [string, string]; clicks: number; impressions: number; position: number }>;
    };
    return {
      ok: true,
      rows: (json.rows || []).map((r) => ({
        page: r.keys[0],
        date: r.keys[1],
        clicks: r.clicks || 0,
        impressions: r.impressions || 0,
        position: r.position || 0,
      })),
    };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : String(err) };
  }
}

export async function fetchGscLiveQueryPages(days = 90): Promise<
  | {
      ok: true;
      days: number;
      rows: Array<{ query: string; pageUrl: string; clicks: number; impressions: number; position: number | null }>;
    }
  | { ok: false; error: string }
> {
  const safeDays = Math.min(180, Math.max(7, Math.round(days)));
  const cfg = await getSeoAutopilotConfig();
  const token = await getGoogleAccessToken(cfg.gscServiceAccountJson);
  if (!token) return { ok: false, error: "GSC erişim belirteci alınamadı (servis hesabı tanımlı değil/geçersiz)." };
  try {
    const startDate = new Date(Date.now() - safeDays * 86400000).toISOString().slice(0, 10);
    const endDate = new Date().toISOString().slice(0, 10);
    const res = await fetch(
      `https://www.googleapis.com/webmasters/v3/sites/${encodeURIComponent(cfg.gscSiteUrl)}/searchAnalytics/query`,
      {
        method: "POST",
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
        body: JSON.stringify({
          startDate,
          endDate,
          dimensions: ["query", "page"],
          rowLimit: 300,
        }),
      }
    );
    if (!res.ok) return { ok: false, error: `GSC API HTTP ${res.status}` };
    const json = (await res.json()) as {
      rows?: Array<{ keys: [string, string]; clicks: number; impressions: number; position: number }>;
    };
    const rows = (json.rows || [])
      .map((r) => ({
        query: (r.keys?.[0] || "").trim(),
        pageUrl: (r.keys?.[1] || "").trim(),
        clicks: Math.round(r.clicks || 0),
        impressions: Math.round(r.impressions || 0),
        position: r.position != null ? Number(Number(r.position).toFixed(1)) : null,
      }))
      .filter((r) => r.query && r.pageUrl)
      .sort((a, b) => b.impressions - a.impressions || b.clicks - a.clicks);
    return { ok: true, days: safeDays, rows };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : String(err) };
  }
}

export async function syncGscSearchAnalytics(days = 28): Promise<{
  connected: boolean;
  rowsSaved: number;
  discoveredKeywords: number;
  sitemapSubmitted: boolean;
  error?: string;
}> {
  const cfg = await getSeoAutopilotConfig();
  const token = await getGoogleAccessToken(cfg.gscServiceAccountJson);
  if (!token) {
    return {
      connected: false,
      rowsSaved: 0,
      discoveredKeywords: 0,
      sitemapSubmitted: false,
      error: "GSC Service Account JSON tanımlı değil.",
    };
  }

  const end = new Date();
  const start = new Date(Date.now() - days * 86400000);
  const startDate = start.toISOString().slice(0, 10);
  const endDate = end.toISOString().slice(0, 10);
  const siteEncoded = encodeURIComponent(cfg.gscSiteUrl);

  let sitemapSubmitted = false;
  try {
    const baseUrl = (await getSiteBaseUrl().catch(() => getEnvSiteUrl())).replace(/\/$/, "");
    const smRes = await fetch(
      `https://www.googleapis.com/webmasters/v3/sites/${siteEncoded}/sitemaps/${encodeURIComponent(`${baseUrl}/sitemap.xml`)}`,
      {
        method: "PUT",
        headers: { Authorization: `Bearer ${token}` },
      }
    );
    sitemapSubmitted = smRes.ok;
  } catch {
    // ignore
  }

  try {
    const res = await fetch(
      `https://www.googleapis.com/webmasters/v3/sites/${siteEncoded}/searchAnalytics/query`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          startDate,
          endDate,
          dimensions: ["query", "page"],
          rowLimit: 500,
        }),
      }
    );
    if (!res.ok) {
      return {
        connected: false,
        rowsSaved: 0,
        discoveredKeywords: 0,
        sitemapSubmitted,
        error: `GSC API HTTP ${res.status}`,
      };
    }

    const json = (await res.json()) as {
      rows?: Array<{
        keys: [string, string];
        clicks: number;
        impressions: number;
        ctr: number;
        position: number;
      }>;
    };

    const today = new Date();
    today.setUTCHours(0, 0, 0, 0);
    let rowsSaved = 0;
    let discoveredKeywords = 0;

    for (const row of json.rows || []) {
      const query = (row.keys?.[0] || "").trim().slice(0, 190);
      const pageUrl = (row.keys?.[1] || "").trim().slice(0, 190);
      if (!query || !pageUrl) continue;

      await prisma.seoGscMetric
        .upsert({
          where: { date_pageUrl_query: { date: today, pageUrl, query } },
          create: {
            date: today,
            pageUrl,
            query,
            clicks: Math.round(row.clicks || 0),
            impressions: Math.round(row.impressions || 0),
            ctr: Number((row.ctr || 0).toFixed(4)),
            position: Number((row.position || 0).toFixed(2)),
          },
          update: {
            clicks: Math.round(row.clicks || 0),
            impressions: Math.round(row.impressions || 0),
            ctr: Number((row.ctr || 0).toFixed(4)),
            position: Number((row.position || 0).toFixed(2)),
          },
        })
        .catch(() => {});
      rowsSaved++;

      if (isCommerciallyRelevantKeyword(query) && row.impressions >= 1) {
        const relPath = pageUrl.replace(/^https?:\/\/[^/]+/i, "") || "/";
        const existing = await prisma.seoKeywordTarget.findUnique({ where: { keyword: query } });
        const pos = Number((row.position || 50).toFixed(2));
        const strikingBonus = pos >= 8 && pos <= 50 ? 30 : pos < 8 ? 15 : 5;
        const oppScore = Math.min(100, strikingBonus + Math.log10(row.impressions + 1) * 18);

        if (!existing) {
          await prisma.seoKeywordTarget
            .create({
              data: {
                keyword: query,
                normalizedKeyword: query.toLocaleLowerCase("tr-TR"),
                clusterName: inferClusterFromPath(relPath),
                tier: pos <= 25 ? 1 : 2,
                sourceTrack: "GSC_DISCOVERY",
                intentType: "COMMERCIAL",
                serpPreferredType: inferPreferredSerpType(query),
                status: "ACTIVE",
                monthlySearchVolume: Math.max(10, Math.round(row.impressions * 1.5)),
                opportunityScore: Number(oppScore.toFixed(2)),
                targetUrl: relPath,
                currentPosition: pos,
                bestPosition: pos,
                clicks28d: Math.round(row.clicks || 0),
                impressions28d: Math.round(row.impressions || 0),
                ctr28d: Number((row.ctr || 0).toFixed(4)),
                lastCheckedAt: new Date(),
              },
            })
            .catch(() => {});
          discoveredKeywords++;
        } else {
          await prisma.seoKeywordTarget
            .update({
              where: { id: existing.id },
              data: {
                previousPosition: existing.currentPosition,
                currentPosition: pos,
                bestPosition:
                  existing.bestPosition && Number(existing.bestPosition) < pos
                    ? existing.bestPosition
                    : pos,
                clicks28d: Math.round(row.clicks || 0),
                impressions28d: Math.round(row.impressions || 0),
                ctr28d: Number((row.ctr || 0).toFixed(4)),
                targetUrl: existing.targetUrl || relPath,
                lastCheckedAt: new Date(),
              },
            })
            .catch(() => {});
        }
      }
    }

    return { connected: true, rowsSaved, discoveredKeywords, sitemapSubmitted };
  } catch (err) {
    return {
      connected: false,
      rowsSaved: 0,
      discoveredKeywords: 0,
      sitemapSubmitted,
      error: err instanceof Error ? err.message : String(err),
    };
  }
}

export async function syncSerpBearRankings(): Promise<{
  connected: boolean;
  updatedCount: number;
  error?: string;
}> {
  const cfg = await getSeoAutopilotConfig();
  if (!cfg.serpbearUrl || !cfg.serpbearApiKey) {
    return { connected: false, updatedCount: 0, error: "SerpBear URL/Key tanımlı değil." };
  }
  try {
    const base = cfg.serpbearUrl.replace(/\/$/, "");
    const siteUrl = await getSiteBaseUrl().catch(() => getEnvSiteUrl());
    const domain = new URL(siteUrl).hostname.replace(/^www\./, "");
    const res = await fetch(`${base}/api/keywords?domain=${encodeURIComponent(domain)}`, {
      headers: { Authorization: `Bearer ${cfg.serpbearApiKey}` },
    });
    if (!res.ok) {
      return { connected: false, updatedCount: 0, error: `SerpBear HTTP ${res.status}` };
    }
    const json = (await res.json()) as {
      keywords?: Array<{ keyword: string; position: number; url?: string; volume?: number }>;
    };
    const today = new Date();
    today.setUTCHours(0, 0, 0, 0);
    let updatedCount = 0;

    for (const item of json.keywords || []) {
      const kw = (item.keyword || "").trim().slice(0, 190);
      if (!kw) continue;
      const pos = item.position > 0 ? item.position : null;
      const existing = await prisma.seoKeywordTarget.findUnique({ where: { keyword: kw } });
      const prevPos = existing?.currentPosition ?? null;
      const nextBest =
        pos != null && (!existing?.bestPosition || pos < Number(existing.bestPosition))
          ? pos
          : existing?.bestPosition ?? pos;

      const target = await prisma.seoKeywordTarget.upsert({
        where: { keyword: kw },
        create: {
          keyword: kw,
          normalizedKeyword: kw.toLocaleLowerCase("tr-TR"),
          clusterName: "serpbear",
          tier: 1,
          sourceTrack: "CATALOG_DRIVEN",
          serpPreferredType: inferPreferredSerpType(kw),
          monthlySearchVolume: item.volume || 0,
          currentPosition: pos,
          bestPosition: pos,
          targetUrl: item.url || null,
          lastCheckedAt: new Date(),
        },
        update: {
          previousPosition: prevPos,
          currentPosition: pos,
          bestPosition: nextBest,
          ...(item.volume ? { monthlySearchVolume: item.volume } : {}),
          lastCheckedAt: new Date(),
        },
      });
      await prisma.seoRankSnapshot
        .upsert({
          where: {
            keywordTargetId_date_source: {
              keywordTargetId: target.id,
              date: today,
              source: "SERPBEAR",
            },
          },
          create: {
            keywordTargetId: target.id,
            date: today,
            position: pos,
            url: item.url?.slice(0, 250) || null,
            source: "SERPBEAR",
          },
          update: {
            position: pos,
            url: item.url?.slice(0, 250) || null,
          },
        })
        .catch(() => {});
      updatedCount++;
    }

    return { connected: true, updatedCount };
  } catch (err) {
    return {
      connected: false,
      updatedCount: 0,
      error: err instanceof Error ? err.message : String(err),
    };
  }
}

export async function enrichKeywordVolumesWithDataForSeo(keywords: string[]): Promise<{
  connected: boolean;
  enrichedCount: number;
  error?: string;
}> {
  const cfg = await getSeoAutopilotConfig();
  if (!cfg.dataForSeoLogin || !cfg.dataForSeoPassword) {
    return { connected: false, enrichedCount: 0, error: "DataForSEO bilgileri tanımlı değil." };
  }
  const batch = keywords.map((k) => k.trim()).filter(Boolean).slice(0, 60);
  if (batch.length === 0) return { connected: true, enrichedCount: 0 };

  try {
    const auth = Buffer.from(`${cfg.dataForSeoLogin}:${cfg.dataForSeoPassword}`).toString("base64");
    const res = await fetch(
      "https://api.dataforseo.com/v3/keywords_data/google_ads/search_volume/live",
      {
        method: "POST",
        headers: {
          Authorization: `Basic ${auth}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify([
          {
            keywords: batch,
            location_code: 2792,
            language_code: "tr",
          },
        ]),
      }
    );
    if (!res.ok) {
      return { connected: false, enrichedCount: 0, error: `DataForSEO HTTP ${res.status}` };
    }
    const json = (await res.json()) as {
      tasks?: Array<{
        result?: Array<{
          keyword: string;
          search_volume?: number;
          cpc?: number;
          competition_index?: number;
        }>;
      }>;
    };

    let enrichedCount = 0;
    for (const item of json.tasks?.[0]?.result || []) {
      const vol = Number(item.search_volume || 0);
      const kd = Number(item.competition_index ?? 30);
      await prisma.seoKeywordTarget
        .updateMany({
          where: { keyword: item.keyword },
          data: {
            monthlySearchVolume: vol,
            cpcTry: item.cpc ? Number((item.cpc * 36).toFixed(2)) : undefined,
            keywordDifficulty: kd,
            status: vol === 0 ? "PAUSED" : "ACTIVE",
          },
        })
        .catch(() => {});
      enrichedCount++;
    }
    return { connected: true, enrichedCount };
  } catch (err) {
    return {
      connected: false,
      enrichedCount: 0,
      error: err instanceof Error ? err.message : String(err),
    };
  }
}

export async function syncDataForSeoLiveRankings(limit = 8): Promise<{
  connected: boolean;
  checkedCount: number;
  rankedCount: number;
  paaDiscovered: number;
  aiOverviewSeen?: number;
  aiOverviewMentioned?: number;
  topFindings: Array<{ keyword: string; position: number | null; url?: string; topCompetitors: string[] }>;
  error?: string;
}> {
  const cfg = await getSeoAutopilotConfig();
  if (!cfg.dataForSeoLogin || !cfg.dataForSeoPassword) {
    return {
      connected: false,
      checkedCount: 0,
      rankedCount: 0,
      paaDiscovered: 0,
      topFindings: [],
      error: "DataForSEO bilgileri tanımlı değil.",
    };
  }

  const targets = await prisma.seoKeywordTarget.findMany({
    where: { status: "ACTIVE" },
    orderBy: [{ lastCheckedAt: "asc" }, { opportunityScore: "desc" }],
    take: Math.min(20, Math.max(1, limit)),
  });

  if (targets.length === 0) {
    return { connected: true, checkedCount: 0, rankedCount: 0, paaDiscovered: 0, topFindings: [] };
  }

  const siteUrl = await getSiteBaseUrl().catch(() => getEnvSiteUrl());
  const ownHost = new URL(siteUrl).hostname.replace(/^www\./, "").toLowerCase();
  const auth = Buffer.from(`${cfg.dataForSeoLogin}:${cfg.dataForSeoPassword}`).toString("base64");
  const today = new Date();
  today.setUTCHours(0, 0, 0, 0);

  let checkedCount = 0;
  let rankedCount = 0;
  let paaDiscovered = 0;
  let aiOverviewSeen = 0;
  let aiOverviewMentioned = 0;
  let lastError = "";
  const topFindings: Array<{ keyword: string; position: number | null; url?: string; topCompetitors: string[] }> = [];

  const checkSingleTarget = async (target: (typeof targets)[number]) => {
    try {
      const res = await fetch(
        "https://api.dataforseo.com/v3/serp/google/organic/live/advanced",
        {
          method: "POST",
          headers: {
            Authorization: `Basic ${auth}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify([
            {
              keyword: target.keyword,
              location_code: 2792,
              language_code: "tr",
              device: "mobile",
              os: "android",
              depth: 50,
            },
          ]),
        }
      );
      if (!res.ok) {
        lastError = `DataForSEO HTTP ${res.status}`;
        return;
      }

      const json = (await res.json()) as {
        status_code?: number;
        status_message?: string;
        tasks?: Array<{
          status_code?: number;
          status_message?: string;
          result?: Array<{
            items?: Array<{
              type?: string;
              rank_group?: number;
              rank_absolute?: number;
              domain?: string;
              url?: string;
              items?: Array<{ title?: string }>;
            }>;
          }>;
        }>;
      };

      const taskCode = json.tasks?.[0]?.status_code;
      if (taskCode && taskCode !== 20000) {
        lastError = `DataForSEO ${taskCode}: ${json.tasks?.[0]?.status_message || json.status_message || "bilinmeyen hata"}`;
        return;
      }
      const items = json.tasks?.[0]?.result?.[0]?.items || [];

      const aiOverview = items.find((it) => it.type === "ai_overview");
      if (aiOverview) {
        const blob = JSON.stringify(aiOverview).toLocaleLowerCase("tr-TR");
        const mentioned = blob.includes(ownHost) || blob.includes("onaytr");
        aiOverviewSeen++;
        if (mentioned) aiOverviewMentioned++;
        await prisma.geoVisibilityProbe
          .create({
            data: {
              promptText: target.keyword.slice(0, 250),
              category: target.clusterName || "genel",
              providerModel: "google-ai-overview",
              amuraMentioned: mentioned,
              amuraRank: null,
              responseSnippet: blob.slice(0, 600),
              gapActionNeeded: mentioned
                ? null
                : `"${target.keyword}" için Google AI Overview'da OnayTR kaynak gösterilmiyor: kısa doğrudan yanıt kutusu, ülke/fiyat tablosu ve SSS şeması güçlendirilmeli.`,
            },
          })
          .catch(() => {});
      }

      const organicItems = items.filter((it) => it.type === "organic" && it.domain);
      const ownHit = organicItems.find((it) => (it.domain || "").toLowerCase().includes(ownHost));
      const topCompetitors = organicItems
        .filter((it) => !(it.domain || "").toLowerCase().includes(ownHost))
        .slice(0, 3)
        .map((it) => it.domain || "");

      const pos = ownHit ? Number(ownHit.rank_group || ownHit.rank_absolute || 0) : null;
      const validPos = pos && pos > 0 ? pos : null;
      const prevPos = target.currentPosition ?? null;
      const nextBest =
        validPos != null && (!target.bestPosition || validPos < Number(target.bestPosition))
          ? validPos
          : target.bestPosition ?? validPos;

      await prisma.seoKeywordTarget
        .update({
          where: { id: target.id },
          data: {
            previousPosition: prevPos,
            ...(validPos != null ? { currentPosition: validPos, bestPosition: nextBest } : {}),
            ...(ownHit?.url && !target.targetUrl
              ? { targetUrl: ownHit.url.replace(/^https?:\/\/[^/]+/i, "").slice(0, 250) }
              : {}),
            lastCheckedAt: new Date(),
          },
        })
        .catch(() => {});

      await prisma.seoRankSnapshot
        .upsert({
          where: {
            keywordTargetId_date_source: {
              keywordTargetId: target.id,
              date: today,
              source: "DATAFORSEO",
            },
          },
          create: {
            keywordTargetId: target.id,
            date: today,
            position: validPos,
            url: ownHit?.url?.slice(0, 250) || null,
            source: "DATAFORSEO",
          },
          update: {
            position: validPos,
            url: ownHit?.url?.slice(0, 250) || null,
          },
        })
        .catch(() => {});

      checkedCount++;
      if (validPos != null) rankedCount++;
      topFindings.push({
        keyword: target.keyword,
        position: validPos,
        url: ownHit?.url,
        topCompetitors,
      });

      const paaBlocks = items.filter((it) => it.type === "people_also_ask" && Array.isArray(it.items));
      for (const block of paaBlocks) {
        for (const qItem of (block.items || []).slice(0, 3)) {
          const q = (qItem.title || "").trim().replace(/\?+$/, "").slice(0, 140);
          const normQ = q.toLocaleLowerCase("tr-TR");
          if (!isCommerciallyRelevantKeyword(normQ) || !ONAYTR_NICHE_RELEVANCE_RE.test(normQ)) continue;
          const exists = await prisma.seoKeywordTarget.findUnique({ where: { keyword: normQ } });
          if (!exists) {
            await prisma.seoKeywordTarget
              .create({
                data: {
                  keyword: normQ,
                  normalizedKeyword: normQ,
                  clusterName: target.clusterName || "paa",
                  tier: 2,
                  sourceTrack: "GSC_DISCOVERY",
                  intentType: "INFORMATIONAL",
                  serpPreferredType: "BLOG",
                  status: "ACTIVE",
                  monthlySearchVolume: 110,
                  keywordDifficulty: 16,
                  opportunityScore: 77,
                  catalogMatchScore: 0.82,
                },
              })
              .catch(() => {});
            paaDiscovered++;
          }
        }
      }
    } catch {
      // ignore single error
    }
  };

  for (let i = 0; i < targets.length; i += 4) {
    await Promise.all(targets.slice(i, i + 4).map(checkSingleTarget));
  }

  return {
    connected: true,
    checkedCount,
    rankedCount,
    paaDiscovered,
    topFindings,
    ...(aiOverviewSeen > 0 ? { aiOverviewSeen, aiOverviewMentioned } : {}),
    ...(checkedCount === 0 && lastError ? { error: lastError } : {}),
  };
}

export async function probeChatGptWithWebSearch(prompt: string): Promise<{
  ok: boolean;
  mentioned: boolean;
  snippet: string;
  citedDomains: string[];
  error?: string;
}> {
  const cfg = await getSeoAutopilotConfig();
  if (!cfg.dataForSeoLogin || !cfg.dataForSeoPassword) {
    return { ok: false, mentioned: false, snippet: "", citedDomains: [], error: "DataForSEO bilgileri tanımlı değil." };
  }
  try {
    const auth = Buffer.from(`${cfg.dataForSeoLogin}:${cfg.dataForSeoPassword}`).toString("base64");
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 90_000);
    const res = await fetch("https://api.dataforseo.com/v3/ai_optimization/chat_gpt/llm_responses/live", {
      method: "POST",
      headers: { Authorization: `Basic ${auth}`, "Content-Type": "application/json" },
      body: JSON.stringify([
        { user_prompt: prompt, model_name: "gpt-4.1-mini", web_search: true, max_output_tokens: 700 },
      ]),
      signal: ctrl.signal,
    });
    clearTimeout(timer);
    if (!res.ok) return { ok: false, mentioned: false, snippet: "", citedDomains: [], error: `HTTP ${res.status}` };
    const json = (await res.json()) as {
      tasks?: Array<{ status_code?: number; status_message?: string; result?: unknown }>;
    };
    const task = json.tasks?.[0];
    if (!task || (task.status_code && task.status_code !== 20000)) {
      return {
        ok: false,
        mentioned: false,
        snippet: "",
        citedDomains: [],
        error: `DataForSEO ${task?.status_code ?? "?"}: ${task?.status_message || "yanıt yok"}`,
      };
    }
    const blob = JSON.stringify(task.result ?? "");
    const domains = [...new Set((blob.match(/https?:\/\/([a-z0-9.-]+\.[a-z]{2,})/gi) || []).map((u) => u.replace(/^https?:\/\//i, "").toLowerCase()))].slice(0, 12);
    const lower = blob.toLocaleLowerCase("tr-TR");
    return {
      ok: true,
      mentioned: lower.includes("onaytr") || lower.includes("smsal"),
      snippet: blob.slice(0, 600),
      citedDomains: domains,
    };
  } catch (err) {
    return { ok: false, mentioned: false, snippet: "", citedDomains: [], error: err instanceof Error ? err.message : String(err) };
  }
}

const NON_NICHE_DOMAINS = [
  "onaytr.com",
  "google.com",
  "google.com.tr",
  "youtube.com",
  "instagram.com",
  "facebook.com",
  "tiktok.com",
  "twitter.com",
  "x.com",
  "reddit.com",
  "quora.com",
  "wikipedia.org",
  "eksisozluk.com",
  "sikayetvar.com",
  "donanimhaber.com",
  "technopat.net",
  "r10.net",
  "shiftdelete.net",
  "webtekno.com",
];

export async function discoverCompetitorKeywordsWithDataForSeo(options?: {
  seedQueries?: string[];
  maxCompetitors?: number;
  maxKeywordsPerCompetitor?: number;
  minVolume?: number;
}): Promise<{
  connected: boolean;
  competitorsFound: string[];
  keywordsImported: number;
  keywordsUpdated: number;
  error?: string;
}> {
  const cfg = await getSeoAutopilotConfig();
  if (!cfg.dataForSeoLogin || !cfg.dataForSeoPassword) {
    return {
      connected: false,
      competitorsFound: [],
      keywordsImported: 0,
      keywordsUpdated: 0,
      error: "DataForSEO bilgileri tanımlı değil.",
    };
  }

  const auth = Buffer.from(`${cfg.dataForSeoLogin}:${cfg.dataForSeoPassword}`).toString("base64");
  const seeds = options?.seedQueries || ["sms onay", "sanal numara alma", "whatsapp sanal numara"];
  const maxCompetitors = Math.min(5, Math.max(1, options?.maxCompetitors ?? 3));
  const maxKwPerComp = Math.min(100, Math.max(20, options?.maxKeywordsPerCompetitor ?? 60));
  const minVolume = options?.minVolume ?? 40;

  const domainHits = new Map<string, number>();
  for (const seed of seeds) {
    try {
      const res = await fetch("https://api.dataforseo.com/v3/serp/google/organic/live/regular", {
        method: "POST",
        headers: { Authorization: `Basic ${auth}`, "Content-Type": "application/json" },
        body: JSON.stringify([
          {
            keyword: seed,
            location_code: 2792,
            language_code: "tr",
            device: "mobile",
            os: "android",
            depth: 20,
          },
        ]),
      });
      if (!res.ok) continue;
      const json = (await res.json()) as {
        tasks?: Array<{ result?: Array<{ items?: Array<{ type?: string; domain?: string }> }> }>;
      };
      for (const it of json.tasks?.[0]?.result?.[0]?.items || []) {
        if (it.type !== "organic" || !it.domain) continue;
        const dom = it.domain.toLowerCase().replace(/^www\./, "");
        if (NON_NICHE_DOMAINS.some((ex) => dom === ex || dom.endsWith(`.${ex}`))) continue;
        domainHits.set(dom, (domainHits.get(dom) || 0) + 1);
      }
    } catch {
      // continue
    }
  }

  const discovered = [...domainHits.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, maxCompetitors)
    .map(([d]) => d);

  const savedComps = await getTrackedCompetitors();
  const competitorsFound =
    discovered.length > 0 ? discovered : savedComps.slice(0, maxCompetitors).map((c) => c.domain);

  const competitorBrandRoots = competitorsFound
    .map((d) => d.split(".")[0] || "")
    .filter((root) => root.length >= 5 && !["smsonay", "mobilonay", "numaraonay", "sanalnumara"].includes(root));

  const services = await prisma.service.findMany({
    where: { isActive: true },
    orderBy: { sortOrder: "asc" },
    take: 80,
    select: { id: true, providerCode: true, name: true, slug: true },
  });

  let keywordsImported = 0;
  let keywordsUpdated = 0;

  for (const domain of competitorsFound) {
    try {
      const res = await fetch(
        "https://api.dataforseo.com/v3/dataforseo_labs/google/ranked_keywords/live",
        {
          method: "POST",
          headers: { Authorization: `Basic ${auth}`, "Content-Type": "application/json" },
          body: JSON.stringify([
            {
              target: domain,
              location_code: 2792,
              language_code: "tr",
              limit: maxKwPerComp,
              order_by: ["keyword_data.keyword_info.search_volume,desc"],
              filters: [
                ["ranked_serp_element.serp_item.rank_group", "<=", 20],
                "and",
                ["keyword_data.keyword_info.search_volume", ">=", minVolume],
              ],
            },
          ]),
        }
      );
      if (!res.ok) continue;
      const json = (await res.json()) as {
        tasks?: Array<{
          result?: Array<{
            items?: Array<{
              keyword_data?: {
                keyword?: string;
                keyword_info?: { search_volume?: number; cpc?: number };
                keyword_properties?: { keyword_difficulty?: number };
              };
            }>;
          }>;
        }>;
      };

      for (const item of json.tasks?.[0]?.result?.[0]?.items || []) {
        const rawKw = (item.keyword_data?.keyword || "").trim();
        const kw = rawKw.toLocaleLowerCase("tr-TR").slice(0, 185);
        if (!kw || !isCommerciallyRelevantKeyword(kw)) continue;
        if (!ONAYTR_NICHE_RELEVANCE_RE.test(kw)) continue;
        if (competitorBrandRoots.some((root) => kw.includes(root))) continue;

        const vol = Number(item.keyword_data?.keyword_info?.search_volume || 0);
        if (vol < minVolume) continue;
        const kd = Number(item.keyword_data?.keyword_properties?.keyword_difficulty ?? 28);
        const cpcUsd = Number(item.keyword_data?.keyword_info?.cpc || 0);
        const cpcTry = cpcUsd > 0 ? Number((cpcUsd * 36).toFixed(2)) : undefined;

        const matchedSvc = services.find(
          (s) =>
            kw.includes(s.providerCode.toLowerCase()) ||
            kw.includes(s.name.toLocaleLowerCase("tr-TR"))
        );

        const serpType = inferPreferredSerpType(kw);
        const oppScore = Number(
          Math.min(99, Math.log10(vol + 10) * 24 + Math.max(0, 35 - kd * 0.4) + (matchedSvc ? 12 : 0)).toFixed(2)
        );
        const svcUrl = matchedSvc ? `/${buildServiceSeoSlug(matchedSvc.providerCode, matchedSvc.slug)}` : null;

        const existing = await prisma.seoKeywordTarget.findUnique({ where: { keyword: kw } });
        if (!existing) {
          await prisma.seoKeywordTarget
            .create({
              data: {
                keyword: kw,
                normalizedKeyword: kw,
                clusterName: matchedSvc?.providerCode || "genel",
                tier: vol >= 1000 ? 1 : vol >= 250 ? 2 : 3,
                sourceTrack: "COMPETITOR_GAP",
                intentType: serpType === "BLOG" ? "INFORMATIONAL" : "TRANSACTIONAL",
                serpPreferredType: serpType,
                status: "ACTIVE",
                monthlySearchVolume: vol,
                cpcTry,
                keywordDifficulty: kd,
                opportunityScore: oppScore,
                catalogMatchScore: matchedSvc ? 0.95 : 0.75,
                targetUrl: serpType === "SERVICE" ? svcUrl : null,
                targetEntityType: matchedSvc && serpType === "SERVICE" ? "SERVICE" : null,
                targetEntityId: matchedSvc && serpType === "SERVICE" ? matchedSvc.id : null,
                notes: `Rakip kaynak: ${domain}`,
              },
            })
            .catch(() => {});
          keywordsImported++;
        } else {
          await prisma.seoKeywordTarget
            .update({
              where: { id: existing.id },
              data: {
                monthlySearchVolume: vol,
                ...(cpcTry != null ? { cpcTry } : {}),
                keywordDifficulty: kd,
                opportunityScore: oppScore,
                status: "ACTIVE",
              },
            })
            .catch(() => {});
          keywordsUpdated++;
        }
      }
    } catch {
      // continue
    }
  }

  return { connected: true, competitorsFound, keywordsImported, keywordsUpdated };
}

export async function fetchGoogleTrAutocomplete(seed: string): Promise<string[]> {
  try {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 4500);
    const url = `https://suggestqueries.google.com/complete/search?client=firefox&hl=tr&gl=tr&q=${encodeURIComponent(seed)}`;
    const res = await fetch(url, {
      signal: ctrl.signal,
      headers: { "User-Agent": "Mozilla/5.0 (compatible; OnayTR-SEO/1.0)" },
    });
    clearTimeout(timer);
    if (!res.ok) return [];
    const json = (await res.json()) as [string, string[]];
    return Array.isArray(json?.[1]) ? json[1].filter(isCommerciallyRelevantKeyword) : [];
  } catch {
    return [];
  }
}

export async function runDualTrackKeywordMining(): Promise<{
  catalogKeywordsAdded: number;
  autocompleteKeywordsAdded: number;
  marketMagnetAdded: number;
}> {
  const topServices = await prisma.service.findMany({
    where: { isActive: true },
    orderBy: { sortOrder: "asc" },
    take: 30,
    select: { id: true, providerCode: true, name: true, slug: true },
  });

  let catalogKeywordsAdded = 0;
  let autocompleteKeywordsAdded = 0;
  let marketMagnetAdded = 0;

  const coreCatalogSeeds = [
    { code: "whatsapp", name: "whatsapp", vol: 4400 },
    { code: "telegram", name: "telegram", vol: 3600 },
    { code: "instagram", name: "instagram", vol: 2400 },
    { code: "google", name: "gmail", vol: 1900 },
    { code: "openai", name: "chatgpt", vol: 1600 },
    { code: "tiktok", name: "tiktok", vol: 1400 },
    { code: "discord", name: "discord", vol: 1200 },
    { code: "twitter", name: "twitter", vol: 1100 },
    { code: "tinder", name: "tinder", vol: 950 },
    { code: "claudeai", name: "claude", vol: 650 },
  ];

  for (const seed of coreCatalogSeeds) {
    const svc = topServices.find((s) => s.providerCode.toLowerCase() === seed.code);
    const slug = buildServiceSeoSlug(seed.code, svc?.slug);
    const variants = [
      { kw: `${seed.name} sanal numara alma`, vol: seed.vol },
      { kw: `${seed.name} sms onay`, vol: Math.round(seed.vol * 0.85) },
    ];
    for (const v of variants) {
      const exists = await prisma.seoKeywordTarget.findUnique({ where: { keyword: v.kw } });
      if (!exists) {
        await prisma.seoKeywordTarget
          .create({
            data: {
              keyword: v.kw,
              normalizedKeyword: v.kw,
              clusterName: seed.code,
              tier: 1,
              sourceTrack: "CATALOG_DRIVEN",
              intentType: "TRANSACTIONAL",
              serpPreferredType: "SERVICE",
              status: "ACTIVE",
              monthlySearchVolume: v.vol,
              opportunityScore: 84,
              catalogMatchScore: 0.99,
              targetUrl: `/${slug}`,
              targetEntityType: svc ? "SERVICE" : "STATIC",
              targetEntityId: svc?.id || null,
            },
          })
          .catch(() => {});
        catalogKeywordsAdded++;
      }
    }
  }

  for (const svc of topServices.slice(0, 18)) {
    const cleanName = svc.name.toLocaleLowerCase("tr-TR").trim();
    const kw = `${cleanName} sms onay`;
    if (!isCommerciallyRelevantKeyword(kw)) continue;
    const slug = buildServiceSeoSlug(svc.providerCode, svc.slug);
    const exists = await prisma.seoKeywordTarget.findUnique({ where: { keyword: kw } });
    if (!exists) {
      await prisma.seoKeywordTarget
        .create({
          data: {
            keyword: kw,
            normalizedKeyword: kw,
            clusterName: svc.providerCode.toLowerCase(),
            tier: 2,
            sourceTrack: "CATALOG_DRIVEN",
            intentType: "TRANSACTIONAL",
            serpPreferredType: "SERVICE",
            status: "ACTIVE",
            monthlySearchVolume: 350,
            opportunityScore: 76,
            catalogMatchScore: 0.98,
            targetUrl: `/${slug}`,
            targetEntityType: "SERVICE",
            targetEntityId: svc.id,
          },
        })
        .catch(() => {});
      catalogKeywordsAdded++;
    }
  }

  const seedQueries = [
    "whatsapp sanal numara",
    "telegram numarasız hesap",
    "sms onay kodu gelmiyor",
    "yabancı numara alma",
    "sanal numara kiralama",
    "chatgpt telefon doğrulama",
  ];

  for (const seed of seedQueries) {
    const suggestions = await fetchGoogleTrAutocomplete(seed);
    for (const sug of suggestions.slice(0, 5)) {
      const normalized = sug.toLocaleLowerCase("tr-TR").trim();
      const exists = await prisma.seoKeywordTarget.findUnique({ where: { keyword: normalized } });
      if (exists) continue;

      let targetUrl: string | null = null;
      let matchScore = 0.78;
      try {
        const emb = await callLiteLlmEmbedding(normalized);
        const matches = await findSimilarContent({ embedding: emb.embedding, limit: 1 });
        if (matches[0]) {
          targetUrl = matches[0].url;
          matchScore = Math.max(0.65, Number(matches[0].similarity.toFixed(3)));
        }
      } catch {
        // fallback
      }

      const serpType = inferPreferredSerpType(normalized);
      await prisma.seoKeywordTarget
        .create({
          data: {
            keyword: normalized,
            normalizedKeyword: normalized,
            clusterName: seed.split(/\s+/)[0] || "genel",
            tier: 3,
            sourceTrack: "GSC_DISCOVERY",
            intentType: serpType === "BLOG" ? "INFORMATIONAL" : "COMMERCIAL",
            serpPreferredType: serpType,
            status: "ACTIVE",
            monthlySearchVolume: 120,
            keywordDifficulty: 20,
            opportunityScore: 70,
            catalogMatchScore: matchScore,
            targetUrl,
          },
        })
        .catch(() => {});
      autocompleteKeywordsAdded++;
    }
  }

  const highIntentGuideSeeds = [
    { keyword: "whatsapp sms onay kodu gelmiyor çözümü", cluster: "whatsapp", vol: 1800 },
    { keyword: "numarasız telegram ikinci hesap açma", cluster: "telegram", vol: 1450 },
    { keyword: "ingiltere +44 sanal numara nasıl alınır", cluster: "kiralama", vol: 1100 },
    { keyword: "whatsapp business sanal numara ile kurma", cluster: "whatsapp", vol: 1300 },
    { keyword: "chatgpt openai telefon doğrulama sanal numara", cluster: "yapay-zeka", vol: 980 },
    { keyword: "instagram telefon numarası eklemeden hesap açma", cluster: "sosyal-medya", vol: 920 },
  ];

  for (const mm of highIntentGuideSeeds) {
    const exists = await prisma.seoKeywordTarget.findUnique({ where: { keyword: mm.keyword } });
    if (!exists) {
      await prisma.seoKeywordTarget
        .create({
          data: {
            keyword: mm.keyword,
            normalizedKeyword: mm.keyword,
            clusterName: mm.cluster,
            tier: 2,
            sourceTrack: "MARKET_MAGNET",
            intentType: "INFORMATIONAL",
            serpPreferredType: "BLOG",
            status: "ACTIVE",
            monthlySearchVolume: mm.vol,
            keywordDifficulty: 18,
            opportunityScore: 83,
            catalogMatchScore: 0.9,
            matchedProductSkusJson: ["whatsapp", "telegram", "openai"],
          },
        })
        .catch(() => {});
      marketMagnetAdded++;
    }
  }

  return { catalogKeywordsAdded, autocompleteKeywordsAdded, marketMagnetAdded };
}

function inferClusterFromPath(path: string): string {
  const clean = path.toLowerCase();
  if (clean.includes("whatsapp")) return "whatsapp";
  if (clean.includes("telegram")) return "telegram";
  if (clean.includes("instagram") || clean.includes("tiktok") || clean.includes("twitter")) return "sosyal-medya";
  if (clean.includes("openai") || clean.includes("claude")) return "yapay-zeka";
  if (clean.includes("google")) return "google";
  if (clean.includes("discord")) return "discord";
  if (clean.includes("kirala") || clean.includes("rent")) return "kiralama";
  if (clean.includes("api")) return "api-otomasyon";
  return "genel";
}
