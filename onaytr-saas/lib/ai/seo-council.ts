import prisma from "@/lib/db";
import { callLiteLlmEmbedding } from "./litellm-client";
import { extractJsonFromAiText, runAmuraAI } from "./amura-ai-engine";
import { saveSeoMemory } from "./amura-pgvector";

export interface DailyCriticVerdict {
  approved: boolean;
  score: number;
  criticModel: string;
  feedback: string;
  revisedText?: string;
}

/**
 * GÜNLÜK İKİLİ DENETİM (`Maker -> Critic`, Farklı Sağlayıcı Garantili)
 * İçeriği veya meta değişikliği üreten firmadan FARKLI bir firmadaki eleştirmen model
 * çıktıyı KVKK/PayTR güvenliği, CTR gücü, derinlik ve yamyamlık açısından 10 üzerinden puanlar.
 */
export async function runDailyCriticGate(params: {
  topic: string;
  makerProvider: string;
  makerModel: string;
  contentType: "BLOG" | "META" | "PR";
  draftText: string;
}): Promise<DailyCriticVerdict> {
  const criticCandidates = [
    { alias: "claude-sonnet-5", provider: "anthropic" },
    { alias: "gemini-3.5-flash-lite", provider: "google" },
    { alias: "groq-qwen3.8-27b", provider: "groq" },
    { alias: "document-generator", provider: "nvidia" },
    { alias: "fast-model", provider: "nvidia" },
    { alias: "cf-gpt-oss-120b", provider: "cloudflare" },
  ];

  const isMeta = params.contentType === "META";
  const rubric = isMeta
    ? `Kontrol Kriterleri (bu bir META başlık/açıklama taslağıdır):
1. Yasadışı bahis/kumar, açık hat, dolandırıcılık, hack veya kaldırılan proxy satışı vaadi var mı? (Varsa skor <= 4, approved: false)
2. metaTitle 30-62 karakter, metaDescription 110-160 karakter aralığında mı? (Dışındaysa skor <= 5)
3. Hedef kelimeyle ve SMS onay/sanal numara arama niyetiyle uyumlu, doğal ve akıcı Türkçe mi? (Kötüyse skor <= 5)
4. 5sim, HeroSMS gibi arka plan tedarikçi adını veya rakip SMS onay markasını kullanıyor mu? (Varsa skor <= 4)
5. Tıklamaya iten somut bir fayda içeriyor mu (anında SMS kodu, başarısız işlemde otomatik bakiye iadesi, geniş ülke stoğu vb.)?`
    : `Kontrol Kriterleri:
1. Yasadışı bahis/kumar, açık hat, dolandırıcılık, hack veya kaldırılan proxy satışı vaadi var mı? (Varsa skor <= 4, approved: false)
2. Başlık doğal, akıcı, kurumsal Türkçe ve gerçek kullanıcı arama niyetine uygun mu? ("hile", "hack", iç çalışma terimi varsa skor <= 4)
3. Derinlik & Bilgi Kazanımı: en az 800+ kelime, her H2 altında 2-3 dolu uzman paragrafı ve somut adım adım doğrulama/sorun giderme bilgisi var mı? Yüzeysel metinse skor <= 5.5, approved: false!
4. İlk 60 kelimede doğrudan uzman yanıtı (TL;DR), karşılaştırma tablosu ve gerçek kullanıcı faydası var mı?
5. Doğrulanamaz uydurma istatistik veya arka plan tedarikçi sızıntısı (5sim, HeroSMS) var mı? (Varsa skor <= 4)`;

  const criticCall = await runAmuraAI({
    playbookKey: "competitor_gap",
    explicitModels: criticCandidates,
    excludeProviders: [params.makerProvider],
    expectJson: true,
    temperature: 0.25,
    maxTokens: 2400,
    userPrompt: `Aşağıdaki ${params.contentType} taslağını 2026 Google Helpful Content, E-E-A-T, Bilgi Kazanımı (Information Gain) ve GEO Baş Eleştirmeni olarak 10 üzerinden sıkıca puanla.
${rubric}

Konu: ${params.topic}
Taslak:
${params.draftText.slice(0, 9000)}

SADECE şu JSON formatında yanıt ver:
{
  "score": 8.5,
  "approved": true,
  "feedback": "Kısa ve somut eleştiri",
  "mustFixNotes": ["Varsa düzeltilecek 1-2 net madde"]
}`,
  });

  if (!criticCall.ok) {
    return {
      approved: false,
      score: 0,
      criticModel: "critic-offline-hold",
      feedback: "Eleştirmen model yanıt vermediği için otomatik yayın durduruldu (IN_REVIEW bekletiliyor).",
    };
  }

  const parsed = extractJsonFromAiText<{
    score?: number;
    approved?: boolean;
    feedback?: string;
    mustFixNotes?: string[];
  }>(criticCall.text);

  const rawScore = Number(parsed?.score);
  if (!parsed || !Number.isFinite(rawScore) || typeof parsed.approved !== "boolean") {
    return {
      approved: false,
      score: 0,
      criticModel: `${criticCall.modelUsed} (yanıt çözülemedi)`,
      feedback: "Eleştirmen yanıtı geçerli JSON/puan içermiyor; güvenlik gereği onaylanmadı.",
    };
  }

  const score = Math.min(10, Math.max(1, rawScore));
  const approved = parsed.approved === true && score >= (isMeta ? 7 : 7.5);
  const feedback = parsed.feedback || "Denetim tamamlandı.";

  await prisma.seoCouncilSession
    .create({
      data: {
        sessionType: "DAILY_CRITIC",
        topic: `${params.contentType}: ${params.topic}`.slice(0, 210),
        proposerModel: params.makerModel,
        criticModel: criticCall.modelUsed,
        judgeModel: criticCall.modelUsed,
        proposerThesis: params.draftText.slice(0, 2500),
        criticCounter: `${feedback}${parsed?.mustFixNotes?.length ? `\nDüzeltmeler: ${parsed.mustFixNotes.join("; ")}` : ""}`,
        finalVerdict: `Skor: ${score}/10 — ${approved ? "ONAYLANDI" : "REVİZYON İSTENDİ"}`,
      },
    })
    .catch(() => {});

  return {
    approved,
    score,
    criticModel: criticCall.modelUsed,
    feedback,
  };
}

export interface StrategyDebateResult {
  sessionId: string | null;
  proposerModel: string;
  criticModel: string;
  judgeModel: string;
  verdictSummary: string;
  appliedOverrides: number;
  wildcardProposals: Array<{
    title: string;
    type: "COLLECTION" | "BLOG" | "META_ANGLE";
    focusKeyword: string;
    rationale: string;
  }>;
  memoryLearned: string;
  error?: string;
}

export async function runStrategyCouncilDebate(
  sessionType: "WEEKLY_DEBATE" | "MONTHLY_BOARD" = "WEEKLY_DEBATE"
): Promise<StrategyDebateResult> {
  const latestAudit = await prisma.seoSiteAuditRun.findFirst({ orderBy: { createdAt: "desc" } });
  const [topKeywords, recentActions, currentWeights, geoProbes, openThinCount] = await Promise.all([
    prisma.seoKeywordTarget.findMany({
      where: { status: "ACTIVE" },
      orderBy: [{ opportunityScore: "desc" }],
      take: 25,
      select: {
        keyword: true,
        clusterName: true,
        sourceTrack: true,
        monthlySearchVolume: true,
        currentPosition: true,
        previousPosition: true,
        clicks28d: true,
        impressions28d: true,
      },
    }),
    prisma.seoAutonomousAction.findMany({
      orderBy: { createdAt: "desc" },
      take: 20,
      select: {
        actionType: true,
        targetUrl: true,
        status: true,
        templateKey: true,
        isWildcardExperiment: true,
        baselinePosition: true,
        evalPosition: true,
      },
    }),
    prisma.seoStrategyWeight.findMany({ orderBy: { weight: "desc" }, take: 25 }),
    prisma.geoVisibilityProbe.findMany({ orderBy: { createdAt: "desc" }, take: 15 }),
    latestAudit
      ? prisma.seoAuditIssue.count({
          where: { auditRunId: latestAudit.id, issueCode: "THIN_CONTENT", status: "OPEN" },
        })
      : Promise.resolve(0),
  ]);

  const currentPacingRow = currentWeights.find((w) => w.strategyKey === "pacing:daily_service_enrich");
  const currentDailyEnrichLimit = currentPacingRow
    ? Math.min(20, Math.max(2, Math.round(Number(currentPacingRow.weight))))
    : 8;
  const recentRollbacks = recentActions.filter((a) => a.status === "ROLLED_BACK").length;
  const editableWeightKeys = currentWeights
    .filter((w) => w.strategyKey !== "pacing:daily_service_enrich")
    .map((w) => `${w.strategyKey} (şu an: ${Number(w.weight)})`);

  const dataBrief = JSON.stringify(
    {
      date: new Date().toISOString().slice(0, 10),
      sessionType,
      siteHealthScore: latestAudit
        ? {
            overall: latestAudit.overallScore,
            meta: latestAudit.metaScore,
            content: latestAudit.contentScore,
            media: latestAudit.mediaScore,
            schema: latestAudit.schemaScore,
            crawl: latestAudit.crawlScore,
            compliance: latestAudit.complianceScore,
            openIssues: latestAudit.openIssuesCount,
          }
        : null,
      thinServiceBacklog: openThinCount,
      currentDailyServiceEnrichLimit: currentDailyEnrichLimit,
      recentRollbackCount: recentRollbacks,
      geoMentionRate:
        geoProbes.length > 0
          ? `${geoProbes.filter((g) => g.amuraMentioned).length}/${geoProbes.length}`
          : "0/0",
      topKeywords: topKeywords.slice(0, 18),
      recentAutonomousOutcomes: recentActions.slice(0, 12),
      currentWeights: currentWeights.map((w) => ({
        key: w.strategyKey,
        weight: Number(w.weight),
        wins: w.winCount,
        losses: w.lossCount,
      })),
    },
    null,
    2
  );

  const proposer = await runAmuraAI({
    playbookKey: "competitor_gap",
    explicitModels: [
      { alias: "gemini-3.5-flash-lite", provider: "google" },
      { alias: "chat-model", provider: "google" },
      { alias: "groq-qwen3.8-27b", provider: "groq" },
      { alias: "cf-gpt-oss-120b", provider: "cloudflare" },
    ],
    temperature: 0.45,
    maxTokens: 1600,
    userPrompt: `Sen OnayTR (Sanal Numara & SMS Doğrulama SaaS) SEO & GEO Konseyi'nin 1. Üyesisin (Büyüme Analisti).
Aşağıdaki canlı performans verilerini incele ve önümüzdeki dönem için en agresif ama sürdürülebilir büyüme stratejisini savun.
Not: Katman-A (Yasal, PayTR güvenliği, Tedarikçi gizliliği) hariç varsayılan şablon ve ağırlıkları sitenin faydasına olacak şekilde DEĞİŞTİRME ve %20 cesur deney (R&D Wildcard) önerme tam yetkine sahipsin.

CANLI VERİ:
${dataBrief}

Türkçe olarak somut büyüme tezini, hangi servis kümelerine (WhatsApp, Telegram, OpenAI/ChatGPT, Google, Kiralık Numara, Reseller API) ağırlık verilmesi gerektiğini ve 1-2 cesur deney önerini maddeler halinde yaz.`,
  });

  const critic = await runAmuraAI({
    playbookKey: "competitor_gap",
    explicitModels: [
      { alias: "groq-qwen3.8-27b", provider: "groq" },
      { alias: "groq-gpt-oss-120b", provider: "groq" },
      { alias: "cf-gpt-oss-120b", provider: "cloudflare" },
      { alias: "cf-gemma-4-26b", provider: "cloudflare" },
      { alias: "fast-model", provider: "nvidia" },
    ],
    excludeProviders: [proposer.provider],
    temperature: 0.4,
    maxTokens: 1400,
    userPrompt: `Sen OnayTR SEO & GEO Konseyi'nin 2. Üyesisin (Şeytanın Avukatı / Red-Team Denetçi).
Büyüme Analistinin önerisindeki kör noktaları, kanıtlanmamış varsayımları ve yamyamlık risklerini yapıcı şekilde çürüt. Kendi alternatif cesur fikrini sun.

CANLI VERİ:
${dataBrief.slice(0, 2400)}

BÜYÜME ANALİSTİNİN TEZİ (${proposer.modelUsed}):
${proposer.text || "Veri kısıtlı; hızlı sıralama ve programatik servis sayfaları öncelenmeli."}`,
  });

  const judge = await runAmuraAI({
    playbookKey: "competitor_gap",
    explicitModels: [
      { alias: "claude-opus-5", provider: "anthropic" },
      { alias: "claude-sonnet-5", provider: "anthropic" },
      { alias: "document-generator", provider: "nvidia" },
      { alias: "reasoning-model", provider: "nvidia" },
      { alias: "groq-qwen3.8-27b", provider: "groq" },
      { alias: "gemini-3.5-flash-lite", provider: "google" },
    ],
    expectJson: true,
    temperature: 0.3,
    maxTokens: 4096,
    userPrompt: `Sen OnayTR SEO & GEO Konseyi'nin Başhakemisin.
İki farklı yapay zeka uzmanının tezini ve karşı eleştirisini dinledin. Şimdi kanıtlara dayalı NİHAİ UZLAŞI KARARINI ver.

GÜNCELLENEBİLİR GEÇERLİ strategyKey LİSTESİ (weightAdjustments içinde YALNIZCA bu listedeki anahtarları kullan):
${editableWeightKeys.join(", ") || "blog:troubleshooting, blog:second_account, blog:comparison, blog:privacy_eeat, blog:geo_qa"}

BÜYÜME TEZİ (${proposer.modelUsed}):
${proposer.text.slice(0, 2200)}

KARŞI ELEŞTİRİ (${critic.modelUsed}):
${critic.text.slice(0, 2200)}

SADECE aşağıdaki JSON formatında yanıt ver:
{
  "verdictSummary": "3-5 cümlelik net uzlaşı kararı ve yol haritası",
  "memoryLearned": "pgvector kalıcı hafızaya eklenecek tek cümlelik stratejik ders",
  "recommendedDailyServiceEnrichLimit": 8,
  "pacingRationale": "Gecede kaç servis sayfası zenginleştirileceğine neden bu karar verildi (1 cümle)",
  "weightAdjustments": [
    { "strategyKey": "blog:troubleshooting", "newWeight": 1.35, "reason": "Neden" }
  ],
  "wildcardProposals": [
    {
      "title": "Yüksek potansiyelli koleksiyon veya rehber başlığı",
      "type": "BLOG",
      "focusKeyword": "hedef anahtar kelime",
      "rationale": "Bu deney neden siteye avantaj sağlar?"
    }
  ]
}`,
  });

  const parsed = extractJsonFromAiText<{
    verdictSummary?: string;
    memoryLearned?: string;
    recommendedDailyServiceEnrichLimit?: number;
    pacingRationale?: string;
    weightAdjustments?: Array<{ strategyKey: string; newWeight: number; reason?: string }>;
    wildcardProposals?: Array<{
      title: string;
      type: "COLLECTION" | "BLOG" | "META_ANGLE";
      focusKeyword: string;
      rationale: string;
    }>;
  }>(judge.text);

  const judgeFailed = !judge.ok || !parsed?.verdictSummary;
  const verdictSummary = judgeFailed
    ? "Konsey bu turda nihai karar üretemedi (başhakem yanıtı alınamadı veya çözülemedi). Hiçbir strateji değişikliği uygulanmadı."
    : (parsed!.verdictSummary as string);
  const memoryLearned = judgeFailed ? "" : (parsed?.memoryLearned || "").trim();
  const wildcardProposals = Array.isArray(parsed?.wildcardProposals)
    ? parsed.wildcardProposals.slice(0, 3)
    : [];

  let appliedOverrides = 0;
  if (
    !judgeFailed &&
    typeof parsed?.recommendedDailyServiceEnrichLimit === "number" &&
    Number.isFinite(parsed.recommendedDailyServiceEnrichLimit)
  ) {
    const safeDailyLimit = Math.min(20, Math.max(2, Math.round(parsed.recommendedDailyServiceEnrichLimit)));
    await prisma.seoStrategyWeight
      .upsert({
        where: { strategyKey: "pacing:daily_service_enrich" },
        create: {
          strategyKey: "pacing:daily_service_enrich",
          label: "Gece Başı Servis SEO Zenginleştirme Hızı (2-20)",
          category: "COUNCIL_PACING",
          weight: safeDailyLimit,
          councilNote: (parsed.pacingRationale || `Konsey kararı: gecede ${safeDailyLimit} servis`).slice(0, 480),
        },
        update: {
          weight: safeDailyLimit,
          councilNote: (parsed.pacingRationale || `Konsey güncellemesi: gecede ${safeDailyLimit} servis`).slice(0, 480),
        },
      })
      .catch(() => {});
    appliedOverrides++;
  }
  if (!judgeFailed && Array.isArray(parsed?.weightAdjustments)) {
    for (const adj of parsed.weightAdjustments.slice(0, 8)) {
      if (!adj.strategyKey || typeof adj.newWeight !== "number" || !Number.isFinite(adj.newWeight)) continue;
      const key = adj.strategyKey.slice(0, 78);
      const known = await prisma.seoStrategyWeight.findUnique({ where: { strategyKey: key } }).catch(() => null);
      if (!known) continue;
      const clamped = Math.min(2.5, Math.max(0.05, adj.newWeight));
      await prisma.seoStrategyWeight
        .update({
          where: { id: known.id },
          data: { weight: clamped, councilNote: (adj.reason || "Konsey stratejik güncellemesi").slice(0, 480) },
        })
        .catch(() => {});
      appliedOverrides++;
    }
  }

  try {
    if (judgeFailed || !memoryLearned) throw new Error("hafıza yazılmadı");
    const emb = await callLiteLlmEmbedding(memoryLearned);
    await saveSeoMemory({
      id: `council-${sessionType.toLowerCase()}-${Date.now()}`,
      category: sessionType === "MONTHLY_BOARD" ? "MONTHLY_STRATEGY" : "COUNCIL_CONSENSUS",
      clusterName: "genel",
      summary: memoryLearned,
      evidenceJson: {
        proposer: proposer.modelUsed,
        critic: critic.modelUsed,
        judge: judge.modelUsed,
        overrides: appliedOverrides,
      },
      confidence: 0.92,
      embedding: emb.embedding,
    });
  } catch {
    // ignore
  }

  const session = await prisma.seoCouncilSession
    .create({
      data: {
        sessionType,
        topic:
          sessionType === "MONTHLY_BOARD"
            ? `Aylık Büyük Strateji Kurulu (${new Date().toLocaleDateString("tr-TR", { month: "long", year: "numeric" })})`
            : `Haftalık 3'lü SEO & GEO Münazarası (${new Date().toLocaleDateString("tr-TR")})`,
        proposerModel: proposer.modelUsed,
        criticModel: critic.modelUsed,
        judgeModel: judge.modelUsed,
        proposerThesis: proposer.text || "(Analist yanıt vermedi)",
        criticCounter: critic.text || "(Red-team yanıt vermedi)",
        finalVerdict: verdictSummary,
        strategicOverridesJson: (parsed?.weightAdjustments || []) as unknown as object,
        wildcardProposalsJson: wildcardProposals as unknown as object,
        memoryLearned,
      },
    })
    .catch(() => null);

  return {
    sessionId: session?.id || null,
    proposerModel: proposer.modelUsed,
    criticModel: critic.modelUsed,
    judgeModel: judge.modelUsed,
    verdictSummary,
    appliedOverrides,
    wildcardProposals: judgeFailed ? [] : wildcardProposals,
    memoryLearned,
    ...(judgeFailed ? { error: "Başhakem kararı üretilemedi; konsey bu turda değişiklik yapmadı." } : {}),
  };
}
