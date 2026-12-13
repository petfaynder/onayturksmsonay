import { slugifyTr } from "@/lib/seo-utils";
import { getTrackedCompetitors } from "./seo-data-providers";

export interface CompetitorPageSnapshot {
  domain: string;
  url: string;
  title: string;
  h1: string;
  headings: string[];
  wordCount: number;
  hasTable: boolean;
  hasFaq: boolean;
}

export interface CompetitorContentGapBrief {
  focusKeyword: string;
  analyzedPages: CompetitorPageSnapshot[];
  promptBrief: string;
}

function stripTags(html: string): string {
  return html
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<noscript[\s\S]*?<\/noscript>/gi, " ")
    .replace(/<svg[\s\S]*?<\/svg>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/\s+/g, " ")
    .trim();
}

function extractMatches(html: string, tag: "h1" | "h2" | "h3" | "title", limit = 8): string[] {
  const re = new RegExp(`<${tag}\\b[^>]*>([\\s\\S]*?)<\\/${tag}>`, "gi");
  const out: string[] = [];
  let m: RegExpExecArray | null;
  while ((m = re.exec(html)) !== null && out.length < limit) {
    const clean = stripTags(m[1]).slice(0, 110);
    if (clean.length >= 4 && !out.includes(clean)) {
      out.push(clean);
    }
  }
  return out;
}

async function fetchHtmlSafe(url: string, timeoutMs = 5500): Promise<string | null> {
  try {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), timeoutMs);
    const res = await fetch(url, {
      signal: ctrl.signal,
      redirect: "follow",
      headers: {
        "User-Agent": "Mozilla/5.0 (compatible; OnayTR-ResearchBot/1.0)",
        Accept: "text/html,application/xhtml+xml",
        "Accept-Language": "tr-TR,tr;q=0.9",
      },
    });
    clearTimeout(timer);
    if (!res.ok) return null;
    const ct = res.headers.get("content-type") || "";
    if (!ct.includes("text/html")) return null;
    const text = await res.text();
    return text.slice(0, 220_000);
  } catch {
    return null;
  }
}

async function inspectCompetitorForKeyword(
  domain: string,
  focusKeyword: string
): Promise<CompetitorPageSnapshot | null> {
  const slug = slugifyTr(focusKeyword).slice(0, 80);
  const shortSlug = slugifyTr(focusKeyword.split(/\s+/).slice(0, 2).join(" ")).slice(0, 50);
  const q = encodeURIComponent(focusKeyword);

  const candidateUrls = [
    `https://${domain}/${slug}`,
    shortSlug && shortSlug !== slug ? `https://${domain}/${shortSlug}` : "",
    `https://${domain}/blog/${slug}`,
    `https://${domain}/?s=${q}`,
  ].filter(Boolean);

  for (const url of candidateUrls) {
    const html = await fetchHtmlSafe(url, 5000);
    if (!html || html.length < 1500) continue;

    const title = extractMatches(html, "title", 1)[0] || "";
    if (/404|bulunamad|not found|access denied|cloudflare/i.test(title)) continue;

    const h1 = extractMatches(html, "h1", 1)[0] || "";
    const headings = [
      ...extractMatches(html, "h2", 6),
      ...extractMatches(html, "h3", 4),
    ].slice(0, 8);

    const bodyMatch = html.match(/<main[\s\S]*?<\/main>/i) || html.match(/<article[\s\S]*?<\/article>/i);
    const plain = stripTags(bodyMatch ? bodyMatch[0] : html);
    const wordCount = plain ? plain.split(/\s+/).length : 0;
    if (wordCount < 90 && headings.length < 2) continue;

    const hasTable = /<table\b/i.test(html);
    const hasFaq = /FAQPage|sıkça\s+sorulan|sık\s+sorulan/i.test(html);

    return {
      domain,
      url,
      title: title.slice(0, 120),
      h1: h1.slice(0, 120),
      headings,
      wordCount,
      hasTable,
      hasFaq,
    };
  }

  return null;
}

export async function analyzeCompetitorContentGap(
  focusKeyword: string,
  maxCompetitors = 3
): Promise<CompetitorContentGapBrief> {
  const tracked = await getTrackedCompetitors().catch(() => []);
  const nicheDomains = tracked.map((c) => c.domain).slice(0, Math.min(5, maxCompetitors + 2));

  const results = await Promise.all(
    nicheDomains.map((dom) => inspectCompetitorForKeyword(dom, focusKeyword).catch(() => null))
  );

  const analyzedPages = results
    .filter((r): r is CompetitorPageSnapshot => r !== null)
    .slice(0, maxCompetitors);

  if (analyzedPages.length === 0) {
    return {
      focusKeyword,
      analyzedPages: [],
      promptBrief: "",
    };
  }

  const avgWords = Math.round(
    analyzedPages.reduce((acc, p) => acc + p.wordCount, 0) / analyzedPages.length
  );
  const anyTable = analyzedPages.some((p) => p.hasTable);
  const anyFaq = analyzedPages.some((p) => p.hasFaq);

  const gaps: string[] = [];
  if (!anyTable) gaps.push("Rakiplerin hiçbirinde ülke/teslimat/kullanım karşılaştırma tablosu yok — zengin HTML <table> ekle.");
  if (!anyFaq) gaps.push("Rakiplerde yapılandırılmış SSS (FAQPage) zayıf — 4 gerçek kullanıcı sorusuyla öne geç.");
  gaps.push("Konuya özgü somut teknik adımlar ekle (kod gelmeme nedenleri, ülke alan kodları, iki adımlı doğrulama güvenliği).");

  const summaryLines = analyzedPages.map(
    (p) =>
      `- ${p.domain} (${p.wordCount} kelime, Tablo:${p.hasTable ? "Var" : "Yok"}, SSS:${p.hasFaq ? "Var" : "Yok"}): Başlık="${p.h1 || p.title}" | Alt Başlıklar: ${p.headings.slice(0, 4).join(" / ") || "Yok"}`
  );

  const promptBrief = `RAKİP SAYFA CANLI İÇERİK ANALİZİ (${analyzedPages.length} Türk rakip incelendi, ortalama ~${avgWords} kelime):
${summaryLines.join("\n")}
RAKİPLERİ GEÇME STRATEJİSİ (İçerik Boşluğu):
${gaps.map((g) => `- ${g}`).join("\n")}`;

  return {
    focusKeyword,
    analyzedPages,
    promptBrief,
  };
}
