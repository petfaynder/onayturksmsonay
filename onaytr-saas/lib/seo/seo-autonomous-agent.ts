import dns from "dns/promises";
import net from "net";
import prisma from "@/lib/db";
import { getSiteBaseUrl } from "@/lib/seo-utils";
import { callLiteLlmEmbedding, hasDegenerateRepetitionLoop } from "@/lib/ai/litellm-client";
import { checkAmuraSeoCompliance } from "@/lib/ai/seo-compliance";
import { extractJsonFromAiText, runAmuraAI } from "@/lib/ai/amura-ai-engine";
import { archiveNonExecutableResearchMemories, saveSeoMemory, searchSeoMemories } from "@/lib/ai/amura-pgvector";
import { beginRun, finishRun, releaseShift, runLoggedStep, tryAcquireShift } from "./seo-run-log";

export interface LivePageVerificationResult {
  ok: boolean;
  httpStatus: number;
  url: string;
  wordCount: number;
  hasH1: boolean;
  hasRepetitionLoop: boolean;
  compliancePassed: boolean;
  reasons: string[];
}

function stripMainHtml(html: string): string {
  const mainMatch = html.match(/<main[\s\S]*?<\/main>/i) || html.match(/<article[\s\S]*?<\/article>/i);
  const body = mainMatch ? mainMatch[0] : html;
  return body
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<noscript[\s\S]*?<\/noscript>/gi, " ")
    .replace(/<svg[\s\S]*?<\/svg>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export async function verifyLivePublishedUrl(
  relativePath: string,
  options?: { minWords?: number; checkCompliance?: boolean }
): Promise<LivePageVerificationResult> {
  const cleanPath = relativePath.startsWith("/") ? relativePath : `/${relativePath}`;
  const internalBase = `http://127.0.0.1:${process.env.PORT || "3000"}`;
  const publicBase = (await getSiteBaseUrl()).replace(/\/$/, "");
  const minWords = options?.minWords ?? 200;

  let httpStatus = 0;
  let html = "";
  let usedUrl = `${internalBase}${cleanPath}`;

  for (const base of [internalBase, publicBase]) {
    try {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 8000);
      usedUrl = `${base}${cleanPath}`;
      const res = await fetch(usedUrl, {
        signal: ctrl.signal,
        headers: { "User-Agent": "OnayTR-SelfVerifyAgent/1.0", "Cache-Control": "no-cache" },
      });
      clearTimeout(timer);
      httpStatus = res.status;
      if (res.ok) {
        html = await res.text();
        break;
      }
    } catch {
      // sonraki base dene
    }
  }

  const reasons: string[] = [];
  if (httpStatus !== 200 || !html) {
    reasons.push(`Canlı sayfa HTTP ${httpStatus || 0} döndü`);
    return {
      ok: false,
      httpStatus,
      url: usedUrl,
      wordCount: 0,
      hasH1: false,
      hasRepetitionLoop: false,
      compliancePassed: true,
      reasons,
    };
  }

  const plain = stripMainHtml(html);
  const wordCount = plain ? plain.split(/\s+/).length : 0;
  const hasH1 = /<h1\b/i.test(html);
  const hasRepetitionLoop = hasDegenerateRepetitionLoop(plain);
  const comp = options?.checkCompliance !== false ? checkAmuraSeoCompliance(plain) : { passed: true, violations: [] };

  if (hasRepetitionLoop) reasons.push("Canlı sayfada tekrar döngüsü (repetition loop) tespit edildi!");
  if (!comp.passed) reasons.push(`Yasal/Uyumluluk ihlali: ${comp.violations[0]?.matched}`);
  if (!hasH1) reasons.push("Sayfada <h1> etiketi eksik");
  if (wordCount < minWords) reasons.push(`Yetersiz içerik (${wordCount} kelime < ${minWords})`);

  return {
    ok: reasons.length === 0,
    httpStatus,
    url: usedUrl,
    wordCount,
    hasH1,
    hasRepetitionLoop,
    compliancePassed: comp.passed,
    reasons,
  };
}

function isPrivateIp(ip: string): boolean {
  if (net.isIPv4(ip)) {
    const [a, b] = ip.split(".").map(Number);
    return (
      a === 10 ||
      a === 127 ||
      a === 0 ||
      (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168) ||
      (a === 100 && b >= 64 && b <= 127)
    );
  }
  const low = ip.toLowerCase();
  return low === "::1" || low.startsWith("fc") || low.startsWith("fd") || low.startsWith("fe80");
}

function decodeEntities(s: string): string {
  return s
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&#(\d+);/g, (_m, n) => {
      const code = Number(n);
      return code >= 32 && code < 55296 ? String.fromCharCode(code) : " ";
    });
}

async function searchBingWebArticles(
  query: string,
  lang: "en" | "tr" = "en"
): Promise<Array<{ source: string; title: string; url: string; snippet: string }>> {
  try {
    const loc = lang === "tr" ? "setlang=tr-TR&cc=TR" : "setlang=en-US&cc=US";
    const url = `https://www.bing.com/search?q=${encodeURIComponent(query)}&format=rss&${loc}`;
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 7500);
    const res = await fetch(url, {
      signal: ctrl.signal,
      headers: { "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/126.0.0.0" },
    });
    clearTimeout(timer);
    if (!res.ok) return [];
    const xml = await res.text();
    const items = xml.match(/<item\b[\s\S]*?<\/item>/gi) || [];
    const out: Array<{ source: string; title: string; url: string; snippet: string }> = [];
    for (const item of items.slice(0, 5)) {
      const t = decodeEntities((item.match(/<title[^>]*>(?:<!\[CDATA\[)?([\s\S]*?)(?:\]\]>)?<\/title>/i)?.[1] || "").replace(/<[^>]+>/g, ""))
        .trim()
        .slice(0, 160);
      const link = (item.match(/<link[^>]*>([\s\S]*?)<\/link>/i)?.[1] || "").trim();
      const desc = decodeEntities((item.match(/<description[^>]*>(?:<!\[CDATA\[)?([\s\S]*?)(?:\]\]>)?<\/description>/i)?.[1] || "").replace(/<[^>]+>/g, ""))
        .replace(/\s+/g, " ")
        .trim()
        .slice(0, 280);
      if (t.length >= 12 && /^https:\/\//i.test(link) && !/youtube\.com|youtu\.be|facebook\.com|instagram\.com|tiktok\.com/i.test(link)) {
        let host = "Web";
        try {
          host = new URL(link).hostname.replace(/^www\./, "");
        } catch {
          // ignore
        }
        out.push({ source: host, title: t, url: link, snippet: desc });
      }
    }
    return out;
  } catch {
    return [];
  }
}

async function fetchDeepArticleBody(rawUrl: string, maxChars = 2200): Promise<string> {
  try {
    const u = new URL(rawUrl);
    if (u.protocol !== "https:") return "";
    const addrs = await dns.lookup(u.hostname, { all: true });
    if (addrs.length === 0 || addrs.some((a) => isPrivateIp(a.address))) return "";

    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 8500);
    const res = await fetch(u.toString(), {
      signal: ctrl.signal,
      redirect: "follow",
      headers: {
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36",
        Accept: "text/html,application/xhtml+xml",
      },
    });
    clearTimeout(timer);
    if (!res.ok) return "";
    const ct = (res.headers.get("content-type") || "").toLowerCase();
    if (ct && !ct.includes("html")) return "";

    const html = (await res.text()).slice(0, 350_000);
    const mainBlock =
      html.match(/<article\b[^>]*>([\s\S]*?)<\/article>/i)?.[1] ||
      html.match(/<main\b[^>]*>([\s\S]*?)<\/main>/i)?.[1] ||
      html;

    const cleaned = mainBlock.replace(
      /<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>|<nav[\s\S]*?<\/nav>|<footer[\s\S]*?<\/footer>|<header[\s\S]*?<\/header>|<aside[\s\S]*?<\/aside>|<form[\s\S]*?<\/form>/gi,
      " "
    );

    const blocks: string[] = [];
    let total = 0;
    const blockRe = /<(h2|h3|p|li)\b[^>]*>([\s\S]*?)<\/\1>/gi;
    let m: RegExpExecArray | null;
    while ((m = blockRe.exec(cleaned)) !== null && total < maxChars) {
      const tag = m[1].toLowerCase();
      const txt = decodeEntities(m[2].replace(/<[^>]+>/g, " ")).replace(/\s+/g, " ").trim();
      if (tag.startsWith("h") && txt.length >= 8 && txt.length <= 140) {
        blocks.push(`## ${txt}`);
        total += txt.length + 4;
      } else if (txt.length >= 55 && !/cookie|privacy policy|subscribe|all rights reserved|sign up/i.test(txt)) {
        blocks.push(txt);
        total += txt.length + 1;
      }
    }
    return blocks.join("\n").slice(0, maxChars).trim();
  } catch {
    return "";
  }
}

async function fetchOfficialSeoFeeds(): Promise<Array<{ source: string; title: string; url: string; excerpt: string }>> {
  const feeds = [
    { source: "Google Search Central", url: "https://developers.google.com/search/blog/feed.xml" },
    { source: "SERoundtable", url: "https://www.seroundtable.com/index.rdf" },
    { source: "Search Engine Journal", url: "https://www.searchenginejournal.com/feed/" },
    { source: "Moz Blog", url: "https://moz.com/posts/rss/blog" },
    { source: "Ahrefs Blog", url: "https://ahrefs.com/blog/feed/" },
    { source: "Yoast SEO", url: "https://yoast.com/feed/" },
  ];
  const out: Array<{ source: string; title: string; url: string; excerpt: string }> = [];
  await Promise.all(
    feeds.map(async (feed) => {
      try {
        const ctrl = new AbortController();
        const timer = setTimeout(() => ctrl.abort(), 9000);
        const res = await fetch(feed.url, {
          signal: ctrl.signal,
          headers: { "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/126.0.0.0" },
        });
        clearTimeout(timer);
        if (!res.ok) return;
        const xml = await res.text();
        const items = xml.match(/<item\b[\s\S]*?<\/item>|<entry\b[\s\S]*?<\/entry>/gi) || [];
        for (const item of items.slice(0, 3)) {
          const grab = (tag: string) =>
            (item.match(new RegExp(`<${tag}[^>]*>(?:<!\\[CDATA\\[)?([\\s\\S]*?)(?:\\]\\]>)?</${tag}>`, "i"))?.[1] || "").trim();
          const title = decodeEntities(grab("title").replace(/<[^>]+>/g, "")).slice(0, 180);
          const link = grab("link") || (item.match(/<link[^>]+href="([^"]+)"/i)?.[1] || "").trim();
          const body = decodeEntities((grab("content:encoded") || grab("content") || grab("description") || grab("summary")).replace(/<[^>]+>/g, " "))
            .replace(/\s+/g, " ")
            .trim();
          if (title.length >= 8) {
            out.push({ source: feed.source, title, url: link, excerpt: body.slice(0, 750) });
          }
        }
      } catch {
        // ignore
      }
    })
  );
  return out;
}

const NON_EXECUTABLE_LESSON_RE =
  /\b(search\s+console\s+api|api\s+kur|json-ld\s+kur|schema\s+setlerini\s+kur|shopify|wordpress|woocommerce|eklenti|plugin|robots\.txt|htaccess|core\s+web\s+vitals\s+kod|sunucu\s+yanıt|cdn\s+kur|javascript\s+paket)/i;
const ALLOWED_LESSON_MODULES = new Set(["blog", "service", "collection", "meta", "geo"]);

export async function fetchLatestGoogleSeoResearch(): Promise<{
  ok: boolean;
  aiChosenQueries: string[];
  articlesScanned: number;
  fullArticlesRead: number;
  videosScanned: number;
  memorySaved: boolean;
  summary?: string;
}> {
  await archiveNonExecutableResearchMemories().catch(() => 0);

  const latestAudit = await prisma.seoSiteAuditRun
    .findFirst({ orderBy: { createdAt: "desc" }, select: { id: true, overallScore: true, openIssuesCount: true } })
    .catch(() => null);

  const queryGen = await runAmuraAI({
    playbookKey: "competitor_gap",
    roleOverride: "chat-model",
    expectJson: true,
    temperature: 0.65,
    maxTokens: 450,
    userPrompt: `Sen OnayTR SMS doğrulama ve sanal numara SaaS platformunun Otonom SEO & GEO Araştırmacı Ajanısın.
Mevcut site skoru: ${latestAudit?.overallScore ?? 85}/100, açık kusur: ${latestAudit?.openIssuesCount ?? 0}.
Bugün doğrudan içerik/meta/servis rehberi yazarken UYGULAYABİLECEĞİN somut taktikler (ör. SaaS landing page copywriting, yüksek CTR başlık formülleri, ChatGPT/Google AI Overview tarafından kaynak gösterilme (GEO) yazım yapısı, karşılaştırma tablosu ve SSS dönüşüm taktikleri, konu kümesi iç linkleme) hakkında 3 arama sorgusu üret (2 İngilizce, 1 Türkçe — yazılım/eklenti/kod kurulumu sorgusu ÜRETME).

SADECE şu JSON formatında yanıt ver:
{"queries": ["sorgu 1 (EN)", "sorgu 2 (EN)", "sorgu 3 (TR)"]}`,
  });

  const parsedQ = extractJsonFromAiText<{ queries?: string[] }>(queryGen.text);
  const aiChosenQueries =
    Array.isArray(parsedQ?.queries) && parsedQ.queries.length >= 2
      ? parsedQ.queries.map((q) => String(q).trim()).filter((q) => q.length >= 6).slice(0, 3)
      : [
          "SaaS landing page SEO copywriting conversion tactics",
          "how to get cited in Google AI Overviews ChatGPT content structure",
          "SaaS blog ve servis sayfası başlık CTR artırma taktikleri",
        ];

  const [web0, web1, web2, official] = await Promise.all([
    searchBingWebArticles(aiChosenQueries[0], "en"),
    searchBingWebArticles(aiChosenQueries[1] || aiChosenQueries[0], "en"),
    searchBingWebArticles(aiChosenQueries[2] || "SaaS SEO içerik rehberi", "tr"),
    fetchOfficialSeoFeeds(),
  ]);

  const seenUrls = new Set<string>();
  const webFindings = [...web0, ...web1, ...web2]
    .filter((w) => {
      if (seenUrls.has(w.url)) return false;
      seenUrls.add(w.url);
      return true;
    })
    .slice(0, 10);

  const deepTargets = [
    ...webFindings.slice(0, 3).map((w) => ({ source: w.source, title: w.title, url: w.url })),
    ...official.filter((o) => /^https:\/\//i.test(o.url) && o.excerpt.length < 500).slice(0, 2).map((o) => ({ source: o.source, title: o.title, url: o.url })),
  ];
  const deepBodies = await Promise.all(
    deepTargets.map(async (t) => ({
      ...t,
      body: await fetchDeepArticleBody(t.url, 2000),
    }))
  );
  const deepReadArticles = deepBodies.filter((d) => d.body.length >= 250);

  const topQueries = await prisma.seoKeywordTarget
    .findMany({
      where: { status: "ACTIVE", impressions28d: { gt: 0 } },
      orderBy: { impressions28d: "desc" },
      take: 8,
      select: { keyword: true, impressions28d: true, clicks28d: true, currentPosition: true },
    })
    .catch(() => []);

  if (webFindings.length === 0 && official.length === 0) {
    return {
      ok: false,
      aiChosenQueries,
      articlesScanned: 0,
      fullArticlesRead: 0,
      videosScanned: 0,
      memorySaved: false,
    };
  }

  const aiRes = await runAmuraAI({
    playbookKey: "competitor_gap",
    explicitModels: [
      { alias: "claude-sonnet-5", provider: "anthropic" },
      { alias: "gemini-3.5-flash-lite", provider: "google" },
      { alias: "groq-gpt-oss-120b", provider: "groq" },
    ],
    expectJson: true,
    temperature: 0.25,
    maxTokens: 2000,
    userPrompt: `Bugün Web ve 6 otorite SEO kaynağında derin araştırma yaptın (sorgular: ${aiChosenQueries.join(" | ")}).

İÇİNE GİRİLİP TAM GÖVDESİ OKUNAN MAKALELER (${deepReadArticles.length} adet):
${deepReadArticles.map((a) => `=== [${a.source}] ${a.title} ===\n${a.body}`).join("\n\n") || "- Tam metin çekilemedi, RSS özetlerini kullan."}

6 OTORİTE SEO KAYNAĞI ÖZET METİNLERİ:
${official.slice(0, 10).map((o) => `- [${o.source}] ${o.title}: ${o.excerpt.slice(0, 420)}`).join("\n") || "- Yok"}

DİĞER WEB BULGULARI:
${webFindings.slice(0, 6).map((w) => `- [${w.source}] ${w.title}: ${w.snippet}`).join("\n") || "- Yok"}

ONAYTR GÜNCEL VERİSİ:
- İlk gösterim/tıklama alan gerçek sorgular: ${topQueries.map((q) => `"${q.keyword}" (${q.impressions28d} göst., ${q.clicks28d} tık, sıra ${q.currentPosition ?? "?"})`).join("; ") || "yeni veri toplanıyor"}

GÖREV:
OnayTR'nin içerik/meta yazar yapay zekalarının BU GECE YAZI ÜRETİRKEN DOĞRUDAN UYGULAYABİLECEĞİ en spesifik 4 taktiği çıkar.
1. Yazılım/kod/sunucu/eklenti gerektiren tavsiye VERME.
2. Herkesin bildiği genel laflar YASAK; taktiğin nasıl uygulanacağını somut yaz.
3. module alanı SADECE: "blog" | "service" | "collection" | "meta" | "geo".

SADECE JSON:
{"lessons":[{"lesson":"2 cümlelik somut yazım/yapı taktiği (Türkçe)","module":"blog|service|collection|meta|geo","source":"kaynak"}]}`,
  });

  const parsed = extractJsonFromAiText<{ lessons?: Array<{ lesson?: string; module?: string; source?: string }> }>(aiRes.text);
  const lessons = (parsed?.lessons || [])
    .filter((l) => l.lesson && l.lesson.length > 35 && !NON_EXECUTABLE_LESSON_RE.test(l.lesson))
    .map((l) => ({
      lesson: String(l.lesson).trim(),
      module: ALLOWED_LESSON_MODULES.has(String(l.module || "").toLowerCase()) ? String(l.module).toLowerCase() : "blog",
      source: l.source || null,
    }))
    .slice(0, 4);

  if (!aiRes.ok || lessons.length === 0) {
    return {
      ok: false,
      aiChosenQueries,
      articlesScanned: webFindings.length + official.length,
      fullArticlesRead: deepReadArticles.length,
      videosScanned: 0,
      memorySaved: false,
    };
  }

  const summary = lessons.map((l) => `- [${l.module}] ${l.lesson}`).join("\n").slice(0, 1400);
  const day = new Date().toISOString().slice(0, 10);
  for (let i = 0; i < lessons.length; i++) {
    const l = lessons[i];
    const emb = await callLiteLlmEmbedding(l.lesson).catch(() => null);
    if (emb?.embedding && emb.embedding.length > 0) {
      const nearest = await searchSeoMemories({ queryEmbedding: emb.embedding, limit: 1 }).catch(() => []);
      if (nearest[0] && nearest[0].category === "GOOGLE_SEO_UPDATE" && (nearest[0].similarity ?? 0) >= 0.85) {
        continue;
      }
    }
    await saveSeoMemory({
      id: `google-seo-research-${day}-${i}`,
      category: "GOOGLE_SEO_UPDATE",
      clusterName: l.module,
      summary: l.lesson,
      evidenceJson: {
        aiChosenQueries,
        source: l.source,
        deepArticlesRead: deepReadArticles.map((d) => ({ source: d.source, title: d.title, url: d.url, charsRead: d.body.length })),
        model: aiRes.modelUsed,
      },
      confidence: 0.88,
      embedding: emb?.embedding || null,
    }).catch(() => {});
  }

  const payload = {
    at: new Date().toISOString(),
    aiChosenQueries,
    articlesScanned: webFindings.length + official.length,
    fullArticlesRead: deepReadArticles.length,
    videosScanned: 0,
    synthesizedBy: aiRes.modelUsed,
    summary,
  };
  await prisma.siteSetting
    .upsert({
      where: { key: "seo.lastResearchAt" },
      create: { key: "seo.lastResearchAt", group: "SEO", valueJson: payload },
      update: { valueJson: payload },
    })
    .catch(() => {});

  return {
    ok: true,
    aiChosenQueries,
    articlesScanned: webFindings.length + official.length,
    fullArticlesRead: deepReadArticles.length,
    videosScanned: 0,
    memorySaved: true,
    summary,
  };
}

async function maybeRunDailyGoogleResearch(force = false): Promise<{
  ran: boolean;
  skippedReason?: string;
  queries?: string[];
  articles?: number;
  fullRead?: number;
  summary?: string;
}> {
  if (!force) {
    const lastResearch = await prisma.siteSetting.findUnique({ where: { key: "seo.lastResearchAt" } }).catch(() => null);
    const lastAt = (lastResearch?.valueJson as { at?: string } | null)?.at;
    const hoursSinceResearch = lastAt ? (Date.now() - new Date(lastAt).getTime()) / 3600000 : 999;
    if (hoursSinceResearch < 166) {
      return {
        ran: false,
        skippedReason: `Son araştırma ${Math.round(hoursSinceResearch / 24)} gün önce yapıldı (haftada 1 kez)`,
      };
    }
  }
  const res = await fetchLatestGoogleSeoResearch();
  return {
    ran: res.ok,
    queries: res.aiChosenQueries,
    articles: res.articlesScanned,
    fullRead: res.fullArticlesRead,
    summary: res.summary,
    ...(res.ok ? {} : { skippedReason: "Araştırma sonuç üretemedi" }),
  };
}

export async function runAutonomousSeoSentinel(opts?: { forceResearch?: boolean }): Promise<{
  checkedBlogs: number;
  quarantinedBlogs: Array<{ slug: string; reasons: string[] }>;
  checkedServices: number;
  repairedServices: number;
  googleResearchRan: boolean;
  googleResearchSummary?: string;
  runLogId?: string;
}> {
  const lock = tryAcquireShift("seo_sentinel");
  if (!lock.ok) {
    return {
      checkedBlogs: 0,
      quarantinedBlogs: [],
      checkedServices: 0,
      repairedServices: 0,
      googleResearchRan: false,
      googleResearchSummary: `Atlandı: ${lock.runningTask} vardiyası çalışıyor (${lock.sinceMinutes} dk).`,
    };
  }
  try {
    return await runSentinelInner(Boolean(opts?.forceResearch));
  } finally {
    releaseShift("seo_sentinel");
  }
}

async function runSentinelInner(forceResearch = false) {
  const run = beginRun("seo_sentinel");
  const core = await runLoggedStep(
    run,
    "live_verify",
    "Canlı HTTP öz-doğrulama: yayınlı bloglar & aktif servis sayfaları",
    () => runSentinelCore(),
    {
      checkedBlogs: 0,
      quarantinedBlogs: [] as Array<{ slug: string; reasons: string[] }>,
      checkedServices: 0,
      repairedServices: 0,
      transientSkipped: 0,
    },
    (r) =>
      `${r.transientSkipped ? `(${r.transientSkipped} sayfa geçici ağ/5xx nedeniyle atlandı) ` : ""}${r.checkedBlogs} blog + ${r.checkedServices} servis kontrol edildi • ${r.quarantinedBlogs.length} yazı IN_REVIEW çekildi`
  );
  const research = await runLoggedStep(
    run,
    "google_research",
    "Derin SEO/GEO araştırması (tam makale gövdesi + 6 otorite akışı)",
    () => maybeRunDailyGoogleResearch(forceResearch),
    { ran: false, skippedReason: "Araştırma adımı hata verdi" } as Awaited<ReturnType<typeof maybeRunDailyGoogleResearch>>,
    (r) =>
      r.ran
        ? `Sorgular: ${(r.queries || []).join(" | ")} • ${r.fullRead ?? 0} tam makale okundu (${r.articles} kaynak)`
        : r.skippedReason || "Atlandı"
  );
  const record = await finishRun(run);
  return {
    checkedBlogs: core.checkedBlogs,
    quarantinedBlogs: core.quarantinedBlogs,
    checkedServices: core.checkedServices,
    repairedServices: core.repairedServices,
    googleResearchRan: research.ran,
    googleResearchSummary: research.summary,
    runLogId: record.id,
  };
}

async function runSentinelCore() {
  const publishedBlogs = await prisma.blogPost.findMany({
    where: { status: "PUBLISHED" },
    orderBy: { updatedAt: "desc" },
    take: 25,
    select: { id: true, slug: true, title: true, contentHtml: true },
  });

  const quarantinedBlogs: Array<{ slug: string; reasons: string[] }> = [];
  let transientSkipped = 0;

  for (const blog of publishedBlogs) {
    const reasons: string[] = [];
    const plainDb = blog.contentHtml.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
    const dbWords = plainDb ? plainDb.split(/\s+/).length : 0;

    if (hasDegenerateRepetitionLoop(plainDb)) {
      reasons.push("Veritabanı metninde tekrar döngüsü (repetition loop) tespit edildi");
    }
    const comp = checkAmuraSeoCompliance(`${blog.title} ${plainDb}`);
    if (!comp.passed) {
      reasons.push(`Yasal/Uyumluluk ihlali: ${comp.violations[0]?.matched}`);
    }

    const live = await verifyLivePublishedUrl(`/blog/${blog.slug}`, {
      minWords: Math.min(300, Math.max(120, dbWords - 50)),
      checkCompliance: true,
    });
    const transient = !live.ok && (live.httpStatus === 0 || live.httpStatus >= 500);
    if (transient) {
      transientSkipped++;
    } else if (!live.ok) {
      reasons.push(...live.reasons);
    }

    if (reasons.length > 0) {
      await prisma.blogPost.update({
        where: { id: blog.id },
        data: { status: "IN_REVIEW" },
      });
      await prisma.seoAutonomousAction
        .create({
          data: {
            actionType: "SELF_VERIFY_ROLLBACK",
            targetEntityType: "BLOG",
            targetEntityId: blog.id,
            targetUrl: `/blog/${blog.slug}`,
            providerModel: "seo-sentinel",
            rationale: `Canlı Öz-Doğrulama Bekçisi sorun yakalayıp otomatik IN_REVIEW'e çekti: ${reasons.join(" | ")}`,
            status: "ROLLED_BACK",
            evaluateAfter: new Date(Date.now() + 7 * 86400000),
          },
        })
        .catch(() => {});
      quarantinedBlogs.push({ slug: blog.slug, reasons });
    }
  }

  const recentServices = await prisma.service.findMany({
    where: { isActive: true, seoDescription: { not: null } },
    orderBy: { updatedAt: "desc" },
    take: 25,
    select: { id: true, providerCode: true, seoDescription: true },
  });

  let repairedServices = 0;
  for (const svc of recentServices) {
    if (svc.seoDescription && hasDegenerateRepetitionLoop(svc.seoDescription)) {
      const lastAction = await prisma.seoAutonomousAction.findFirst({
        where: { targetEntityId: svc.id, actionType: "SERVICE_GUIDE" },
        orderBy: { createdAt: "desc" },
      });
      const before = (lastAction?.beforeJson || {}) as { seoDescription?: string | null };
      await prisma.service.update({
        where: { id: svc.id },
        data: { seoDescription: before.seoDescription ?? null },
      });
      repairedServices++;
    }
  }

  return {
    checkedBlogs: publishedBlogs.length,
    quarantinedBlogs,
    checkedServices: recentServices.length,
    repairedServices,
    transientSkipped,
  };
}
