import crypto from "crypto";
import prisma from "@/lib/db";
import { getEnvSiteUrl, getSiteBaseUrl } from "@/lib/seo-utils";

export async function getIndexNowKey(): Promise<string> {
  if (process.env.INDEXNOW_KEY && process.env.INDEXNOW_KEY.trim().length >= 8) {
    return process.env.INDEXNOW_KEY.trim();
  }
  try {
    const setting = await prisma.siteSetting.findUnique({ where: { key: "seo.autopilot" } });
    const val = (setting?.valueJson as Record<string, unknown> | null) || null;
    if (val && typeof val.indexNowKey === "string" && val.indexNowKey.trim().length >= 8) {
      return val.indexNowKey.trim();
    }
  } catch {
    // fallback below
  }
  const secretSeed = process.env.NEXTAUTH_SECRET || process.env.AUTH_SECRET || "onaytr-indexnow-seed";
  return crypto.createHash("sha256").update(`onaytr-indexnow:${secretSeed}`).digest("hex").slice(0, 32);
}

export interface IndexNowResult {
  ok: boolean;
  submittedCount: number;
  endpoints: Array<{ endpoint: string; status: number; ok: boolean }>;
}

/**
 * Yeni veya güncellenen URL'leri saniyesinde Bing, Yandex, Naver ve ChatGPT Search
 * ekosistemine (IndexNow) bildirir.
 */
export async function submitUrlsToIndexNow(urls: string[]): Promise<IndexNowResult> {
  const siteUrl = (await getSiteBaseUrl().catch(() => getEnvSiteUrl())).replace(/\/$/, "");
  const uniqueUrls = [...new Set(urls.map((u) => u.trim()).filter(Boolean))]
    .map((u) => (u.startsWith("http") ? u : `${siteUrl}${u.startsWith("/") ? u : `/${u}`}`))
    .slice(0, 100);

  if (uniqueUrls.length === 0 || siteUrl.includes("localhost")) {
    return { ok: true, submittedCount: 0, endpoints: [] };
  }

  const key = await getIndexNowKey();
  const host = new URL(siteUrl).hostname;
  const payload = {
    host,
    key,
    keyLocation: `${siteUrl}/indexnow-key.txt`,
    urlList: uniqueUrls,
  };

  const targets = [
    "https://api.indexnow.org/indexnow",
    "https://yandex.com/indexnow",
  ];

  const endpoints: Array<{ endpoint: string; status: number; ok: boolean }> = [];
  for (const endpoint of targets) {
    try {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 6000);
      const res = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json; charset=utf-8" },
        body: JSON.stringify(payload),
        signal: ctrl.signal,
      });
      clearTimeout(timer);
      endpoints.push({
        endpoint,
        status: res.status,
        ok: res.status >= 200 && res.status < 300,
      });
    } catch {
      endpoints.push({ endpoint, status: 0, ok: false });
    }
  }

  return {
    ok: endpoints.some((e) => e.ok),
    submittedCount: uniqueUrls.length,
    endpoints,
  };
}
