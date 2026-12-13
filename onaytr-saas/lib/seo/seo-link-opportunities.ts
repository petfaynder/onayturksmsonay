import { promises as dns } from "node:dns";
import net from "node:net";
import prisma from "@/lib/db";
import { buildServiceSeoSlug, getBrandName, getSiteBaseUrl } from "@/lib/seo-utils";
import { extractJsonFromAiText, runAmuraAI } from "@/lib/ai/amura-ai-engine";
import { getSeoAutopilotConfig, getTrackedCompetitors } from "./seo-data-providers";

const STORE_KEY = "seo.linkOpps";
const MAX_ITEMS = 300;
const SCAN_MIN_INTERVAL_MS = 6 * 86400000;

export const LINK_OPP_STATUSES = [
  "NEW",
  "DRAFTED",
  "CONTACTED",
  "REPLIED",
  "LINK_WON",
  "REJECTED",
  "IGNORED",
] as const;
export type LinkOppStatus = (typeof LINK_OPP_STATUSES)[number];
export type LinkOppKind = "BLOG_OR_MEDIA" | "DIRECTORY";

export interface LinkOppPitch {
  subject: string;
  body: string;
  targetUrl: string;
  angle: string;
  createdAt: string;
}

export interface LinkOpportunity {
  domain: string;
  kind: LinkOppKind;
  score: number;
  status: LinkOppStatus;
  linkedCompetitors: string[];
  sampleUrls: string[];
  sampleTitles: string[];
  sampleAnchors: string[];
  maxRank: number;
  country: string | null;
  contactEmails: string[];
  contactCheckedAt: string | null;
  pitch: LinkOppPitch | null;
  note: string;
  wonUrl: string | null;
  firstSeenAt: string;
  updatedAt: string;
}

export interface LinkOppRun {
  at: string;
  ok: boolean;
  error?: string;
  competitorsScanned: string[];
  rawLinksSeen: number;
  skipped: Record<string, number>;
  newFound: number;
  updated: number;
  drafted: number;
}

interface LinkOppStore {
  items: LinkOpportunity[];
  lastRun: LinkOppRun | null;
}

let storeChain: Promise<unknown> = Promise.resolve();
function withStore<T>(fn: () => Promise<T>): Promise<T> {
  const next = storeChain.then(fn, fn);
  storeChain = next.catch(() => undefined);
  return next;
}

async function loadStore(): Promise<LinkOppStore> {
  try {
    const row = await prisma.siteSetting.findUnique({ where: { key: STORE_KEY } });
    const v = row?.valueJson as Partial<LinkOppStore> | null | undefined;
    return {
      items: Array.isArray(v?.items) ? (v!.items as LinkOpportunity[]) : [],
      lastRun: v?.lastRun ?? null,
    };
  } catch {
    return { items: [], lastRun: null };
  }
}

async function saveStore(store: LinkOppStore): Promise<void> {
  const items = [...store.items]
    .sort((a, b) => b.score - a.score)
    .slice(0, MAX_ITEMS);
  const payload = { items, lastRun: store.lastRun } as unknown as object;
  await prisma.siteSetting.upsert({
    where: { key: STORE_KEY },
    create: { key: STORE_KEY, group: "SEO", valueJson: payload },
    update: { valueJson: payload },
  });
}

export async function getLinkOpportunities(): Promise<{ items: LinkOpportunity[]; lastRun: LinkOppRun | null }> {
  const s = await loadStore();
  return { items: [...s.items].sort((a, b) => b.score - a.score), lastRun: s.lastRun };
}

const SKIP_DOMAINS = [
  "google.com", "youtube.com", "facebook.com", "instagram.com", "twitter.com", "x.com", "tiktok.com",
  "linkedin.com", "pinterest.com", "reddit.com", "quora.com", "tumblr.com", "medium.com", "substack.com",
  "blogspot.com", "wordpress.com", "wixsite.com", "weebly.com", "sites.google.com", "linktr.ee",
  "trendyol.com", "hepsiburada.com", "n11.com", "amazon.com.tr", "bionluk.com", "armut.com",
  "wikipedia.org", "eksisozluk.com", "sikayetvar.com", "archive.org", "web.archive.org", "github.com",
];

const TOXIC_DOMAIN_RE = /(porn|porno|xxx|escort|bahis|casino|kumar|bet365|slot|jackpot|canli-?izle|sikis|\bsex(video|cam|chat)|viagra|replica|hack-?forum|cracked)/i;
const BAD_TLDS = new Set(["ru", "cn", "top", "xyz", "click", "icu", "cyou", "buzz", "gq", "cf", "tk", "ml", "ga"]);
const UGC_PATH_RE = /(\/forum|\/forums|\/yorum|\/comment|\/profil|\/profile|\/uye\b|\/member|\/kullanici|\/user\/|\/guestbook|\/ziyaretci|\/topic|\/thread|\/konu\/|\/index\.php\?topic|\/bbs\/)/i;
const FORUM_HOST_RE = /^(forum|forums|board|bbs|community|topluluk)\./i;
const DIRECTORY_RE = /(dizin|rehber|katalog|directory|firmalar|isletme|işletme|listing)/i;

export function normalizeDomain(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\//, "")
    .replace(/^www\./, "")
    .split("/")[0]
    .split(":")[0];
}

function domainMatches(dom: string, list: string[]): boolean {
  return list.some((d) => dom === d || dom.endsWith(`.${d}`));
}

export function classifySource(
  domain: string,
  url: string,
  tld: string
): { kind: LinkOppKind } | { skip: string } {
  if (domainMatches(domain, SKIP_DOMAINS)) return { skip: "pazaryeri_sosyal_ugc" };
  if (TOXIC_DOMAIN_RE.test(domain)) return { skip: "toksik_komsuluk" };
  if (BAD_TLDS.has(tld.toLowerCase())) return { skip: "riskli_tld" };
  if (FORUM_HOST_RE.test(domain) || UGC_PATH_RE.test(url)) return { skip: "forum_yorum_profil" };
  if (DIRECTORY_RE.test(domain)) return { kind: "DIRECTORY" };
  return { kind: "BLOG_OR_MEDIA" };
}

type Row = Record<string, unknown>;
const str = (v: unknown): string => (typeof v === "string" ? v : "");
const num = (v: unknown): number => (typeof v === "number" && Number.isFinite(v) ? v : 0);

async function dfsBacklinks(
  auth: string,
  payload: Row,
  timeoutMs = 90_000
): Promise<{ ok: true; items: Row[] } | { ok: false; error: string }> {
  try {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), timeoutMs);
    const res = await fetch("https://api.dataforseo.com/v3/backlinks/backlinks/live", {
      method: "POST",
      headers: { Authorization: `Basic ${auth}`, "Content-Type": "application/json" },
      body: JSON.stringify([payload]),
      signal: ctrl.signal,
    });
    clearTimeout(timer);
    if (!res.ok) return { ok: false, error: `HTTP ${res.status}` };
    const json = (await res.json()) as {
      status_code?: number;
      status_message?: string;
      tasks?: Array<{ status_code?: number; status_message?: string; result?: Array<{ items?: Row[] }> }>;
    };
    const task = json.tasks?.[0];
    if (!task || (task.status_code && task.status_code !== 20000)) {
      return {
        ok: false,
        error: `DataForSEO ${task?.status_code ?? json.status_code ?? "?"}: ${task?.status_message || json.status_message || "yanıt yok"}`,
      };
    }
    return { ok: true, items: task.result?.[0]?.items || [] };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : String(err) };
  }
}

function isPrivateIp(ip: string): boolean {
  if (net.isIPv4(ip)) {
    const [a, b] = ip.split(".").map(Number);
    return (
      a === 0 || a === 10 || a === 127 || (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127)
    );
  }
  if (net.isIPv6(ip)) {
    const l = ip.toLowerCase();
    return l === "::1" || l === "::" || l.startsWith("fc") || l.startsWith("fd") || l.startsWith("fe80") || l.startsWith("::ffff:");
  }
  return true;
}

async function isPublicHost(hostname: string): Promise<boolean> {
  if (net.isIP(hostname)) return !isPrivateIp(hostname);
  try {
    const addrs = await dns.lookup(hostname, { all: true });
    return addrs.length > 0 && addrs.every((a) => !isPrivateIp(a.address));
  } catch {
    return false;
  }
}

async function safeFetchText(url: string, timeoutMs = 7000): Promise<string | null> {
  let current = url;
  for (let hop = 0; hop < 3; hop++) {
    let u: URL;
    try {
      u = new URL(current);
    } catch {
      return null;
    }
    if (!/^https?:$/.test(u.protocol) || !(await isPublicHost(u.hostname))) return null;
    try {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), timeoutMs);
      const res = await fetch(u.toString(), {
        redirect: "manual",
        signal: ctrl.signal,
        headers: { "User-Agent": "Mozilla/5.0 (compatible; OnayTR-LinkScout/1.0)", Accept: "text/html" },
      });
      clearTimeout(timer);
      if (res.status >= 300 && res.status < 400) {
        const loc = res.headers.get("location");
        if (!loc) return null;
        current = new URL(loc, u).toString();
        continue;
      }
      if (!res.ok) return null;
      const text = await res.text();
      return text.slice(0, 400_000);
    } catch {
      return null;
    }
  }
  return null;
}

const EMAIL_JUNK_RE = /(\.(png|jpe?g|gif|webp|svg|css|js|ico)$|example\.|sentry|wixpress|domain\.com|email\.com|yourname|noreply|no-reply|donotreply|@2x)/i;
const EMAIL_PREF_RE = /^(info|iletisim|contact|editor|editör|reklam|ads|advertising|pr|hello|merhaba|destek|haber|yayin)/i;

export async function discoverContactEmails(domain: string): Promise<string[]> {
  const found = new Map<string, number>();
  const paths = ["", "/iletisim", "/contact", "/hakkimizda", "/about", "/reklam"];
  for (const p of paths) {
    const html = await safeFetchText(`https://${domain}${p}`);
    if (!html) continue;
    const decoded = html.replace(/&#64;|&commat;|\[at\]|\(at\)/gi, "@").replace(/mailto:/gi, " ");
    for (const m of decoded.match(/[a-z0-9._%+-]+@[a-z0-9-]+(?:\.[a-z0-9-]+)*\.[a-z]{2,}/gi) || []) {
      const email = m.toLowerCase();
      if (EMAIL_JUNK_RE.test(email)) continue;
      const host = email.split("@")[1];
      let pts = 1;
      if (host === domain || host.endsWith(`.${domain}`) || domain.endsWith(`.${host}`)) pts += 3;
      if (EMAIL_PREF_RE.test(email.split("@")[0])) pts += 2;
      found.set(email, (found.get(email) || 0) + pts);
    }
    if (found.size >= 3) break;
  }
  return [...found.entries()].sort((a, b) => b[1] - a[1]).slice(0, 3).map(([e]) => e);
}

async function pitchTargets(): Promise<Array<{ url: string; label: string }>> {
  const baseUrl = (await getSiteBaseUrl()).replace(/\/$/, "");
  const [posts, services] = await Promise.all([
    prisma.blogPost
      .findMany({
        where: { status: "PUBLISHED" },
        orderBy: [{ isPillarPage: "desc" }, { viewCount: "desc" }],
        select: { slug: true, title: true },
        take: 6,
      })
      .catch(() => []),
    prisma.service
      .findMany({
        where: { isActive: true },
        orderBy: { sortOrder: "asc" },
        select: { providerCode: true, slug: true, name: true },
        take: 4,
      })
      .catch(() => []),
  ]);
  return [
    ...posts.map((p) => ({ url: `${baseUrl}/blog/${p.slug}`, label: `Blog rehberi: ${p.title}` })),
    ...services.map((s) => ({
      url: `${baseUrl}/${buildServiceSeoSlug(s.providerCode, s.slug)}`,
      label: `Servis sayfası: ${s.name} SMS Doğrulama`,
    })),
    { url: `${baseUrl}/api-docs`, label: "Geliştirici & QA SMS Otomasyon API Dokümantasyonu" },
    { url: baseUrl, label: "Ana sayfa" },
  ];
}

export async function draftPitch(opp: LinkOpportunity): Promise<LinkOppPitch | { error: string }> {
  const [targets, brandName, baseUrl] = await Promise.all([pitchTargets(), getBrandName(), getSiteBaseUrl()]);
  const list = targets.map((t, i) => `${i}: ${t.label}`).join("\n");
  const ctx = opp.sampleTitles.slice(0, 2).join(" | ") || "(başlık bilinmiyor)";
  const ai = await runAmuraAI({
    playbookKey: "pr_outreach_writer",
    expectJson: true,
    temperature: 0.4,
    maxTokens: 1400,
    userPrompt: `Bir dijital gizlilik, KVKK uyumlu sanal numara ve yazılım QA SMS doğrulama SaaS platformu (${brandName}, ${baseUrl}) adına, "${opp.domain}" sitesinin editörüne gönderilecek KISA, SAMİMİ ve DÜRÜST bir içerik iş birliği e-postası yaz.

BİLGİ (yalnızca bunlara dayan, başka hiçbir şey uydurma):
- Hedef sitedeki ilgili sayfa başlığı: ${ctx}
- Site türü: ${opp.kind === "DIRECTORY" ? "dizin/rehber" : "teknoloji/yazılım/dijital pazarlama blogu"}

${brandName} TARAFINDA ÖNERİLEBİLECEK SAYFALAR (numara seç):
${list}

KURALLAR:
1. 90-130 kelime, düz metin, Türkçe, emoji yok. Yasa dışı/spam ifade, "%100 garanti" yok.
2. Para, takas veya karşılıklı link teklif ETME. Tek net rica: "okuyucularınıza faydalı bulursanız ilgili yazınızda bu teknik rehbere yer verebilir misiniz?" ya da "dijital gizlilik / QA test otomasyonu üzerine özgün konuk yazı gönderebilir miyiz?".
3. Sitenin içeriğini okumuş gibi davranma; sadece yukarıdaki başlığa atıf yapabilirsin.
4. Seçtiğin sayfanın neden okuyucuya faydalı olduğunu tek cümleyle açıkla (ör. kişisel sim kartı spam'den koruma, WhatsApp Business kurulumu veya SMS gelmeme iade güvencesi).
5. Son cümle: istemezlerse tekrar yazmayacağımızı belirt. İmza: "İçerik Ekibi, ${brandName}".
6. subject en fazla 65 karakter, tıklama tuzağı yok.

SADECE JSON:
{"subject":"...","body":"...","targetIndex":0,"angle":"Bu e-postayı neden bu açıyla yazdım (1 cümle, kullanıcıya not)"}`,
  });
  if (!ai.ok) return { error: ai.error || "Taslak üretilemedi." };
  const parsed = extractJsonFromAiText<{ subject?: string; body?: string; targetIndex?: number; angle?: string }>(ai.text);
  if (!parsed?.subject || !parsed?.body || parsed.body.trim().split(/\s+/).length < 35) {
    return { error: "Taslak JSON'u ayrıştırılamadı veya çok kısa." };
  }
  const idx =
    Number.isInteger(parsed.targetIndex) && parsed.targetIndex! >= 0 && parsed.targetIndex! < targets.length
      ? parsed.targetIndex!
      : targets.length - 1;
  return {
    subject: parsed.subject.trim().slice(0, 90),
    body: parsed.body.trim().slice(0, 2500),
    targetUrl: targets[idx].url,
    angle: (parsed.angle || "").slice(0, 300),
    createdAt: new Date().toISOString(),
  };
}

function scoreOpp(o: Pick<LinkOpportunity, "linkedCompetitors" | "maxRank" | "country" | "kind" | "contactEmails">): number {
  let s = o.linkedCompetitors.length * 25;
  s += Math.min(25, o.maxRank / 40);
  if ((o.country || "").toUpperCase() === "TR") s += 10;
  if (o.kind === "DIRECTORY") s -= 5;
  if (o.contactEmails.length > 0) s += 10;
  return Math.max(0, Math.min(100, Math.round(s)));
}

const FREE_DISCOVERY_QUERIES = [
  "teknoloji blogu konuk yazar iletişim türkiye",
  "siber güvenlik dijital gizlilik blog iletişim",
  "dijital pazarlama sosyal medya yönetimi blog iletişim",
  "yazılım geliştirici saas araçları blog iletişim",
  "e-ticaret girişimcilik rehberi blog iletişim",
];

function extractDdgUrl(rawHref: string): string | null {
  try {
    const cleaned = rawHref.replace(/&amp;/g, "&");
    if (cleaned.includes("uddg=")) {
      const m = cleaned.match(/[?&]uddg=([^&]+)/);
      if (m?.[1]) return decodeURIComponent(m[1]);
    }
    if (/^https?:\/\//i.test(cleaned)) return cleaned;
  } catch {
    // ignore
  }
  return null;
}

async function discoverFreeTurkishEditorialLeads(): Promise<
  Array<{ domain: string; url: string; title: string; query: string }>
> {
  const results: Array<{ domain: string; url: string; title: string; query: string }> = [];
  const seen = new Set<string>();

  for (const query of FREE_DISCOVERY_QUERIES) {
    try {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 9000);
      const res = await fetch(`https://html.duckduckgo.com/html/?q=${encodeURIComponent(query)}&kl=tr-tr`, {
        signal: ctrl.signal,
        headers: {
          "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36",
          "Accept-Language": "tr-TR,tr;q=0.9",
        },
      });
      clearTimeout(timer);
      if (res.ok) {
        const html = await res.text();
        const matches = html.matchAll(/<a[^>]+class="result__a"[^>]+href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/gi);
        for (const m of matches) {
          const url = extractDdgUrl(m[1]);
          if (!url || !/^https?:\/\//i.test(url)) continue;
          let host = "";
          try {
            host = normalizeDomain(new URL(url).hostname);
          } catch {
            continue;
          }
          if (!host || seen.has(host)) continue;
          seen.add(host);
          const title = m[2].replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim().slice(0, 140);
          results.push({ domain: host, url, title, query });
        }
      }
    } catch {
      // continue
    }

    if (results.length < 10) {
      try {
        const ctrl = new AbortController();
        const timer = setTimeout(() => ctrl.abort(), 8000);
        const res = await fetch(
          `https://www.bing.com/search?q=${encodeURIComponent(query)}&format=rss&setlang=tr-TR&cc=TR`,
          {
            signal: ctrl.signal,
            headers: { "User-Agent": "Mozilla/5.0 (compatible; OnayTR-LinkScout/1.0)" },
          }
        );
        clearTimeout(timer);
        if (res.ok) {
          const xml = await res.text();
          for (const item of (xml.match(/<item\b[\s\S]*?<\/item>/gi) || []).slice(0, 8)) {
            const link = (item.match(/<link>([^<]+)<\/link>/i)?.[1] || "").trim();
            const title = (item.match(/<title>(?:<!\[CDATA\[)?([\s\S]*?)(?:\]\]>)?<\/title>/i)?.[1] || "")
              .replace(/<[^>]+>/g, "")
              .trim()
              .slice(0, 140);
            if (!/^https?:\/\//i.test(link)) continue;
            let host = "";
            try {
              host = normalizeDomain(new URL(link).hostname);
            } catch {
              continue;
            }
            if (!host || seen.has(host)) continue;
            seen.add(host);
            results.push({ domain: host, url: link, title, query });
          }
        }
      } catch {
        // ignore
      }
    }
  }

  return results;
}

export async function runLinkOpportunityScan(opts?: {
  force?: boolean;
  draftTop?: number;
}): Promise<{ ok: boolean; skipped?: boolean; reason?: string; error?: string; run?: LinkOppRun }> {
  const [cfg, baseUrl] = await Promise.all([getSeoAutopilotConfig(), getSiteBaseUrl()]);
  const ownDomain = normalizeDomain(baseUrl);
  const before = await loadStore();
  if (!opts?.force && before.lastRun?.ok && Date.now() - new Date(before.lastRun.at).getTime() < SCAN_MIN_INTERVAL_MS) {
    return { ok: true, skipped: true, reason: "Son taramadan bu yana 6 gün geçmedi." };
  }

  const competitors = (await getTrackedCompetitors())
    .map((c) => normalizeDomain(c.domain))
    .filter((d) => d && d !== ownDomain)
    .slice(0, 5);

  const skipped: Record<string, number> = {};
  const bump = (k: string) => (skipped[k] = (skipped[k] || 0) + 1);

  type Agg = {
    competitors: Set<string>;
    urls: string[];
    titles: string[];
    anchors: string[];
    maxRank: number;
    country: string | null;
    tld: string;
    kind: LinkOppKind;
  };
  const agg = new Map<string, Agg>();
  let raw = 0;
  const scanned: string[] = [];
  let lastErr = "";
  let ownDomains = new Set<string>();
  let usedFreeFallback = false;

  if (cfg.dataForSeoLogin && cfg.dataForSeoPassword) {
    const auth = Buffer.from(`${cfg.dataForSeoLogin}:${cfg.dataForSeoPassword}`).toString("base64");
    const own = await dfsBacklinks(auth, { target: ownDomain, mode: "one_per_domain", limit: 1000, backlinks_status_type: "live" });
    if (own.ok) {
      ownDomains = new Set(own.items.map((i) => normalizeDomain(str(i.domain_from))));
      for (const comp of competitors) {
        const r = await dfsBacklinks(auth, {
          target: comp,
          mode: "one_per_domain",
          limit: 100,
          order_by: ["rank,desc"],
          filters: ["dofollow", "=", true],
          backlinks_status_type: "live",
        });
        if (!r.ok) {
          lastErr = r.error;
          continue;
        }
        scanned.push(comp);
        for (const it of r.items) {
          raw++;
          const dom = normalizeDomain(str(it.domain_from));
          const url = str(it.url_from);
          if (!dom || !url) continue;
          if (dom === ownDomain || ownDomains.has(dom)) {
            bump("zaten_link_var");
            continue;
          }
          if (competitors.includes(dom)) {
            bump("rakibin_kendisi");
            continue;
          }
          if (num(it.backlink_spam_score) >= 50) {
            bump("spam_skoru_yuksek");
            continue;
          }
          const cls = classifySource(dom, url, str(it.tld_from));
          if ("skip" in cls) {
            bump(cls.skip);
            continue;
          }
          const a = agg.get(dom) || {
            competitors: new Set<string>(),
            urls: [],
            titles: [],
            anchors: [],
            maxRank: 0,
            country: null,
            tld: str(it.tld_from),
            kind: cls.kind,
          };
          a.competitors.add(comp);
          if (a.urls.length < 3 && !a.urls.includes(url)) a.urls.push(url);
          const title = str(it.page_from_title).slice(0, 140);
          if (title && a.titles.length < 3 && !a.titles.includes(title)) a.titles.push(title);
          const anchor = str(it.anchor).slice(0, 80);
          if (anchor && a.anchors.length < 3 && !a.anchors.includes(anchor)) a.anchors.push(anchor);
          a.maxRank = Math.max(a.maxRank, num(it.domain_from_rank) || num(it.rank));
          a.country = a.country || str(it.domain_from_country) || null;
          agg.set(dom, a);
        }
      }
    } else {
      lastErr = own.error;
    }
  } else {
    lastErr = "DataForSEO bilgileri tanımlı değil";
  }

  if (scanned.length === 0) {
    const freeLeads = await discoverFreeTurkishEditorialLeads();
    usedFreeFallback = true;
    for (const lead of freeLeads) {
      raw++;
      if (lead.domain === ownDomain || ownDomains.has(lead.domain)) {
        bump("zaten_link_var");
        continue;
      }
      if (competitors.includes(lead.domain)) {
        bump("rakibin_kendisi");
        continue;
      }
      const tld = lead.domain.split(".").pop() || "";
      const cls = classifySource(lead.domain, lead.url, tld);
      if ("skip" in cls) {
        bump(cls.skip);
        continue;
      }
      const a = agg.get(lead.domain) || {
        competitors: new Set<string>(),
        urls: [],
        titles: [],
        anchors: [],
        maxRank: 240,
        country: "TR",
        tld,
        kind: cls.kind,
      };
      a.competitors.add("ücretsiz-tr-keşif");
      if (a.urls.length < 3 && !a.urls.includes(lead.url)) a.urls.push(lead.url);
      if (lead.title && a.titles.length < 3 && !a.titles.includes(lead.title)) a.titles.push(lead.title);
      agg.set(lead.domain, a);
    }
    if (agg.size > 0) {
      scanned.push("ücretsiz-tr-web-keşif");
    }
  }

  if (scanned.length === 0) {
    const error = lastErr || "Hiçbir kaynak/rakip için link fırsatı bulunamadı.";
    const run: LinkOppRun = {
      at: new Date().toISOString(),
      ok: false,
      error,
      competitorsScanned: [],
      rawLinksSeen: raw,
      skipped,
      newFound: 0,
      updated: 0,
      drafted: 0,
    };
    await withStore(async () => {
      const s = await loadStore();
      s.lastRun = run;
      await saveStore(s);
    });
    return { ok: false, error, run };
  }

  const nowIso = new Date().toISOString();
  let newFound = 0;
  let updated = 0;
  const merged = await withStore(async () => {
    const s = await loadStore();
    const byDomain = new Map(s.items.map((i) => [i.domain, i]));
    for (const [dom, a] of agg) {
      const prev = byDomain.get(dom);
      const comps = [...new Set([...(prev?.linkedCompetitors || []), ...a.competitors])];
      const item: LinkOpportunity = {
        domain: dom,
        kind: a.kind,
        status: prev?.status || "NEW",
        linkedCompetitors: comps,
        sampleUrls: a.urls,
        sampleTitles: a.titles,
        sampleAnchors: a.anchors,
        maxRank: Math.max(prev?.maxRank || 0, a.maxRank),
        country: a.country || prev?.country || null,
        contactEmails: prev?.contactEmails || [],
        contactCheckedAt: prev?.contactCheckedAt || null,
        pitch: prev?.pitch || null,
        note: prev?.note || "",
        wonUrl: prev?.wonUrl || null,
        firstSeenAt: prev?.firstSeenAt || nowIso,
        updatedAt: nowIso,
        score: 0,
      };
      item.score = scoreOpp(item);
      if (prev) updated++;
      else newFound++;
      byDomain.set(dom, item);
    }
    for (const [dom, it] of byDomain) {
      if (ownDomains.has(dom) && it.status !== "LINK_WON") {
        it.status = "LINK_WON";
        it.updatedAt = nowIso;
      }
    }
    s.items = [...byDomain.values()];
    await saveStore(s);
    return s;
  });

  const draftTop = Math.min(8, Math.max(0, opts?.draftTop ?? 5));
  const candidates = merged.items
    .filter((i) => i.status === "NEW" && !i.pitch && i.score >= 25)
    .sort((a, b) => b.score - a.score)
    .slice(0, draftTop);

  let drafted = 0;
  for (const c of candidates) {
    const emails = await discoverContactEmails(c.domain);
    const base: LinkOpportunity = { ...c, contactEmails: emails, contactCheckedAt: new Date().toISOString() };
    const pitch = await draftPitch(base);
    await withStore(async () => {
      const s = await loadStore();
      const cur = s.items.find((i) => i.domain === c.domain);
      if (!cur) return;
      cur.contactEmails = emails;
      cur.contactCheckedAt = base.contactCheckedAt;
      if (!("error" in pitch)) {
        cur.pitch = pitch;
        if (cur.status === "NEW") cur.status = "DRAFTED";
        drafted++;
      }
      cur.score = scoreOpp(cur);
      cur.updatedAt = new Date().toISOString();
      await saveStore(s);
    });
  }

  const run: LinkOppRun = {
    at: new Date().toISOString(),
    ok: true,
    competitorsScanned: scanned,
    rawLinksSeen: raw,
    skipped,
    newFound,
    updated,
    drafted,
    ...(usedFreeFallback
      ? { error: `DataForSEO Backlinks kapalı olduğu için ücretsiz Türkçe teknoloji/gizlilik blog keşfi kullanıldı (${lastErr}).` }
      : scanned.length < competitors.length
        ? { error: `Bazı rakipler okunamadı: ${lastErr}` }
        : {}),
  };
  await withStore(async () => {
    const s = await loadStore();
    s.lastRun = run;
    await saveStore(s);
  });
  return { ok: true, run };
}

export async function updateLinkOpportunity(
  domain: string,
  patch: { status?: string; note?: string; wonUrl?: string | null; contactEmails?: string[] }
): Promise<{ ok: boolean; item?: LinkOpportunity; error?: string }> {
  const dom = normalizeDomain(domain);
  return withStore(async () => {
    const s = await loadStore();
    const it = s.items.find((i) => i.domain === dom);
    if (!it) return { ok: false, error: "Fırsat bulunamadı." };
    if (patch.status !== undefined) {
      if (!(LINK_OPP_STATUSES as readonly string[]).includes(patch.status)) return { ok: false, error: "Geçersiz durum." };
      it.status = patch.status as LinkOppStatus;
    }
    if (patch.note !== undefined) it.note = patch.note.slice(0, 1000);
    if (patch.wonUrl !== undefined) it.wonUrl = patch.wonUrl ? patch.wonUrl.slice(0, 480) : null;
    if (patch.contactEmails) {
      it.contactEmails = patch.contactEmails
        .map((e) => e.trim().toLowerCase())
        .filter((e) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e))
        .slice(0, 5);
      it.score = scoreOpp(it);
    }
    it.updatedAt = new Date().toISOString();
    await saveStore(s);
    return { ok: true, item: it };
  });
}

export async function regenerateLinkOpportunityPitch(
  domain: string,
  refreshContacts = true
): Promise<{ ok: boolean; item?: LinkOpportunity; error?: string }> {
  const dom = normalizeDomain(domain);
  const store = await loadStore();
  const cur = store.items.find((i) => i.domain === dom);
  if (!cur) return { ok: false, error: "Fırsat bulunamadı." };
  const emails = refreshContacts ? await discoverContactEmails(dom) : cur.contactEmails;
  const pitch = await draftPitch({ ...cur, contactEmails: emails });
  if ("error" in pitch) return { ok: false, error: pitch.error };
  return withStore(async () => {
    const s = await loadStore();
    const it = s.items.find((i) => i.domain === dom);
    if (!it) return { ok: false, error: "Fırsat bulunamadı." };
    it.contactEmails = emails.length ? emails : it.contactEmails;
    it.contactCheckedAt = new Date().toISOString();
    it.pitch = pitch;
    if (it.status === "NEW") it.status = "DRAFTED";
    it.score = scoreOpp(it);
    it.updatedAt = new Date().toISOString();
    await saveStore(s);
    return { ok: true, item: it };
  });
}
