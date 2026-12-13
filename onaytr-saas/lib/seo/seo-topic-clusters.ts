import type { SeoKeywordTarget } from "@prisma/client";
import prisma from "@/lib/db";
import { invalidateServerCache } from "@/lib/seo-utils";
import { isCommerciallyRelevantKeyword } from "./seo-data-providers";
import { countWords, isThirdPartyRetailerKeyword } from "./seo-content-quality";

const STORE_KEY = "seo.topicClusters";
const FOCUS_CLUSTERS = 10;
const MAX_SUPPORTS_PER_CLUSTER = 8;

interface TaxonomyEntry {
  key: string;
  label: string;
  re: RegExp;
  catHint: string;
  serviceCode: string;
  noun: string;
  angles: string[];
}

const COMMON_ANGLES = [
  "sms onay kodu gelmiyor çözümü",
  "numarasız ikinci hesap açma rehberi",
  "sanal numara fiyatları ve ülke seçimi",
  "tek kullanımlık mı kiralık numara mı",
  "hesap kapanmaması için güvenlik ayarları",
];

const TAXONOMY: TaxonomyEntry[] = [
  { key: "whatsapp", label: "WhatsApp & WhatsApp Business Onay", re: /whatsapp|wp\b/, catHint: "whatsapp", serviceCode: "whatsapp", noun: "whatsapp", angles: [...COMMON_ANGLES, "whatsapp business yabancı numara ile kurma", "beni ara doğrulama kodu alma"] },
  { key: "telegram", label: "Telegram Sanal Numara & Gizlilik", re: /telegram/, catHint: "telegram", serviceCode: "telegram", noun: "telegram", angles: [...COMMON_ANGLES, "numara gizleme ve anonim hesap", "çoklu hesap ekleme"] },
  { key: "yapay-zeka", label: "ChatGPT, OpenAI & Claude AI Doğrulama", re: /openai|chatgpt|claude|gemini|yapay zeka|perplexity/, catHint: "yapay-zeka", serviceCode: "openai", noun: "chatgpt ve claude", angles: ["telefon doğrulama nasıl geçilir", "yurt dışı sanal numara ile kayıt", "api hesabı sms onay rehberi", "kod gelmiyor çözümü"] },
  { key: "google", label: "Google, Gmail & YouTube Hesap Onayı", re: /google|gmail|youtube/, catHint: "google", serviceCode: "google", noun: "gmail ve google", angles: [...COMMON_ANGLES, "telefon numarası vermeden gmail açma", "youtube kanal doğrulama"] },
  { key: "instagram", label: "Instagram & Threads SMS Doğrulama", re: /instagram|threads/, catHint: "sosyal-medya", serviceCode: "instagram", noun: "instagram", angles: [...COMMON_ANGLES, "telefon doğrulama hatası çözümü", "işletme hesabı güvenlik doğrulaması"] },
  { key: "tiktok", label: "TikTok & Sosyal Medya Global Hesap", re: /tiktok|twitter|x\.com|facebook|snapchat/, catHint: "sosyal-medya", serviceCode: "tiktok", noun: "tiktok", angles: ["abd ve ingiltere numarası ile global hesap açma", ...COMMON_ANGLES] },
  { key: "discord", label: "Discord & Oyun Platformları Onayı", re: /discord|steam|blizzard|riot|twitch/, catHint: "rehberler", serviceCode: "discord", noun: "discord", angles: ["telefon doğrulama zorunluluğu çözümü", "numara başka hesapta kullanılıyor hatası", ...COMMON_ANGLES] },
  { key: "tinder", label: "Tinder & Arkadaşlık Uygulamaları Gizlilik", re: /tinder|bumble|badoo|azar/, catHint: "guvenlik", serviceCode: "tinder", noun: "tinder", angles: ["kendi numaranı vermeden gizli hesap açma", "sms doğrulama kodu alma", "yeni numara ile hesap sıfırlama"] },
  { key: "kiralama", label: "Süreli Sanal Numara Kiralama (+44 / +1)", re: /kirala|rent|uzun sureli|haftalik|aylik|ingiltere|\+44|abd|\+1|almanya|hollanda/, catHint: "kiralama", serviceCode: "whatsapp", noun: "sanal numara kiralama", angles: ["nedir ve tek kullanımlıktan farkı", "ingiltere +44 numara kiralama rehberi", "abd +1 sanal numara alma", "birden fazla sms alma yöntemleri"] },
  { key: "api-otomasyon", label: "Geliştirici & Bayi (Reseller) SMS API", re: /api|bayi|reseller|webhook|otomasyon|yazilim test|qa test/, catHint: "saas-api", serviceCode: "whatsapp", noun: "sms onay api", angles: ["yazılım ve qa testlerinde sanal numara otomasyonu", "webhook ile anlık sms kodu çekme", "bayi indirimleri ve toplu doğrulama mimarisi"] },
];

const GENERAL_KEY = "genel";

export function foldTr(s: string): string {
  return s
    .toLocaleLowerCase("tr-TR")
    .replace(/ç/g, "c")
    .replace(/ğ/g, "g")
    .replace(/ı/g, "i")
    .replace(/ö/g, "o")
    .replace(/ş/g, "s")
    .replace(/ü/g, "u")
    .replace(/â/g, "a")
    .replace(/î/g, "i")
    .replace(/û/g, "u");
}

export function classifyTopic(text: string): string {
  const f = foldTr(text);
  for (const t of TAXONOMY) if (t.re.test(f)) return t.key;
  return GENERAL_KEY;
}

export function taxonomyOf(key: string): TaxonomyEntry | undefined {
  return TAXONOMY.find((t) => t.key === key);
}

const STOP = new Set(["icin", "ile", "ve", "mi", "mu", "mı", "bir", "en", "iyi", "nedir", "nasil", "hangisi", "ne", "gibi", "alma", "onay"]);
function tokenSet(text: string): Set<string> {
  return new Set(
    foldTr(text)
      .split(/[^a-z0-9]+/)
      .filter((t) => t.length >= 3 && !STOP.has(t))
      .map((t) => t.slice(0, 5))
  );
}

export function isNearDuplicateTopic(a: string, b: string, threshold = 0.6): boolean {
  const A = tokenSet(a);
  const B = tokenSet(b);
  if (A.size === 0 || B.size === 0) return false;
  let inter = 0;
  for (const t of A) if (B.has(t)) inter++;
  if (inter / (A.size + B.size - inter) >= threshold) return true;
  return A.size >= 2 && inter / A.size >= 0.99 && threshold <= 0.6;
}

interface ClusterStore {
  pillars: Record<string, string>;
  updatedAt?: string;
}

async function loadStore(): Promise<ClusterStore> {
  try {
    const row = await prisma.siteSetting.findUnique({ where: { key: STORE_KEY } });
    const v = row?.valueJson as Partial<ClusterStore> | null | undefined;
    return { pillars: v?.pillars && typeof v.pillars === "object" ? { ...v.pillars } : {}, updatedAt: v?.updatedAt };
  } catch {
    return { pillars: {} };
  }
}

async function saveStore(store: ClusterStore): Promise<void> {
  const payload = { ...store, updatedAt: new Date().toISOString() } as unknown as object;
  await prisma.siteSetting.upsert({
    where: { key: STORE_KEY },
    create: { key: STORE_KEY, group: "SEO", valueJson: payload },
    update: { valueJson: payload },
  });
}

export interface ClusterPost {
  id: string;
  slug: string;
  title: string;
  focusKeyword: string | null;
  words: number;
}

export interface ClusterInfo {
  key: string;
  label: string;
  totalVolume: number;
  keywordCount: number;
  headKeyword: string | null;
  headVolume: number;
  impressions28d: number;
  pillar: ClusterPost | null;
  supports: ClusterPost[];
  isFocus: boolean;
}

export async function buildClusterPlan(): Promise<{ clusters: ClusterInfo[]; store: ClusterStore; posts: Array<ClusterPost & { cluster: string }> }> {
  const [keywords, blogs, store] = await Promise.all([
    prisma.seoKeywordTarget.findMany({
      where: { status: "ACTIVE" },
      select: { keyword: true, monthlySearchVolume: true, impressions28d: true },
      take: 600,
    }),
    prisma.blogPost.findMany({
      where: { status: "PUBLISHED" },
      select: { id: true, slug: true, title: true, focusKeyword: true, contentHtml: true },
      orderBy: { publishedAt: "asc" },
    }),
    loadStore(),
  ]);

  const posts = blogs.map((b) => ({
    id: b.id,
    slug: b.slug,
    title: b.title,
    focusKeyword: b.focusKeyword,
    words: countWords(b.contentHtml),
    cluster: classifyTopic(`${b.focusKeyword || ""} ${b.title}`),
  }));

  const byCluster = new Map<string, ClusterInfo>();
  const ensure = (key: string): ClusterInfo => {
    let c = byCluster.get(key);
    if (!c) {
      c = {
        key,
        label: taxonomyOf(key)?.label || "Genel SMS Onay Rehberleri",
        totalVolume: 0,
        keywordCount: 0,
        headKeyword: null,
        headVolume: -1,
        impressions28d: 0,
        pillar: null,
        supports: [],
        isFocus: false,
      };
      byCluster.set(key, c);
    }
    return c;
  };

  for (const t of TAXONOMY) {
    ensure(t.key);
  }

  const headEff = new Map<string, number>();
  for (const k of keywords) {
    if (isThirdPartyRetailerKeyword(k.keyword) || !isCommerciallyRelevantKeyword(k.keyword)) continue;
    const key = classifyTopic(k.keyword);
    const c = ensure(key);
    c.totalVolume += k.monthlySearchVolume || 0;
    c.keywordCount++;
    c.impressions28d += k.impressions28d || 0;
    const eff = (k.monthlySearchVolume || 0) * (k.keyword.includes(" ") ? 1 : 0.85);
    if (eff > (headEff.get(key) ?? -1)) {
      headEff.set(key, eff);
      c.headVolume = k.monthlySearchVolume || 0;
      c.headKeyword = k.keyword;
    }
  }

  let storeDirty = false;
  const postById = new Map(posts.map((p) => [p.id, p]));
  for (const key of new Set([...byCluster.keys(), ...posts.map((p) => p.cluster)])) {
    const c = ensure(key);
    const inCluster = posts.filter((p) => p.cluster === key);
    let pillar = store.pillars[key] ? postById.get(store.pillars[key]) : undefined;
    if (!pillar && key !== GENERAL_KEY && inCluster.length > 0) {
      pillar = [...inCluster].sort((a, b) => b.words - a.words)[0];
      store.pillars[key] = pillar.id;
      storeDirty = true;
    }
    if (pillar) {
      c.pillar = { id: pillar.id, slug: pillar.slug, title: pillar.title, focusKeyword: pillar.focusKeyword, words: pillar.words };
      c.supports = inCluster.filter((p) => p.id !== pillar!.id).map(({ cluster: _c, ...rest }) => rest);
    } else {
      c.supports = inCluster.map(({ cluster: _c, ...rest }) => rest);
    }
  }
  if (storeDirty) await saveStore(store).catch(() => {});

  const clusters = [...byCluster.values()]
    .filter((c) => c.key !== GENERAL_KEY || c.keywordCount > 0)
    .sort((a, b) => b.totalVolume - a.totalVolume);
  for (const c of clusters.filter((x) => x.key !== GENERAL_KEY).slice(0, FOCUS_CLUSTERS)) c.isFocus = true;
  return { clusters, store, posts };
}

export interface DailyBlogPlan {
  clusterKey: string;
  clusterLabel: string;
  catHint: string;
  serviceCode: string;
  mode: "PILLAR" | "SUPPORT";
  pillar: ClusterPost | null;
  siblings: ClusterPost[];
  candidates: SeoKeywordTarget[];
  reason: string;
}

async function ensureKeywordRow(keyword: string, clusterKey: string): Promise<SeoKeywordTarget | null> {
  try {
    const existing = await prisma.seoKeywordTarget.findUnique({ where: { keyword } });
    if (existing) return existing;
    return await prisma.seoKeywordTarget.create({
      data: {
        keyword,
        normalizedKeyword: keyword.toLocaleLowerCase("tr-TR"),
        clusterName: clusterKey,
        tier: 3,
        sourceTrack: "AI_PROMPT_DERIVED",
        intentType: "INFORMATIONAL",
        serpPreferredType: "BLOG",
        status: "ACTIVE",
        opportunityScore: 55,
        monthlySearchVolume: 180,
        notes: "Konu kümesi rehber yazısı için üretilen açı kelimesi",
      },
    });
  } catch {
    return null;
  }
}

export async function planDailyBlog(): Promise<DailyBlogPlan | null> {
  const { clusters, posts } = await buildClusterPlan();
  const focus = clusters.filter((c) => c.isFocus);
  if (focus.length === 0) return null;

  const usedTexts = posts.flatMap((p) => [p.focusKeyword || "", p.title]).filter(Boolean);
  const lastPost = await prisma.blogPost.findFirst({
    where: { status: "PUBLISHED" },
    orderBy: { publishedAt: "desc" },
    select: { focusKeyword: true, title: true },
  });
  const lastCluster = lastPost ? classifyTopic(`${lastPost.focusKeyword || ""} ${lastPost.title}`) : null;
  const totalFocusVol = Math.max(1, focus.reduce((s, c) => s + Math.max(100, c.totalVolume), 0));
  const now = new Date();

  const cooling = new Set(
    (
      await prisma.seoKeywordTarget.findMany({
        where: { urlCooldownUntil: { gt: now } },
        select: { keyword: true },
        take: 500,
      })
    ).map((k) => k.keyword)
  );

  const scored = focus
    .map((c) => {
      const share = Math.pow(Math.max(100, c.totalVolume) / totalFocusVol, 0.6);
      const need = c.pillar ? 1 / (c.supports.length + 1) : 3;
      let score = share * need;
      if (c.key === lastCluster) score *= 0.2;
      if (c.supports.length >= MAX_SUPPORTS_PER_CLUSTER) score *= 0.05;
      return { c, score };
    })
    .sort((a, b) => b.score - a.score);

  for (const { c } of scored) {
    const tax = taxonomyOf(c.key);
    if (!tax) continue;
    const used = [...usedTexts];

    if (!c.pillar) {
      const head = c.headKeyword || `${tax.noun} sanal numara ve sms onay rehberi`;
      if (cooling.has(head)) continue;
      const row = await ensureKeywordRow(head, c.key);
      if (!row) continue;
      return {
        clusterKey: c.key,
        clusterLabel: c.label,
        catHint: tax.catHint,
        serviceCode: tax.serviceCode,
        mode: "PILLAR",
        pillar: null,
        siblings: [],
        candidates: [row],
        reason: `"${c.label}" kümesinin ana rehberi (pillar) henüz yok; hedef kelime "${head}".`,
      };
    }

    const pillarTexts = [c.pillar.focusKeyword || "", c.pillar.title].filter(Boolean);
    const others = used.filter((u) => !pillarTexts.includes(u));
    const covered = (kw: string, thr = 0.6) =>
      others.some((u) => isNearDuplicateTopic(kw, u, thr)) || pillarTexts.some((p) => isNearDuplicateTopic(kw, p, 0.99));
    const rows = await prisma.seoKeywordTarget.findMany({
      where: { status: "ACTIVE" },
      orderBy: [{ monthlySearchVolume: "desc" }],
      take: 600,
    });
    const real = rows
      .filter((k) => classifyTopic(k.keyword) === c.key)
      .filter((k) => !cooling.has(k.keyword) && !isThirdPartyRetailerKeyword(k.keyword) && isCommerciallyRelevantKeyword(k.keyword))
      .filter((k) => !covered(k.keyword))
      .filter((k) => k.keyword !== c.headKeyword || !c.pillar)
      .sort((a, b) => {
        const bias = (k: SeoKeywordTarget) => (k.serpPreferredType === "BLOG" || k.intentType === "INFORMATIONAL" ? 5000 : 0);
        return bias(b) + b.monthlySearchVolume - (bias(a) + a.monthlySearchVolume);
      })
      .slice(0, 3);

    const candidates: SeoKeywordTarget[] = [...real];
    if (candidates.length < 2) {
      for (const angle of tax.angles) {
        const kw = `${tax.noun} ${angle}`;
        if (covered(kw, 0.5) || cooling.has(kw)) continue;
        const row = await ensureKeywordRow(kw, c.key);
        if (row && !candidates.some((x) => x.id === row.id)) candidates.push(row);
        if (candidates.length >= 3) break;
      }
    }
    if (candidates.length === 0) continue;

    return {
      clusterKey: c.key,
      clusterLabel: c.label,
      catHint: tax.catHint,
      serviceCode: tax.serviceCode,
      mode: "SUPPORT",
      pillar: c.pillar,
      siblings: c.supports.slice(-3),
      candidates,
      reason: `"${c.label}" kümesinde ${c.supports.length} destek yazısı var; pillar: "${c.pillar.title}".`,
    };
  }
  return null;
}

const RELATED_START = "<!--cluster-links-->";
const RELATED_END = "<!--/cluster-links-->";
const PILLAR_START = "<!--cluster-pillar-->";
const PILLAR_END = "<!--/cluster-pillar-->";

function escHtml(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/'/g, "&#39;");
}

function replaceBlock(html: string, start: string, end: string, block: string): string {
  const i = html.indexOf(start);
  const j = html.indexOf(end);
  if (i !== -1 && j > i) return `${html.slice(0, i)}${block}${html.slice(j + end.length)}`;
  return `${html}\n${block}`;
}

export async function refreshClusterLinks(): Promise<{ pillarsUpdated: number; supportsUpdated: number }> {
  const { clusters } = await buildClusterPlan();
  let pillarsUpdated = 0;
  let supportsUpdated = 0;
  for (const c of clusters) {
    if (!c.pillar || c.supports.length === 0) continue;

    const list = c.supports
      .slice(-12)
      .map((s) => `<li><a href='/blog/${s.slug}'>${escHtml(s.title)}</a></li>`)
      .join("");
    const block = `${RELATED_START}<section class='cluster-related'><h2>${escHtml(c.label)} Hakkında İlgili Rehberler</h2><ul>${list}</ul></section>${RELATED_END}`;
    const pillarRow = await prisma.blogPost.findUnique({ where: { id: c.pillar.id }, select: { id: true, contentHtml: true } });
    if (pillarRow) {
      const next = replaceBlock(pillarRow.contentHtml, RELATED_START, RELATED_END, block);
      if (next !== pillarRow.contentHtml) {
        await prisma.blogPost.update({ where: { id: pillarRow.id }, data: { contentHtml: next } });
        pillarsUpdated++;
      }
    }

    const back = `${PILLAR_START}<p class='cluster-pillar-link'>Konunun tamamı için <a href='/blog/${c.pillar.slug}'>${escHtml(c.pillar.title)}</a> ana rehberimize göz atabilirsiniz.</p>${PILLAR_END}`;
    for (const s of c.supports) {
      const row = await prisma.blogPost.findUnique({ where: { id: s.id }, select: { id: true, contentHtml: true } });
      if (!row) continue;
      if (row.contentHtml.includes(`/blog/${c.pillar.slug}`) && !row.contentHtml.includes(PILLAR_START)) continue;
      const next = replaceBlock(row.contentHtml, PILLAR_START, PILLAR_END, back);
      if (next !== row.contentHtml) {
        await prisma.blogPost.update({ where: { id: row.id }, data: { contentHtml: next } });
        supportsUpdated++;
      }
    }
  }
  if (pillarsUpdated + supportsUpdated > 0) invalidateServerCache("blog:");
  return { pillarsUpdated, supportsUpdated };
}

export async function registerBlogInCluster(params: {
  clusterKey: string;
  mode: "PILLAR" | "SUPPORT";
  blogId: string;
}): Promise<void> {
  if (params.mode === "PILLAR") {
    const store = await loadStore();
    store.pillars[params.clusterKey] = params.blogId;
    await saveStore(store);
  }
  await refreshClusterLinks().catch(() => {});
}
