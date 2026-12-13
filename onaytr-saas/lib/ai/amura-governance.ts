import prisma from "@/lib/db";
import { listAmuraRules, upsertAmuraRule, type AmuraAiRuleRecord } from "./amura-pgvector";
import type { AmuraAiRole } from "./litellm-client";

export interface SeoPlaybookDefinition {
  key: string;
  title: string;
  role: AmuraAiRole;
  systemPrompt: string;
}

export const AMURA_SEO_PLAYBOOKS: Record<string, SeoPlaybookDefinition> = {
  service_enrich: {
    key: "service_enrich",
    title: "Servis SEO Sayfası & SSS Zenginleştirici",
    role: "chat-model",
    systemPrompt:
      "OnayTR sanal numara ve SMS onay platformu için verilen dijital servis/uygulama (örn. WhatsApp, Telegram, OpenAI, Instagram) sayfasına özgü, KVKK ve platform kurallarıyla uyumlu, adım adım doğrulama sürecini anlatan net HTML rehber ve 4 soruluk özgün FAQ JSON üret. Uydurma istatistik veya yasadışı kullanım iması asla yazma.",
  },
  meta_ctr_doctor: {
    key: "meta_ctr_doctor",
    title: "Meta CTR Doktoru",
    role: "chat-model",
    systemPrompt:
      "Google Search Console verisinde gösterim alıp düşük tıklama (CTR) alan sayfanın metaTitle (45-60 kr) ve metaDescription (125-155 kr) alanlarını, sayfanın gerçek servisine ve aranan sorguya uygun somut bir fayda (anında SMS teslimatı, başarısız işlemde otomatik bakiye iadesi, çoklu ülke seçeneği) ile yeniden yaz.",
  },
  country_guide: {
    key: "country_guide",
    title: "Ülke Sanal Numara & Operatör Rehberi",
    role: "document-generator",
    systemPrompt:
      "Seçilen ülke (örn. İngiltere +44, ABD +1, Almanya +49, Hollanda +31) sanal numara ve SMS doğrulama sayfası için 350-600 kelimelik ülke alan kodu, popüler uyumlu uygulamalar ve teslimat hızı rehberi üret.",
  },
  shoppable_guide_blog: {
    key: "shoppable_guide_blog",
    title: "Dönüşüm Odaklı SMS Onay & Gizlilik Rehberi",
    role: "document-generator",
    systemPrompt:
      "İlk 60 kelimede net uzman yanıtı (TL;DR kutusu), en az 1 HTML teknik karşılaştırma tablosu, 4-6 adet H2 alt başlık, verilen aktif servislerden 2-3 adet [service:SERVIS_KODU] gömülü canlı satın alma kartı ve 4 adet özgün SSS içeren 950-1.450 kelimelik E-E-A-T dijital gizlilik ve SMS doğrulama rehber makalesi yaz.",
  },
  competitor_gap: {
    key: "competitor_gap",
    title: "Rakip İlk-3 Boşluk & SERP Niyet Analizi",
    role: "reasoning-model",
    systemPrompt:
      "Hedef kelimede Türkiye Google ilk 5 sonuç tipini (Servis Satış Sayfası mı, Fiyat Listesi mi, Rehber Blog mu?) belirle ve OnayTR'nin rakipleri geçmek için eklemesi gereken eksik ülke/fiyat tablosu, soru ve alt başlıkları çıkar.",
  },
  geo_counter_move: {
    key: "geo_counter_move",
    title: "GEO (Yapay Zeka Görünürlüğü) Karşı Hamle",
    role: "reasoning-model",
    systemPrompt:
      "ChatGPT, Perplexity, Gemini ve Claude yanıtlarında OnayTR'nin önerilmediği sanal numara / SMS onay soruları için alıntılanabilir doğrudan yanıt kutusu, yapısal ülke/servis karşılaştırma tablosu ve teknik API özeti üret.",
  },
  pr_outreach_writer: {
    key: "pr_outreach_writer",
    title: "Dış Teknoloji Blogu Tanıtım Yazarı (Penguin Korumalı)",
    role: "document-generator",
    systemPrompt:
      "Teknoloji, siber güvenlik, SaaS ve sosyal medya yönetimi blogları için %90 editoryal fayda sunan (kişisel veri gizliliği, KVKK, spam koruma, çift faktörlü doğrulama), doğal akışta 1-2 OnayTR linki ve 1 küresel otorite (OWASP/KVKK/Cloudflare) referansı içeren %100 özgün makale üret.",
  },
  monthly_report_writer: {
    key: "monthly_report_writer",
    title: "Yönetici & Performans Rapor Yazarı",
    role: "document-generator",
    systemPrompt:
      "Verilen SEO, GEO, teknik sağlık skoru ve organik sipariş metriklerini anlaşılır, güven veren ve aksiyon odaklı bir yönetici raporuna dönüştür. Müşteri formatında kesinlikle hiçbir dahili teknik araç adı kullanma.",
  },
};

export const DEFAULT_AMURA_RULES: Array<Omit<AmuraAiRuleRecord, "updatedAt">> = [
  {
    id: "rule-global-constitution-legal",
    scope: "GLOBAL",
    scopeKey: "all",
    ruleType: "DONT",
    title: "Katı Anayasa: Yasadışı Bahis & Dolandırıcılık Yasağı",
    content:
      "Asla yasadışı bahis, kumar, başkasının adına açık hat, e-Devlet/banka doğrulama atlatma veya hesap çalma iması yapma. Yalnızca kişisel telefon numarası gizliliği, KVKK uyumu, spam koruma, yazılım testi ve ikincil iş hesabı açma senaryolarını anlat.",
    priority: 100,
    isActive: true,
    source: "CONSTITUTION",
  },
  {
    id: "rule-global-constitution-pos-safety",
    scope: "GLOBAL",
    scopeKey: "all",
    ruleType: "DONT",
    title: "Katı Anayasa: PayTR / Sanal POS & Marka Güvenliği",
    content:
      "Kaldırılan 'proxy satışı' özelliğinden asla bahsetme. Kurumsal, güvenilir bir SaaS/Fintech Türkçe üslubu kullan; sokak ağzı veya 'hile / hack / bedava numara hilesi' gibi kalitesiz tık tuzağı başlıklar kullanma.",
    priority: 99,
    isActive: true,
    source: "CONSTITUTION",
  },
  {
    id: "rule-global-constitution-provider",
    scope: "GLOBAL",
    scopeKey: "all",
    ruleType: "EXCLUSION",
    title: "Katı Anayasa: Toptan SMS Sağlayıcı Gizliliği",
    content:
      "Metinlerde asla 5sim, HeroSMS, SMS-Activate veya dahili otomasyon araçlarının adlarını geçirme.",
    priority: 98,
    isActive: true,
    source: "CONSTITUTION",
  },
  {
    id: "rule-global-do-refund-guarantee",
    scope: "GLOBAL",
    scopeKey: "all",
    ruleType: "DO",
    title: "OnayTR Otomatik Bakiye İade Güvencesi (Ölçülü Kullan)",
    content:
      "SMS doğrulama kodu gelmeyen veya iptal edilen işlemlerde bakiyenin otomatik olarak anında hesaba iade edildiğini (sıfır bakiye yanma riski) yalnızca satın alma güveniyle ilgili yerlerde doğal biçimde belirt.",
    priority: 65,
    isActive: true,
    source: "SYSTEM",
  },
  {
    id: "rule-module-blog-tldr-table",
    scope: "MODULE",
    scopeKey: "shoppable_guide_blog",
    ruleType: "DO",
    title: "GEO Alıntı Kutusu, HTML Karşılaştırma Tablosu & Canlı Servis Kartı",
    content:
      "Rehber makalelerde 'Günümüzde...' gibi dolgu giriş yapma; ilk 60 kelimede doğrudan uzman yanıtını ver, en az 1 adet HTML <table> ülke/operatör/kullanım karşılaştırma tablosu ve 2-3 adet [service:whatsapp] formatında servis kartı yerleştir.",
    priority: 85,
    isActive: true,
    source: "SYSTEM",
  },
  {
    id: "rule-module-pr-penguin-ratio",
    scope: "MODULE",
    scopeKey: "pr_outreach_writer",
    ruleType: "THRESHOLD",
    title: "Google Penguin Çapa Metni & Otorite Komşuluğu",
    content:
      "Dış tanıtım yazılarında reklam tonu yerine %90 siber güvenlik ve dijital gizlilik faydası sun; OnayTR'ye en fazla 1-2 link (2. veya 3. paragrafta) ve yanına 1 adet rakip olmayan küresel otorite kaynağı (OWASP/Wikipedia/Cloudflare) ekle.",
    priority: 85,
    isActive: true,
    source: "SYSTEM",
  },
];

export const DEFAULT_STRATEGY_WEIGHTS: Array<{
  strategyKey: string;
  label: string;
  category: string;
  weight: number;
  councilNote: string;
}> = [
  { strategyKey: "blog:troubleshooting", label: "Sorun Çözüm Rehberi (SMS Kodu Gelmiyor Çözümü)", category: "TEMPLATE", weight: 1.3, councilNote: "En yüksek organik arama niyeti ve servis dönüşümü" },
  { strategyKey: "blog:second_account", label: "İkinci Hesap & Numara Gizleme Rehberi", category: "TEMPLATE", weight: 1.25, councilNote: "WhatsApp Business / Telegram ikinci hesap aramaları" },
  { strategyKey: "blog:comparison", label: "Tek Kullanımlık Onay vs Kiralık Numara Karşılaştırması", category: "TEMPLATE", weight: 1.15, councilNote: "Yüksek sepet tutarlı kiralık numara dönüşümü" },
  { strategyKey: "blog:privacy_eeat", label: "Dijital Gizlilik, KVKK & API Otomasyon (E-E-A-T)", category: "TEMPLATE", weight: 1.05, councilNote: "Geliştirici/Bayi API ve kurumsal güven otoritesi" },
  { strategyKey: "blog:geo_qa", label: "Doğrudan Kullanıcı / AI Sorusu (GEO Q&A)", category: "TEMPLATE", weight: 1.1, councilNote: "ChatGPT ve Perplexity doğrudan yanıt kutusu" },
  { strategyKey: "formula:volume_weight", label: "Formül Ağırlığı: TR Gerçek Hacim", category: "FORMULA_WEIGHT", weight: 0.3, councilNote: "Başlangıç pusulası (%30) — Konsey güncelleyebilir" },
  { strategyKey: "formula:margin_weight", label: "Formül Ağırlığı: Kâr Marjı & Stok", category: "FORMULA_WEIGHT", weight: 0.25, councilNote: "Başlangıç pusulası (%25) — Konsey güncelleyebilir" },
  { strategyKey: "formula:striking_distance_weight", label: "Formül Ağırlığı: 11-30. Sıra Hızlı Sıçrama", category: "FORMULA_WEIGHT", weight: 0.2, councilNote: "İlk ayda hızlı sıralama girişi (%20)" },
  { strategyKey: "formula:geo_gap_weight", label: "Formül Ağırlığı: Yapay Zeka Boşluğu (GEO)", category: "FORMULA_WEIGHT", weight: 0.15, councilNote: "AI cevaplarında eksik kalınan konular (%15)" },
  { strategyKey: "formula:balance_weight", label: "Formül Ağırlığı: Servis Kümesi Dengesi", category: "FORMULA_WEIGHT", weight: 0.1, councilNote: "Tüm popüler servislerin dengeli büyümesi (%10)" },
];

let governanceSeeded = false;

export async function ensureDefaultGovernanceSeeded(): Promise<void> {
  if (governanceSeeded) return;
  try {
    const existingRules = await listAmuraRules();
    if (existingRules.length === 0) {
      for (const r of DEFAULT_AMURA_RULES) {
        await upsertAmuraRule(r);
      }
    }
    const existingWeights = await prisma.seoStrategyWeight.count().catch(() => 0);
    if (existingWeights === 0) {
      for (const w of DEFAULT_STRATEGY_WEIGHTS) {
        await prisma.seoStrategyWeight
          .upsert({
            where: { strategyKey: w.strategyKey },
            create: {
              strategyKey: w.strategyKey,
              label: w.label,
              category: w.category,
              weight: w.weight,
              councilNote: w.councilNote,
            },
            update: {},
          })
          .catch(() => {});
      }
    }
    governanceSeeded = true;
  } catch {
    // İlk deploy'da tablo yoksa sessiz geç
  }
}
