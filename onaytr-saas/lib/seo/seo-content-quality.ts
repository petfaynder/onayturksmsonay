import prisma from "@/lib/db";
import { hasDegenerateRepetitionLoop } from "@/lib/ai/litellm-client";
import { checkAmuraSeoCompliance, computeTextBigramSimilarity } from "@/lib/ai/seo-compliance";
import { parseServiceCodeFromSlug } from "@/lib/seo-utils";

function ub(source: string): RegExp {
  return new RegExp(`(?<![\\p{L}\\p{N}])(?:${source})(?![\\p{L}\\p{N}])`, "iu");
}

const INTERNAL_TERMS_RE = ub(
  String.raw`piyasada\s+bulunmayan|stok\s+dışı|muadil\s+mıknatıs|market\s*magnet|odak\s+anahtar|anahtar\s+kelime\s+formatı|servis_kodu\s*:`
);

/** Rakip SMS onay marka adları: kendi meta/içeriğimizde başkasının adını kullanmayız. */
const THIRD_PARTY_COMPETITOR_RE = ub(
  String.raw`smsonay\.com|onaylasms|mobil-onay\.net|sms-man|grizzlysms|5sim|herosms|sms-activate|temp-number|receive-smss`
);

export function containsInternalTerms(text: string): boolean {
  return INTERNAL_TERMS_RE.test(text);
}

const STALE_PHRASE_RE = ub(
  String.raw`bedava\s+numara\s+hilesi|%\s?100\s+garantili\s+hack|proxy\s+satın\s+al|sınırsız\s+ücretsiz\s+hat`
);

export function findStalePhrase(text: string): string | null {
  const m = STALE_PHRASE_RE.exec(text);
  return m ? m[0] : null;
}

const FUSED_FIXES: Array<[RegExp, string]> = [
  [/smsonay/giu, "sms onay"],
  [/mobilonay/giu, "mobil onay"],
  [/numaraonay/giu, "numara onay"],
  [/sanalnumara/giu, "sanal numara"],
  [/fakenumara/giu, "fake numara"],
  [/whatsappsms/giu, "whatsapp sms"],
  [/telegramnumara/giu, "telegram numara"],
];

export function normalizeFusedKeyword(keyword: string): string {
  let out = keyword;
  for (const [re, rep] of FUSED_FIXES) out = out.replace(re, rep);
  return out.replace(/\s+/g, " ").trim();
}

export function isThirdPartyRetailerKeyword(keyword: string): boolean {
  return THIRD_PARTY_COMPETITOR_RE.test(keyword.toLocaleLowerCase("tr-TR"));
}

export function plainText(html: string | null | undefined): string {
  return (html || "")
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function countWords(html: string | null | undefined): number {
  const p = plainText(html);
  return p ? p.split(/\s+/).length : 0;
}

export interface MetaValidation {
  ok: boolean;
  title: string;
  description: string;
  reasons: string[];
}

export function validateMeta(rawTitle: string, rawDescription: string): MetaValidation {
  const title = rawTitle.replace(/\s+/g, " ").replace(/^["'“”]+|["'“”]+$/g, "").trim();
  const description = rawDescription.replace(/\s+/g, " ").replace(/^["'“”]+|["'“”]+$/g, "").trim();
  const reasons: string[] = [];
  if (title.length < 28 || title.length > 64) reasons.push(`metaTitle ${title.length} karakter (28-64 olmalı)`);
  if (description.length < 105 || description.length > 162)
    reasons.push(`metaDescription ${description.length} karakter (105-162 olmalı)`);
  if (containsInternalTerms(`${title} ${description}`)) reasons.push("iç çalışma terimi içeriyor");
  if (THIRD_PARTY_COMPETITOR_RE.test(`${title} ${description}`)) reasons.push("rakip/tedarikçi marka adı içeriyor");
  const comp = checkAmuraSeoCompliance(`${title} ${description}`);
  if (!comp.passed) reasons.push(`uyumluluk ihlali: ${comp.violations[0]?.matched}`);
  return { ok: reasons.length === 0, title, description, reasons };
}

export interface ContentGate {
  ok: boolean;
  wordCount: number;
  reasons: string[];
}

export function gateLongContent(
  html: string,
  opts: { minWords: number; maxBoilerplateRatio?: number; extraBannedRe?: RegExp }
): ContentGate {
  const reasons: string[] = [];
  const plain = plainText(html);
  const wordCount = plain ? plain.split(/\s+/).length : 0;
  if (wordCount < opts.minWords) reasons.push(`yetersiz uzunluk (${wordCount} < ${opts.minWords} kelime)`);
  if (hasDegenerateRepetitionLoop(plain)) reasons.push("tekrar döngüsü");
  if (containsInternalTerms(plain)) reasons.push("iç çalışma terimi sızdı");
  const comp = checkAmuraSeoCompliance(plain);
  if (!comp.passed) reasons.push(`uyumluluk ihlali: ${comp.violations[0]?.matched}`);
  if (opts.extraBannedRe && opts.extraBannedRe.test(plain)) reasons.push("yasaklı kalıp");
  const stale = findStalePhrase(plain);
  if (stale) reasons.push(`yasaklı/eski kalıp: "${stale}"`);
  return { ok: reasons.length === 0, wordCount, reasons };
}

export function tooSimilarToRecent(candidate: string, recent: string[], threshold = 38): boolean {
  const head = plainText(candidate).slice(0, 700);
  return recent.some((r) => computeTextBigramSimilarity(head, plainText(r).slice(0, 700)) >= threshold);
}

/**
 * Blog/servis HTML'indeki iç linkleri doğrular: var olmayan /blog/* veya /[serviceSlug]
 * linklerini kırık 404 oluşturmaması için düz metne çevirir.
 */
export async function sanitizeInternalLinks(html: string): Promise<{ html: string; removed: string[] }> {
  const linkRe = /<a\s+[^>]*href\s*=\s*(['"])(\/[^'"#?]*)[^'"]*\1[^>]*>([\s\S]*?)<\/a>/gi;
  const blogSlugs = new Set<string>();
  const rootSlugs = new Set<string>();

  const ALLOWED_STATIC = new Set([
    "/",
    "/services",
    "/numara-kiralama",
    "/blog",
    "/api-docs",
    "/hakkimizda",
    "/about",
    "/iletisim",
    "/contact",
    "/help",
    "/kvkk",
    "/gizlilikpolitikasi",
    "/kullanimkosullari",
    "/iade-politikasi",
    "/dashboard",
    "/rent",
    "/balance",
    "/auth/register",
    "/auth/login",
  ]);

  let m: RegExpExecArray | null;
  while ((m = linkRe.exec(html)) !== null) {
    const cleanPath = m[2].replace(/\/$/, "") || "/";
    if (ALLOWED_STATIC.has(cleanPath)) continue;
    const parts = cleanPath.split("/").filter(Boolean);
    if (parts.length === 2 && parts[0] === "blog") {
      blogSlugs.add(parts[1]);
    } else if (parts.length === 1) {
      rootSlugs.add(parts[0]);
    }
  }

  const missing = new Set<string>();

  if (blogSlugs.size > 0) {
    const rows = await prisma.blogPost
      .findMany({ where: { slug: { in: [...blogSlugs] }, status: "PUBLISHED" }, select: { slug: true } })
      .catch(() => [...blogSlugs].map((slug) => ({ slug })));
    const ok = new Set(rows.map((r) => r.slug));
    for (const s of blogSlugs) if (!ok.has(s)) missing.add(`/blog/${s}`);
  }

  if (rootSlugs.size > 0) {
    const allActiveServices = await prisma.service
      .findMany({ where: { isActive: true }, select: { providerCode: true, slug: true } })
      .catch(() => []);
    const activeCodes = new Set(allActiveServices.map((s) => s.providerCode.toLowerCase()));
    const activeSlugs = new Set(allActiveServices.map((s) => (s.slug || "").toLowerCase()).filter(Boolean));
    for (const s of rootSlugs) {
      const parsedCode = parseServiceCodeFromSlug(s);
      if (activeSlugs.has(s.toLowerCase())) continue;
      if (parsedCode && activeCodes.has(parsedCode.toLowerCase())) continue;
      missing.add(`/${s}`);
    }
  }

  if (missing.size === 0) return { html, removed: [] };
  const cleaned = html.replace(linkRe, (full, _q, href: string, inner: string) =>
    missing.has(href.replace(/\/$/, "")) ? inner : full
  );
  return { html: cleaned, removed: [...missing] };
}

export function stripInternalTermsFromTitle(title: string): string {
  return title
    .replace(/piyasada\s+bulunmayan\s+/gi, "")
    .replace(/stok\s+dışı\s+/gi, "")
    .replace(/muadil\s+mıknatıs\w*/gi, "alternatif")
    .replace(/\s{2,}/g, " ")
    .replace(/\s+([:?,])/g, "$1")
    .trim();
}
