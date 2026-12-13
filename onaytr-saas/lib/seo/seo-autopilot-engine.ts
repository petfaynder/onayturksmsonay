import prisma from "@/lib/db";
import {
  buildServiceSeoSlug,
  formatServiceDisplayName,
  getBrandName,
  getSiteBaseUrl,
  invalidateServerCache,
  parseServiceCodeFromSlug,
  slugifyTr,
} from "@/lib/seo-utils";
import { submitUrlsToIndexNow } from "@/lib/indexnow";
import { sendSystemEmail } from "@/lib/notifications";
import { callLiteLlmEmbedding, hasDegenerateRepetitionLoop } from "@/lib/ai/litellm-client";
import { extractJsonFromAiText, runAmuraAI } from "@/lib/ai/amura-ai-engine";
import { findSimilarContent, saveSeoMemory, upsertAmuraRule } from "@/lib/ai/amura-pgvector";
import { sanitizeClientReportSecrets } from "@/lib/ai/seo-compliance";
import { runDailyCriticGate, runStrategyCouncilDebate } from "@/lib/ai/seo-council";
import {
  discoverCompetitorKeywordsWithDataForSeo,
  enrichKeywordVolumesWithDataForSeo,
  getSeoAutopilotConfig,
  isCommerciallyRelevantKeyword,
  probeChatGptWithWebSearch,
  runDualTrackKeywordMining,
  syncDataForSeoLiveRankings,
  syncGscSearchAnalytics,
  syncSerpBearRankings,
} from "./seo-data-providers";
import { runDeepTechnicalSeoAudit } from "./seo-deep-auditor";
import { generatePenguinSafePrDraft, runBacklinkMonitorCheck } from "./seo-pr-outreach";
import { runLinkOpportunityScan } from "./seo-link-opportunities";
import { refreshImpactReport } from "./seo-impact";
import { runSiteHealthCheck } from "./seo-site-health";
import { runIndexMonitorCheck } from "./seo-index-monitor";
import {
  classifyTopic,
  planDailyBlog,
  refreshClusterLinks,
  registerBlogInCluster,
  taxonomyOf,
  type DailyBlogPlan,
} from "./seo-topic-clusters";
import { analyzeCompetitorContentGap } from "./competitor-content-analyzer";
import { verifyLivePublishedUrl } from "./seo-autonomous-agent";
import { beginRun, finishRun, releaseShift, runLoggedStep, tryAcquireShift, type SeoRunHandle } from "./seo-run-log";
import { indexContentNow, reIndexAllAmuraEmbeddings } from "@/lib/ai/model-watchdog";
import {
  containsInternalTerms,
  findStalePhrase,
  gateLongContent,
  isThirdPartyRetailerKeyword,
  normalizeFusedKeyword,
  plainText,
  sanitizeInternalLinks,
  stripInternalTermsFromTitle,
  tooSimilarToRecent,
  validateMeta,
} from "./seo-content-quality";

export async function evaluateMaturedAutonomousActions(): Promise<{
  evaluated: number;
  keptWins: number;
  rolledBack: number;
}> {
  const matured = await prisma.seoAutonomousAction.findMany({
    where: {
      status: "APPLIED_OBSERVING",
      evaluateAfter: { lte: new Date() },
    },
    take: 25,
  });

  let keptWins = 0;
  let rolledBack = 0;

  for (const act of matured) {
    const kwTarget = act.keyword
      ? await prisma.seoKeywordTarget.findUnique({ where: { keyword: act.keyword } })
      : null;

    const currentPos = kwTarget?.currentPosition ? Number(kwTarget.currentPosition) : null;
    const basePos = act.baselinePosition ? Number(act.baselinePosition) : null;
    const currentClicks = kwTarget?.clicks28d ?? act.baselineClicks28d;
    const currentCtr = kwTarget?.ctr28d ? Number(kwTarget.ctr28d) : Number(act.baselineCtr28d);

    const posDelta = basePos != null && currentPos != null ? basePos - currentPos : 0;
    const clicksDelta = currentClicks - act.baselineClicks28d;

    const enoughData = (kwTarget?.impressions28d ?? 0) >= 20;
    const isLoss =
      enoughData &&
      ((posDelta <= -5 && clicksDelta <= 0) ||
        (act.baselineClicks28d >= 10 && currentClicks < act.baselineClicks28d * 0.65));
    const isWin =
      enoughData && (posDelta >= 2 || clicksDelta >= 3 || currentCtr > Number(act.baselineCtr28d) + 0.01);

    if (isLoss && act.beforeJson) {
      await rollbackAutonomousAction(act.id, "21 günlük gözlemde sıra/tıklama düşüşü tespit edildi (Otomatik Geri Alma).");
      if (act.templateKey) await adjustStrategyWeight(act.templateKey, false);
      await upsertAmuraRule({
        id: `bad-example-${act.id}`,
        scope: "MODULE",
        scopeKey: act.templateKey || "meta_ctr_doctor",
        ruleType: "BAD_EXAMPLE",
        title: `Geri Alınan Deneme (${act.targetUrl})`,
        content: `${act.actionType} değişikliği 21 günde sıralama/tıklama kaybettirdi (delta: ${posDelta.toFixed(1)}). Benzer kalıptan kaçın.`,
        priority: 72,
        isActive: true,
        source: "AUTO_ROLLBACK",
      }).catch(() => {});
      rolledBack++;
    } else {
      const nextStatus = isWin ? "KEPT_WIN" : "KEPT_NEUTRAL";
      await prisma.seoAutonomousAction.update({
        where: { id: act.id },
        data: {
          status: nextStatus,
          evalPosition: currentPos,
          evalClicks28d: currentClicks,
          evalCtr28d: currentCtr,
          evaluatedAt: new Date(),
        },
      });
      if (isWin) {
        keptWins++;
        if (act.templateKey) await adjustStrategyWeight(act.templateKey, true);
        const lesson = `${act.targetUrl} sayfasında "${act.templateKey || act.actionType}" hamlesi 21 günde +${Math.max(0, posDelta).toFixed(1)} sıra / +${Math.max(0, clicksDelta)} tıklama kazandırdı.`;
        const emb = await callLiteLlmEmbedding(lesson).catch(() => null);
        await saveSeoMemory({
          id: `win-${act.id}`,
          category: act.isWildcardExperiment ? "WILDCARD_WIN" : "RANK_WIN",
          clusterName: act.keyword || "genel",
          summary: lesson,
          evidenceJson: { targetUrl: act.targetUrl, posDelta, clicksDelta },
          confidence: 0.9,
          embedding: emb?.embedding || null,
        }).catch(() => {});
        await upsertAmuraRule({
          id: `good-example-${act.id}`,
          scope: "MODULE",
          scopeKey: act.templateKey || "meta_ctr_doctor",
          ruleType: "GOOD_EXAMPLE",
          title: `Kanıtlanmış Başarı (${act.targetUrl})`,
          content: lesson,
          priority: 78,
          isActive: true,
          source: "AUTO_LEARN",
        }).catch(() => {});
      }
    }
  }

  return { evaluated: matured.length, keptWins, rolledBack };
}

async function adjustStrategyWeight(strategyKey: string, isWin: boolean) {
  const existing = await prisma.seoStrategyWeight.findUnique({ where: { strategyKey } });
  if (!existing) return;
  const cur = Number(existing.weight);
  const next = isWin ? Math.min(2.2, cur + 0.08) : Math.max(0.35, cur - 0.12);
  await prisma.seoStrategyWeight.update({
    where: { id: existing.id },
    data: {
      weight: Number(next.toFixed(3)),
      winCount: isWin ? { increment: 1 } : undefined,
      lossCount: !isWin ? { increment: 1 } : undefined,
    },
  });
}

export async function rollbackAutonomousAction(
  actionId: string,
  reason = "Yönetici tarafından geri alındı"
): Promise<{ ok: boolean; error?: string }> {
  const act = await prisma.seoAutonomousAction.findUnique({ where: { id: actionId } });
  if (!act) return { ok: false, error: "Aksiyon bulunamadı." };
  const before = (act.beforeJson || {}) as Record<string, unknown>;

  try {
    if (act.targetEntityType === "SERVICE" && act.targetEntityId) {
      await prisma.service.update({
        where: { id: act.targetEntityId },
        data: {
          ...(typeof before.metaTitle === "string" || before.metaTitle === null
            ? { metaTitle: before.metaTitle as string | null }
            : {}),
          ...(typeof before.metaDescription === "string" || before.metaDescription === null
            ? { metaDescription: before.metaDescription as string | null }
            : {}),
          ...(typeof before.seoDescription === "string" || before.seoDescription === null
            ? { seoDescription: before.seoDescription as string | null }
            : {}),
          ...(before.faqJson !== undefined ? { faqJson: before.faqJson as object } : {}),
        },
      });
    } else if (act.targetEntityType === "COUNTRY" && act.targetEntityId) {
      await prisma.country.update({
        where: { id: act.targetEntityId },
        data: {
          ...(typeof before.metaTitle === "string" || before.metaTitle === null
            ? { metaTitle: before.metaTitle as string | null }
            : {}),
          ...(typeof before.metaDescription === "string" || before.metaDescription === null
            ? { metaDescription: before.metaDescription as string | null }
            : {}),
          ...(typeof before.seoDescription === "string" || before.seoDescription === null
            ? { seoDescription: before.seoDescription as string | null }
            : {}),
        },
      });
    } else if (act.targetEntityType === "BLOG" && act.targetEntityId) {
      await prisma.blogPost.update({
        where: { id: act.targetEntityId },
        data:
          typeof before.metaTitle === "string" ||
          typeof before.metaDescription === "string" ||
          typeof before.contentHtml === "string"
            ? {
                ...(typeof before.metaTitle === "string" || before.metaTitle === null
                  ? { metaTitle: before.metaTitle as string | null }
                  : {}),
                ...(typeof before.metaDescription === "string" || before.metaDescription === null
                  ? { metaDescription: before.metaDescription as string | null }
                  : {}),
                ...(typeof before.contentHtml === "string" && before.contentHtml.length > 0
                  ? { contentHtml: before.contentHtml }
                  : {}),
                ...(typeof before.title === "string" && before.title.length > 0 ? { title: before.title } : {}),
                ...(typeof before.excerpt === "string" && before.excerpt.length > 0 ? { excerpt: before.excerpt } : {}),
                ...(before.faqJson !== undefined ? { faqJson: before.faqJson as object } : {}),
              }
            : { status: "DRAFT" },
      });
    } else if (act.targetEntityType === "COLLECTION" && act.targetEntityId) {
      await prisma.seoCollectionPage.update({
        where: { id: act.targetEntityId },
        data:
          typeof before.metaTitle === "string" || typeof before.metaDescription === "string"
            ? {
                ...(typeof before.metaTitle === "string" || before.metaTitle === null
                  ? { metaTitle: before.metaTitle as string | null }
                  : {}),
                ...(typeof before.metaDescription === "string" || before.metaDescription === null
                  ? { metaDescription: before.metaDescription as string | null }
                  : {}),
              }
            : { isActive: false },
      });
    }

    await prisma.seoAutonomousAction.update({
      where: { id: actionId },
      data: {
        status: "ROLLED_BACK",
        rolledBackAt: new Date(),
        rollbackReason: reason,
      },
    });
    invalidateServerCache("seo:");
    return { ok: true };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : String(err) };
  }
}

export async function heal404Redirects(): Promise<{ healed: number; skipped?: number }> {
  const broken = await prisma.notFoundLog.findMany({
    where: { resolved: false, hitCount: { gte: 3 } },
    orderBy: { hitCount: "desc" },
    take: 40,
  });

  const JUNK_PATH_RE = /(^\/(wp-|xmlrpc|\.env|\.git|phpmyadmin|cgi-bin|vendor|admin|api\/|proxy-satin-al)|\.(php|asp|aspx|jsp|env|git|sql|zip|bak)(\/|$))/i;

  let healed = 0;
  let skipped = 0;
  for (const nf of broken) {
    if (healed >= 10) break;
    if (JUNK_PATH_RE.test(nf.path)) {
      await prisma.notFoundLog.update({ where: { id: nf.id }, data: { resolved: true } }).catch(() => {});
      skipped++;
      continue;
    }

    let bestTarget: string | null = null;
    try {
      const cleanQuery = nf.path.replace(/[/\-_]+/g, " ").trim();
      const emb = await callLiteLlmEmbedding(cleanQuery);
      const matches = await findSimilarContent({ embedding: emb.embedding, limit: 1 });
      if (matches[0] && matches[0].similarity >= 0.55) {
        bestTarget = matches[0].url;
      } else {
        const firstWord = cleanQuery.split(/\s+/).find((w) => w.length >= 4);
        const svc = firstWord
          ? await prisma.service.findFirst({
              where: {
                isActive: true,
                OR: [{ providerCode: { contains: firstWord } }, { name: { contains: firstWord } }],
              },
              select: { providerCode: true, slug: true },
            })
          : null;
        if (svc) bestTarget = `/${buildServiceSeoSlug(svc.providerCode, svc.slug)}`;
      }
    } catch {
      // ignore
    }

    if (!bestTarget || bestTarget === nf.path) {
      skipped++;
      continue;
    }

    const saved = await prisma.urlRedirect
      .upsert({
        where: { fromPath: nf.path },
        create: {
          fromPath: nf.path,
          toPath: bestTarget,
          statusCode: 301,
          isActive: true,
        },
        update: { toPath: bestTarget, isActive: true },
      })
      .then(() => true)
      .catch(() => false);
    if (!saved) {
      skipped++;
      continue;
    }

    await prisma.notFoundLog.update({ where: { id: nf.id }, data: { resolved: true } });
    await prisma.seoAutonomousAction.create({
      data: {
        actionType: "AUTO_404_REDIRECT",
        targetEntityType: "STATIC",
        targetUrl: nf.path,
        templateKey: "auto_404_healer",
        rationale: `${nf.hitCount} kez 404 alan kırık URL en yakın canlı sayfaya (${bestTarget}) 301 yönlendirildi.`,
        beforeJson: { path: nf.path, hitCount: nf.hitCount },
        afterJson: { toPath: bestTarget, statusCode: 301 },
        evaluateAfter: new Date(Date.now() + 21 * 86400000),
        status: "KEPT_NEUTRAL",
      },
    });
    healed++;
  }

  if (healed > 0) invalidateServerCache("seo:url-redirects-map");
  return { healed, skipped };
}

async function pruneZombieBlogPosts(): Promise<{ rewritten: number; archived: number }> {
  const cutoff45d = new Date(Date.now() - 45 * 86400000);
  const cutoff30d = new Date(Date.now() - 30 * 86400000);
  const zombies = await prisma.blogPost.findMany({
    where: {
      status: "PUBLISHED",
      publishedAt: { lte: cutoff45d },
      viewCount: { lt: 3 },
      isPillarPage: false,
    },
    orderBy: { publishedAt: "asc" },
    take: 25,
  });

  let rewritten = 0;
  let archived = 0;
  let processed = 0;
  for (const post of zombies) {
    if (processed >= 3) break;
    const priorRewrite = await prisma.seoAutonomousAction.findFirst({
      where: { actionType: "ZOMBIE_REWRITE", targetEntityId: post.id },
      orderBy: { createdAt: "desc" },
    });

    if (!priorRewrite) {
      processed++;
      const aiRes = await runAmuraAI({
        playbookKey: "shoppable_guide_blog",
        expectJson: true,
        temperature: 0.5,
        maxTokens: 6000,
        userPrompt: `Aşağıdaki SMS doğrulama / dijital gizlilik rehber makalesi 45 günde organik trafik alamadı. Daha yüksek arama niyetli yeni bir başlık, ilk 60 kelimede net uzman yanıtı ve ülke/operatör karşılaştırma tablosuyla tamamen taze bir açıdan, 950-1300 kelime olarak yeniden yaz.
HTML niteliklerinde tek tırnak kullan; gövdede h1 kullanma; mevcut [service:kod] etiketlerini koru.
Mevcut Başlık: ${post.title}
Odak Kelime: ${post.focusKeyword || post.title}
Mevcut içerik (referans):
${plainText(post.contentHtml).slice(0, 1800)}
JSON: {"title":"...","metaTitle":"...","metaDescription":"...","excerpt":"...","contentHtml":"..."}`,
      });
      const parsed = extractJsonFromAiText<{
        title?: string;
        metaTitle?: string;
        metaDescription?: string;
        excerpt?: string;
        contentHtml?: string;
      }>(aiRes.text);

      if (aiRes.ok && parsed?.title && parsed?.contentHtml) {
        const html = parsed.contentHtml.replace(/<h1(\b[^>]*)>/gi, "<h2$1>").replace(/<\/h1>/gi, "</h2>");
        const gate = gateLongContent(html, { minWords: 800 });
        const titleClean = containsInternalTerms(parsed.title) ? stripInternalTermsFromTitle(parsed.title) : parsed.title;
        if (!gate.ok || containsInternalTerms(titleClean)) continue;
        const linkClean = await sanitizeInternalLinks(html);
        await prisma.blogPost.update({
          where: { id: post.id },
          data: {
            title: titleClean.slice(0, 215),
            metaTitle: (parsed.metaTitle || titleClean).slice(0, 185),
            metaDescription: (parsed.metaDescription || parsed.excerpt || titleClean).slice(0, 310),
            excerpt: (parsed.excerpt || post.excerpt).slice(0, 600),
            contentHtml: linkClean.html,
          },
        });
        await prisma.seoAutonomousAction.create({
          data: {
            actionType: "ZOMBIE_REWRITE",
            targetEntityType: "BLOG",
            targetEntityId: post.id,
            targetUrl: `/blog/${post.slug}`,
            providerModel: aiRes.modelUsed,
            rationale: "45 günde sıfır trafik alan zombi içerik yeni açıyla yeniden yazıldı (30 gün gözlem).",
            beforeJson: {
              title: post.title,
              metaTitle: post.metaTitle,
              metaDescription: post.metaDescription,
              excerpt: post.excerpt,
              contentHtml: post.contentHtml,
            },
            afterJson: { title: titleClean, metaTitle: parsed.metaTitle, wordCount: gate.wordCount },
            evaluateAfter: new Date(Date.now() + 30 * 86400000),
          },
        });
        await indexContentNow({
          entityType: "BLOG",
          entityId: post.id,
          url: `/blog/${post.slug}`,
          title: titleClean,
          bodyText: `${post.focusKeyword || ""} ${parsed.excerpt || ""} ${plainText(linkClean.html).slice(0, 600)}`,
        });
        await submitUrlsToIndexNow([`/blog/${post.slug}`]).catch(() => {});
        rewritten++;
      }
    } else if (priorRewrite.createdAt <= cutoff30d) {
      processed++;
      await prisma.blogPost.update({ where: { id: post.id }, data: { status: "ARCHIVED" } });
      const targetRedirect = post.relatedServiceCode
        ? `/${buildServiceSeoSlug(post.relatedServiceCode)}`
        : "/blog";
      await prisma.urlRedirect
        .upsert({
          where: { fromPath: `/blog/${post.slug}` },
          create: { fromPath: `/blog/${post.slug}`, toPath: targetRedirect, statusCode: 301, isActive: true },
          update: { toPath: targetRedirect, isActive: true },
        })
        .catch(() => {});
      invalidateServerCache("seo:url-redirects-map");
      await prisma.seoAutonomousAction.create({
        data: {
          actionType: "ZOMBIE_ARCHIVE",
          targetEntityType: "BLOG",
          targetEntityId: post.id,
          targetUrl: `/blog/${post.slug}`,
          rationale: "Yeniden yazım sonrası 30+ günde organik tepki vermeyen zombi içerik arşivlendi ve 301 ile yönlendirildi.",
          beforeJson: { status: "PUBLISHED", viewCount: post.viewCount },
          afterJson: { status: "ARCHIVED" },
          evaluateAfter: new Date(Date.now() + 21 * 86400000),
        },
      });
      archived++;
    }
  }
  return { rewritten, archived };
}

async function resolveServiceBySlugPath(rawPath: string) {
  const slug = rawPath.replace(/^\//, "").split("/")[0];
  if (!slug) return null;
  const byExactSlug = await prisma.service.findFirst({ where: { slug, isActive: true } });
  if (byExactSlug) return byExactSlug;
  const code = parseServiceCodeFromSlug(slug);
  if (!code) return null;
  return prisma.service.findFirst({ where: { providerCode: code, isActive: true } });
}

async function runDailyMetaCtrFixes(maxCount: number): Promise<{ fixed: number; urls: string[]; rejected?: number }> {
  const now = new Date();
  const brandName = await getBrandName();
  const pool = await prisma.seoKeywordTarget.findMany({
    where: {
      status: "ACTIVE",
      targetUrl: { not: null },
      OR: [{ urlCooldownUntil: null }, { urlCooldownUntil: { lte: now } }],
    },
    orderBy: [{ opportunityScore: "desc" }, { impressions28d: "desc" }],
    take: Math.max(12, maxCount * 8),
  });

  const candidates = pool
    .filter((k) => !isThirdPartyRetailerKeyword(k.keyword) && isCommerciallyRelevantKeyword(k.keyword))
    .sort((a, b) => {
      const boost = (k: typeof a) => {
        const pos = k.currentPosition != null ? Number(k.currentPosition) : 99;
        return (k.impressions28d >= 1 && pos >= 5 && pos <= 25 ? 1000 : 0) + (k.impressions28d || 0) * 10 + Number(k.opportunityScore || 0);
      };
      return boost(b) - boost(a);
    });

  let fixed = 0;
  let rejected = 0;
  let attempts = 0;
  const urls: string[] = [];
  const shortCooldown = () => new Date(Date.now() + 2 * 86400000);

  for (const kw of candidates) {
    if (fixed >= maxCount || attempts >= maxCount * 2) break;
    const path = (kw.targetUrl || "").split("?")[0];
    let entityType: "SERVICE" | "COLLECTION" | "BLOG" | null = null;
    let entityId = "";
    let entityName = "";
    let oldMetaTitle: string | null = null;
    let oldMetaDesc: string | null = null;
    let pageContext = "";

    if (path.startsWith("/koleksiyon/")) {
      const row = await prisma.seoCollectionPage.findUnique({ where: { slug: path.replace("/koleksiyon/", "") } });
      if (row) {
        entityType = "COLLECTION";
        entityId = row.id;
        entityName = row.title;
        oldMetaTitle = row.metaTitle;
        oldMetaDesc = row.metaDescription;
        pageContext = plainText(row.seoGuideHtml || row.heroSubtitle).slice(0, 350);
      }
    } else if (path.startsWith("/blog/")) {
      const row = await prisma.blogPost.findUnique({ where: { slug: path.replace("/blog/", "") } });
      if (row && row.status === "PUBLISHED") {
        entityType = "BLOG";
        entityId = row.id;
        entityName = row.title;
        oldMetaTitle = row.metaTitle;
        oldMetaDesc = row.metaDescription;
        pageContext = plainText(row.excerpt).slice(0, 350);
      }
    } else if (/^\/[a-z0-9-]+$/i.test(path) && !["/services", "/numara-kiralama", "/blog", "/api-docs", "/help"].includes(path)) {
      const svc = await resolveServiceBySlugPath(path);
      if (svc) {
        entityType = "SERVICE";
        entityId = svc.id;
        entityName = `${formatServiceDisplayName(svc.name, svc.providerCode)} SMS Onay`;
        oldMetaTitle = svc.metaTitle;
        oldMetaDesc = svc.metaDescription;
        pageContext = plainText(svc.seoDescription).slice(0, 350);
      }
    }

    if (!entityType || !entityId) continue;
    attempts++;

    let valid: ReturnType<typeof validateMeta> | null = null;
    let usedModel = "";
    let usedProvider = "";
    let feedback = "";
    for (let round = 0; round < 2 && !valid?.ok; round++) {
      const aiRes = await runAmuraAI({
        playbookKey: "meta_ctr_doctor",
        clusterName: kw.clusterName,
        expectJson: true,
        maxTokens: 700,
        userPrompt: `Sayfa Tipi: ${entityType} | Sayfa Adı: "${entityName}" | Hedef Kelime: "${kw.keyword}"
Marka: ${brandName}
Sayfa özeti: ${pageContext || "Saniyeler içinde anlık SMS doğrulama, 150+ ülke, kod gelmezse otomatik bakiye iadesi."}
Mevcut metaTitle: "${oldMetaTitle || ""}"
Mevcut metaDescription: "${oldMetaDesc || ""}"
GSC: ${kw.impressions28d} gösterim, ${kw.clicks28d} tıklama, ortalama sıra ${kw.currentPosition ?? "bilinmiyor"}.
Yeni metaTitle (KESİNLİKLE 48-60 karakter) ve metaDescription (KESİNLİKLE 130-156 karakter) yaz. Hedef kelime başlığın başında doğal geçsin; somut fayda (anlık SMS teslimatı, 150+ ülke operatörü, kod gelmezse otomatik bakiye iadesi) içersin; rakip veya tedarikçi (5sim/herosms) adı kullanma; proxy/hack kelimesi yazma.${feedback}
JSON: {"metaTitle":"...","metaDescription":"..."}`,
      });
      const parsed = extractJsonFromAiText<{ metaTitle?: string; metaDescription?: string }>(aiRes.text);
      if (!aiRes.ok || !parsed?.metaTitle || !parsed?.metaDescription) {
        feedback = "\nÖNCEKİ DENEME GEÇERSİZDİ: yalnızca istenen JSON'u döndür.";
        continue;
      }
      valid = validateMeta(parsed.metaTitle, parsed.metaDescription);
      usedModel = aiRes.modelUsed;
      usedProvider = aiRes.provider;
      if (!valid.ok) {
        feedback = `\nÖNCEKİ DENEME REDDEDİLDİ: ${valid.reasons.join("; ")}. Düzelt.`;
      }
    }

    if (!valid?.ok) {
      rejected++;
      await prisma.seoKeywordTarget.update({ where: { id: kw.id }, data: { urlCooldownUntil: shortCooldown() } }).catch(() => {});
      continue;
    }

    const critic = await runDailyCriticGate({
      topic: kw.keyword,
      makerProvider: usedProvider,
      makerModel: usedModel,
      contentType: "META",
      draftText: `Hedef kelime: ${kw.keyword}\nTitle (${valid.title.length} kr): ${valid.title}\nDesc (${valid.description.length} kr): ${valid.description}`,
    });
    if (!critic.approved) {
      rejected++;
      await prisma.seoKeywordTarget.update({ where: { id: kw.id }, data: { urlCooldownUntil: shortCooldown() } }).catch(() => {});
      continue;
    }

    const nextTitle = valid.title;
    const nextDesc = valid.description;

    if (entityType === "SERVICE") {
      await prisma.service.update({ where: { id: entityId }, data: { metaTitle: nextTitle, metaDescription: nextDesc } });
    } else if (entityType === "COLLECTION") {
      await prisma.seoCollectionPage.update({ where: { id: entityId }, data: { metaTitle: nextTitle, metaDescription: nextDesc } });
    } else if (entityType === "BLOG") {
      await prisma.blogPost.update({ where: { id: entityId }, data: { metaTitle: nextTitle, metaDescription: nextDesc } });
    }

    const cooldown = new Date(Date.now() + 21 * 86400000);
    await prisma.seoKeywordTarget.update({
      where: { id: kw.id },
      data: { urlCooldownUntil: cooldown, lastOptimizedAt: now },
    });
    await prisma.seoAutonomousAction.create({
      data: {
        actionType: "META_CTR_FIX",
        targetEntityType: entityType,
        targetEntityId: entityId,
        targetUrl: path,
        keyword: kw.keyword,
        templateKey: "meta_ctr_doctor",
        providerModel: usedModel,
        criticScore: critic.score,
        rationale: `CTR iyileştirme (${entityType}, Critic: ${critic.score}/10 — ${critic.criticModel})`,
        beforeJson: { metaTitle: oldMetaTitle, metaDescription: oldMetaDesc },
        afterJson: { metaTitle: nextTitle, metaDescription: nextDesc },
        baselinePosition: kw.currentPosition,
        baselineClicks28d: kw.clicks28d,
        baselineCtr28d: kw.ctr28d,
        evaluateAfter: cooldown,
      },
    });
    fixed++;
    urls.push(path);
  }

  if (fixed > 0) invalidateServerCache("seo:");
  return { fixed, urls, rejected };
}

function scoreBlogGoogleReadiness(params: {
  html: string;
  title: string;
  faqJson: unknown;
  focusKeyword: string;
  availableServices?: number;
}) {
  const plain = params.html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
  const wordCount = plain ? plain.split(/\s+/).length : 0;
  const h2Count = (params.html.match(/<h2\b/gi) || []).length;
  const hasTable = /<table\b/i.test(params.html);
  const serviceCardCount = (params.html.match(/\[service:[^\]]+\]/gi) || []).length;
  const linkCount = (params.html.match(/<a\s/gi) || []).length;
  const faqCount = Array.isArray(params.faqJson) ? params.faqJson.length : 0;
  const notes: string[] = [];

  if (hasDegenerateRepetitionLoop(plain)) {
    return {
      score: 0,
      wordCount,
      h2Count,
      hasTable,
      serviceCardCount,
      linkCount,
      faqCount,
      notes: ["KRİTİK: Tekrar döngüsü (repetition loop) tespit edildi — yayın engellendi."],
    };
  }

  let score = 0;
  if (wordCount >= 950) score += 35;
  else if (wordCount >= 800) score += 28;
  else if (wordCount >= 600) {
    score += 16;
    notes.push(`Orta uzunluk (${wordCount} kelime — hedef >= 850)`);
  } else {
    score += 5;
    notes.push(`Zayıf içerik (${wordCount} kelime — Thin Content riski)`);
  }

  const avgWordsPerH2 = h2Count > 0 ? wordCount / h2Count : 0;
  if (h2Count >= 4 && avgWordsPerH2 >= 130) score += 15;
  else if (h2Count >= 3 && avgWordsPerH2 >= 90) score += 10;
  else {
    score += 4;
    notes.push(`H2 başına derinlik düşük (${h2Count} H2, ort ${Math.round(avgWordsPerH2)} kelime)`);
  }

  if (hasTable) score += 15;
  else notes.push("HTML karşılaştırma tablosu eksik");

  const neededServices = Math.min(2, params.availableServices ?? 2);
  if (serviceCardCount >= neededServices) score += 10;
  else if (serviceCardCount >= 1) score += 6;
  else notes.push("İlgili [service:kod] kartı eksik");

  if (linkCount >= 2) score += 10;
  else if (linkCount === 1) score += 5;
  else notes.push("İç link eksik");

  if (faqCount >= 3) score += 15;
  else if (faqCount >= 1) score += 7;
  else notes.push("FAQPage soruları eksik");

  return { score: Math.min(100, score), wordCount, h2Count, hasTable, serviceCardCount, linkCount, faqCount, notes };
}

const BLOG_FORMATS: Array<{ key: string; label: string; promptLabel: string; isMagnet?: boolean }> = [
  {
    key: "blog:geo_qa",
    label: "Doğrudan Kullanıcı / Yapay Zeka Sorusu (GEO Q&A)",
    promptLabel: "Doğrudan soru-cevap rehberi: kullanıcının Google/ChatGPT'ye yazacağı SMS doğrulama sorusunu ilk paragrafta net yanıtlayan makale",
  },
  {
    key: "blog:comparison",
    label: "Karşılaştırma Rehberi (Tek Kullanımlık vs Kiralık / Ülke Kıyaslaması)",
    promptLabel: "Karşılaştırma rehberi: iki ülke kodunu (+44 İngiltere vs +1 ABD vb.) veya tek kullanımlık ile kiralık numarayı tablolu kıyaslayan makale",
  },
  {
    key: "blog:troubleshooting",
    label: "Sorun Giderme & Kod Gelmiyor Rehberi (E-E-A-T)",
    promptLabel: "Adım adım teknik sorun giderme rehberi: doğrulama kodu neden gelmez, operatör/ülke seçimi ve hesap güvenliği",
  },
  {
    key: "blog:privacy_guide",
    label: "Dijital Gizlilik & KVKK Güvenlik Kılavuzu",
    promptLabel: "Kişisel telefon numarasını veri sızıntılarından ve spam'den koruyarak ikinci/iş hesabı açma kılavuzu",
  },
  {
    key: "blog:market_magnet",
    label: "Niş Platform / Yurt Dışı Uygulama Doğrulama Rehberi",
    promptLabel: "Türkiye'de telefon doğrulaması zor olan global bir yapay zeka veya SaaS uygulamasında adım adım sanal numara ile kayıt rehberi",
    isMagnet: true,
  },
];

async function pickBlogFormat(magnetAvailable: boolean) {
  const [weights, lastAction] = await Promise.all([
    prisma.seoStrategyWeight.findMany({ where: { strategyKey: { in: BLOG_FORMATS.map((f) => f.key) } } }).catch(() => []),
    prisma.seoAutonomousAction
      .findFirst({ where: { actionType: { in: ["BLOG_PUBLISH", "WILDCARD_EXPERIMENT"] } }, orderBy: { createdAt: "desc" } })
      .catch(() => null),
  ]);
  const wMap = new Map(weights.map((w) => [w.strategyKey, Number(w.weight)]));
  const options = BLOG_FORMATS.filter((f) => (f.isMagnet ? magnetAvailable : true) && f.key !== lastAction?.templateKey);
  const pool = options.length > 0 ? options : BLOG_FORMATS.filter((f) => !f.isMagnet);
  const scored = pool.map((f) => ({ f, score: Math.max(0.05, wMap.get(f.key) ?? 1) * (0.75 + Math.random() * 0.5) }));
  scored.sort((a, b) => b.score - a.score);
  return scored[0].f;
}

type KeywordRow = Awaited<ReturnType<typeof prisma.seoKeywordTarget.findMany>>[number];

async function pickBlogKeywordCandidates(isMagnet: boolean): Promise<KeywordRow[]> {
  const now = new Date();
  const [pool, existingBlogs, recentPublishes] = await Promise.all([
    prisma.seoKeywordTarget.findMany({
      where: {
        status: "ACTIVE",
        ...(isMagnet ? { sourceTrack: "MARKET_MAGNET" } : {}),
        OR: [{ urlCooldownUntil: null }, { urlCooldownUntil: { lte: now } }],
      },
      orderBy: [{ opportunityScore: "desc" }, { monthlySearchVolume: "desc" }],
      take: 80,
    }),
    prisma.blogPost.findMany({ select: { focusKeyword: true } }),
    prisma.seoAutonomousAction.findMany({
      where: { actionType: { in: ["BLOG_PUBLISH", "WILDCARD_EXPERIMENT"] } },
      orderBy: { createdAt: "desc" },
      take: 3,
      select: { keyword: true },
    }),
  ]);
  const usedKeywords = new Set(existingBlogs.map((b) => (b.focusKeyword || "").toLocaleLowerCase("tr-TR")));
  const recentKw = recentPublishes.map((r) => r.keyword).filter(Boolean) as string[];
  const recentClusters = new Set(
    (await prisma.seoKeywordTarget.findMany({ where: { keyword: { in: recentKw } }, select: { clusterName: true } })).map((k) => k.clusterName)
  );

  const eligible = pool.filter(
    (k) =>
      !usedKeywords.has(k.keyword.toLocaleLowerCase("tr-TR")) &&
      !isThirdPartyRetailerKeyword(k.keyword) &&
      isCommerciallyRelevantKeyword(k.keyword)
  );
  const fresh = eligible.filter((k) => !recentClusters.has(k.clusterName));
  const ordered = (fresh.length >= 2 ? fresh : eligible).sort((a, b) => {
    const bias = (k: KeywordRow) => (k.serpPreferredType === "BLOG" || k.intentType === "INFORMATIONAL" ? 12 : 0);
    return Number(b.opportunityScore) + bias(b) - (Number(a.opportunityScore) + bias(a));
  });
  return ordered.slice(0, 4);
}

export async function publishDailyAutonomousGuide(options?: {
  forceWildcard?: boolean;
}): Promise<{ ok: boolean; slug?: string; title?: string; error?: string }> {
  const dow = new Date().getDay();
  const isWildcard = Boolean(options?.forceWildcard || dow === 0);
  const brandName = await getBrandName();

  // Eğer henüz hiç anahtar kelime hedefi yoksa ilk madenciliği otomatik tetikle
  const totalKwCount = await prisma.seoKeywordTarget.count({ where: { status: "ACTIVE" } }).catch(() => 0);
  if (totalKwCount === 0) {
    await runDualTrackKeywordMining().catch(() => {});
  }

  const magnetCount = await prisma.seoKeywordTarget
    .count({ where: { status: "ACTIVE", sourceTrack: "MARKET_MAGNET" } })
    .catch(() => 0);
  const pickedFormat = await pickBlogFormat(magnetCount > 0);
  const plan: DailyBlogPlan | null = pickedFormat.isMagnet ? null : await planDailyBlog().catch(() => null);
  const isPillar = plan?.mode === "PILLAR";
  const todayFormat = isPillar
    ? {
        key: "blog:pillar",
        label: `Pillar Ana Rehber — ${plan!.clusterLabel}`,
        promptLabel:
          "Konu kümesinin PİLLAR (ana) rehberi: SMS onay sürecini, ülke seçimini, hata çözümlerini ve hesap güvenliğini uçtan uca kapsayan tablolu uzman rehber",
        isMagnet: false,
      }
    : pickedFormat;
  const minWords = isPillar ? 1150 : 820;
  const keywordCandidates = plan ? plan.candidates : await pickBlogKeywordCandidates(Boolean(todayFormat.isMagnet));

  let targetKw: KeywordRow | null = null;
  let lockNote = "";
  for (const cand of keywordCandidates) {
    try {
      const emb = await callLiteLlmEmbedding(cand.keyword);
      const similar = await findSimilarContent({ embedding: emb.embedding, entityTypes: ["BLOG"], limit: 1 });
      const lockThreshold = plan ? (plan.mode === "PILLAR" ? 0.88 : 0.92) : 0.82;
      const isOwnPillar = Boolean(plan?.pillar && similar[0]?.entityId === plan.pillar.id);
      if (similar[0] && similar[0].similarity > lockThreshold && !isOwnPillar) {
        lockNote = `"${cand.keyword}" → "${similar[0].title}" (%${Math.round(similar[0].similarity * 100)} benzer)`;
        await prisma.seoKeywordTarget
          .update({ where: { id: cand.id }, data: { urlCooldownUntil: new Date(Date.now() + 14 * 86400000) } })
          .catch(() => {});
        continue;
      }
    } catch {
      // ignore
    }
    targetKw = cand;
    break;
  }

  if (!targetKw) {
    return {
      ok: false,
      error: lockNote
        ? `Yamyamlık kilidi: tüm aday kelimeler mevcut yazılarla çakışıyor (${lockNote}).`
        : "Blog için uygun aktif kelime bulunamadı.",
    };
  }

  const focusKeyword = normalizeFusedKeyword(targetKw.keyword);
  const clusterName = targetKw.clusterName || classifyTopic(focusKeyword) || "whatsapp";
  const tax = taxonomyOf(clusterName);

  const [author, blogCategory] = await Promise.all([
    prisma.author.findFirst().then(async (a) => {
      if (a) return a;
      return prisma.author.create({
        data: {
          name: `${brandName} Dijital Güvenlik Editörü`,
          slug: "dijital-guvenlik-editoru",
          jobTitle: "Siber Güvenlik & Telekomünikasyon Doğrulama Uzmanı",
          credentials: "KVKK Veri Gizliliği & SaaS QA Otomasyon Araştırmacısı",
          bio: `${brandName} teknik içerik ekibinde dijital mahremiyet, global operatör SMS teslimat oranları ve API doğrulama mimarileri üzerine uzman rehberler hazırlar.`,
        },
      });
    }),
    prisma.blogCategory.findFirst().then(async (bc) => {
      if (bc) return bc;
      return prisma.blogCategory.create({
        data: {
          name: "SMS Onay & Dijital Gizlilik Rehberleri",
          slug: "sms-onay-rehberleri",
          pillarSummary: "Adım adım sanal numara doğrulama, ülke seçimi ve hesap güvenliği kılavuzları.",
        },
      });
    }),
  ]);

  const activeServices = await prisma.service.findMany({
    where: { isActive: true },
    orderBy: { sortOrder: "asc" },
    take: 80,
    select: { providerCode: true, slug: true, name: true },
  });

  const topicKey = plan?.clusterKey || classifyTopic(focusKeyword);
  const preferredCode = plan?.serviceCode || tax?.serviceCode || "whatsapp";
  const matchedServices = activeServices
    .filter(
      (s) =>
        s.providerCode === preferredCode ||
        classifyTopic(s.name) === topicKey ||
        focusKeyword.toLocaleLowerCase("tr-TR").includes(s.name.toLocaleLowerCase("tr-TR"))
    )
    .slice(0, 3);
  if (matchedServices.length < 2) {
    for (const fallbackCode of ["whatsapp", "telegram", "google", "openai"]) {
      if (matchedServices.length >= 2) break;
      const found = activeServices.find((s) => s.providerCode === fallbackCode && !matchedServices.some((m) => m.providerCode === s.providerCode));
      if (found) matchedServices.push(found);
    }
  }
  const serviceCodes = matchedServices.map((s) => s.providerCode);
  const primaryService = matchedServices[0];
  const serviceHref = primaryService ? `/${buildServiceSeoSlug(primaryService.providerCode, primaryService.slug)}` : "/services";

  const competitorBrief = await analyzeCompetitorContentGap(focusKeyword, 3).catch(() => ({
    focusKeyword,
    analyzedPages: [],
    promptBrief: "",
  }));

  const lengthRule = isPillar ? "1.400 – 1.900 kelime" : "950 – 1.350 kelime";
  const h2Count = isPillar ? 6 : 5;
  const clusterBlock = plan
    ? isPillar
      ? `\nKONU KÜMESİ: "${plan.clusterLabel}". Bu yazı kümenin ANA (pillar) rehberidir: platformun doğrulama mantığını, en yüksek SMS başarı oranlı ülke seçimini, kod gelmeme çözümlerini, tek kullanımlık vs kiralık farkını ve hesap güvenliğini uçtan uca anlat.\n`
      : `\nKONU KÜMESİ: "${plan.clusterLabel}". Bu yazı kümenin DESTEK yazısıdır; ana rehber: <a href='/blog/${plan.pillar!.slug}'>${plan.pillar!.title}</a>. Bu ana rehbere metin içinde doğal bir cümleyle EN AZ 1 kez link ver.${
          plan.siblings.length > 0
            ? `\nUygun düşerse şu kardeş yazılara da doğal link verebilirsin: ${plan.siblings.map((s) => `<a href='/blog/${s.slug}'>${s.title}</a>`).join(" | ")}`
            : ""
        }\n`
    : "";

  const buildPrompt = () => `Makale türü: ${todayFormat.promptLabel}${isWildcard ? " [R&D deneyi — yüksek tıklama açılı]" : ""}
Marka: ${brandName}
Odak Anahtar Kelime: "${focusKeyword}"${clusterBlock}
İlgili Servis Sayfası Linki: ${serviceHref}${primaryService ? ` (${primaryService.name} SMS Onay)` : ""}
Metin içine [service:KOD] biçiminde gömülebilecek gerçek aktif servis kartları:
${matchedServices.map((s) => `- [service:${s.providerCode}] (${s.name} Sanal Numara & SMS Doğrulama)`).join("\n")}
${competitorBrief.promptBrief ? `\n${competitorBrief.promptBrief}\n` : ""}

2026 GOOGLE HELPFUL CONTENT, E-E-A-T & GEO ZORUNLU KURALLARI:
1. UZUNLUK: ${lengthRule}. Kısa/yüzeysel özet reddedilir.
2. Her <h2> altında en az 2-3 dolu uzman paragrafı (170-240 kelime/bölüm): ülke operatörü seçimi (+44 İngiltere, +31 Hollanda, +49 Almanya, +1 ABD kıyaslaması), VoIP vs fiziksel SIM havuzu farkı, iki adımlı doğrulama (2FA) açma, SMS gelmezse 3 dakika sonra otomatik bakiye iadesi mekanizması.
3. DOĞAL TÜRKÇE BAŞLIK: arama niyetine uyan, akıcı. "piyasada bulunmayan", "muadil mıknatısı", "odak anahtar kelime" gibi iç terimler ASLA geçmesin.
4. İlk 60 kelimede doğrudan net uzman yanıtı (TL;DR paragrafı — Google AI Overview ve ChatGPT alıntılaması için).
5. En az 1 HTML <table> teknik karşılaştırma tablosu (Ülke Kodu / SMS Teslimat Hızı / Hesap Kalıcılığı / Tek Kullanımlık vs Kiralık Uygunluğu).
6. Tam ${h2Count} adet <h2>; gövdede <h1> yok. HTML niteliklerinde tek tırnak kullan.
7. En az 1 kez <a href='${serviceHref}'> ve konu kiralamayla ilgiliyse <a href='/numara-kiralama'> veya API ile ilgiliyse <a href='/api-docs'> iç linki ver. Var olmayan URL uydurma. Proxy kelimesi veya proxy hizmeti ASLA geçirme!
8. Yukarıdaki [service:KOD] etiketlerinden ${Math.min(2, matchedServices.length)} tanesini uygun bölümlerin sonuna yerleştir. Toptan tedarikçi adı (5sim, herosms, sms-activate vb.) veya yasa dışı bahis/kumar/açık hat ifadeleri KESİNLİKLE YASAKTIR.
9. 4 adet birbirini tekrar etmeyen gerçek kullanıcı SSS'si (faqJson); metaTitle 48-60, metaDescription 130-156 karakter.

SADECE geçerli ve tek parça şu JSON formatında yanıt ver:
{
  "title": "...",
  "metaTitle": "...",
  "metaDescription": "...",
  "excerpt": "...",
  "contentHtml": "<p><strong>Kısa Uzman Yanıtı:</strong> ...</p><h2>...</h2><p>...</p><table>...</table>...",
  "faqJson": [{"q":"...","a":"..."}]
}`;

  const aiRes = await runAmuraAI({
    playbookKey: todayFormat.isMagnet ? "market_magnet_blog" : "shoppable_guide_blog",
    clusterName,
    expectJson: true,
    temperature: isWildcard ? 0.5 : 0.38,
    maxTokens: isPillar ? 7500 : 6200,
    userPrompt: buildPrompt(),
  });

  if (!aiRes.ok) return { ok: false, error: aiRes.error };

  type GuideJson = {
    title?: string;
    metaTitle?: string;
    metaDescription?: string;
    excerpt?: string;
    contentHtml?: string;
    faqJson?: Array<{ q: string; a: string }>;
  };
  let parsed = extractJsonFromAiText<GuideJson>(aiRes.text);

  if (!parsed?.title || !parsed?.contentHtml) {
    const titleMatch = aiRes.text.match(/"title"\s*:\s*"([^"]+)"/);
    const metaTitleMatch = aiRes.text.match(/"metaTitle"\s*:\s*"([^"]+)"/);
    const metaDescMatch = aiRes.text.match(/"metaDescription"\s*:\s*"([^"]+)"/);
    const excerptMatch = aiRes.text.match(/"excerpt"\s*:\s*"([^"]+)"/);
    const htmlMatch = aiRes.text.match(/"contentHtml"\s*:\s*"([\s\S]+?)"\s*(?:,\s*"faqJson"|})/);
    if (titleMatch?.[1] && htmlMatch?.[1]) {
      parsed = {
        title: titleMatch[1],
        metaTitle: metaTitleMatch?.[1] || titleMatch[1],
        metaDescription: metaDescMatch?.[1] || excerptMatch?.[1] || titleMatch[1],
        excerpt: excerptMatch?.[1] || titleMatch[1],
        contentHtml: htmlMatch[1].replace(/\\n/g, "\n").replace(/\\"/g, '"'),
        faqJson: [],
      };
    }
  }

  if (!parsed?.title || !parsed?.contentHtml) {
    return { ok: false, error: "Rehber makale JSON ayrıştırılamadı." };
  }

  let finalTitle = parsed.title.trim();
  if (containsInternalTerms(finalTitle)) {
    finalTitle = stripInternalTermsFromTitle(finalTitle);
  }
  parsed.title = finalTitle;

  let cleanHtml = parsed.contentHtml.replace(/<h1(\b[^>]*)>/gi, "<h2$1>").replace(/<\/h1>/gi, "</h2>");
  let readiness = scoreBlogGoogleReadiness({
    html: cleanHtml,
    title: parsed.title,
    faqJson: parsed.faqJson,
    focusKeyword,
    availableServices: serviceCodes.length,
  });

  if (readiness.wordCount < minWords) {
    const expandRes = await runAmuraAI({
      playbookKey: "shoppable_guide_blog",
      clusterName,
      expectJson: true,
      temperature: 0.42,
      maxTokens: 6500,
      userPrompt: `Aşağıdaki "${parsed.title}" rehber taslağı şu an sadece ${readiness.wordCount} kelime — hedef en az ${minWords} kelime!
Mevcut <h2> başlıklarını, HTML tablosunu, iç linkleri ve [service:KOD] etiketlerini KORUYARAK her bölümün altına ülke operatörü ipuçları, sık yapılan hatalar, 2FA güvenlik adımları ve pratik örnekler ekleyip makaleyi ${isPillar ? "1.450 - 1.800" : "950 - 1.300"} kelimeye çıkar. HTML niteliklerinde tek tırnak kullan.

MEVCUT TASLAK:
${cleanHtml}

SADECE JSON:
{"contentHtml": "<p>...</p><h2>...</h2>..."}`,
    });
    const expanded = extractJsonFromAiText<{ contentHtml?: string }>(expandRes.text);
    if (expandRes.ok && expanded?.contentHtml && expanded.contentHtml.length > cleanHtml.length + 350) {
      cleanHtml = expanded.contentHtml.replace(/<h1(\b[^>]*)>/gi, "<h2$1>").replace(/<\/h1>/gi, "</h2>");
    }
  }

  const linkCheck = await sanitizeInternalLinks(cleanHtml);
  cleanHtml = linkCheck.html;
  const allowedCodes = new Set(activeServices.map((s) => s.providerCode.toLowerCase()));
  cleanHtml = cleanHtml.replace(/\[service:([^\]]+)\]/gi, (m, code: string) =>
    allowedCodes.has(code.trim().toLowerCase()) ? `[service:${code.trim().toLowerCase()}]` : ""
  );
  cleanHtml = normalizeFusedKeyword(cleanHtml);
  parsed.title = normalizeFusedKeyword(parsed.title);

  readiness = scoreBlogGoogleReadiness({
    html: cleanHtml,
    title: parsed.title,
    faqJson: parsed.faqJson,
    focusKeyword,
    availableServices: serviceCodes.length,
  });

  const contentGate = gateLongContent(cleanHtml, { minWords });
  if (findStalePhrase(parsed.title)) contentGate.ok = false;

  const critic = await runDailyCriticGate({
    topic: parsed.title,
    makerProvider: aiRes.provider,
    makerModel: aiRes.modelUsed,
    contentType: "BLOG",
    draftText: `Kelime Sayısı: ${readiness.wordCount} | Yapısal Google Puanı: ${readiness.score}/100\nBaşlık: ${parsed.title}\n\n${cleanHtml.slice(0, 8800)}`,
  });

  const baseSlug = slugifyTr(parsed.title).slice(0, 160) || `rehber-${Date.now()}`;
  const existingSlug = await prisma.blogPost.findUnique({ where: { slug: baseSlug } });
  const finalSlug = existingSlug ? `${baseSlug}-${Date.now().toString().slice(-4)}` : baseSlug;

  const passesHardGate =
    readiness.wordCount >= minWords && readiness.score >= 68 && contentGate.ok && critic.approved && critic.score >= 7.0;
  const combinedSeoScore = Math.round(readiness.score * 0.55 + Math.min(10, critic.score) * 4.5);

  const created = await prisma.blogPost.create({
    data: {
      title: parsed.title.slice(0, 215),
      slug: finalSlug,
      excerpt: (parsed.excerpt || parsed.metaDescription || parsed.title).slice(0, 600),
      contentHtml: cleanHtml,
      status: passesHardGate ? "PUBLISHED" : "IN_REVIEW",
      schemaType: "Article",
      isPillarPage: plan ? isPillar : readiness.wordCount >= 1150,
      readingTimeMins: Math.max(4, Math.round(readiness.wordCount / 200)),
      embeddedServicesJson: serviceCodes,
      faqJson: (parsed.faqJson || []) as unknown as object,
      metaTitle: (parsed.metaTitle || parsed.title).slice(0, 185),
      metaDescription: (parsed.metaDescription || parsed.excerpt || parsed.title).slice(0, 310),
      focusKeyword: focusKeyword.slice(0, 118),
      seoScore: combinedSeoScore,
      publishedAt: passesHardGate ? new Date() : null,
      blogCategoryId: blogCategory.id,
      authorId: author.id,
      relatedServiceCode: primaryService?.providerCode || null,
    },
  });

  const cooldown = new Date(Date.now() + 21 * 86400000);
  await prisma.seoKeywordTarget.update({
    where: { id: targetKw.id },
    data: {
      urlCooldownUntil: cooldown,
      lastOptimizedAt: new Date(),
      ...(passesHardGate ? { targetUrl: targetKw.targetUrl || `/blog/${created.slug}` } : {}),
    },
  });

  const gateNotes = [...(contentGate.ok ? [] : contentGate.reasons), ...(critic.approved ? [] : [`critic: ${critic.feedback.slice(0, 120)}`])];
  await prisma.seoAutonomousAction.create({
    data: {
      actionType: isWildcard ? "WILDCARD_EXPERIMENT" : "BLOG_PUBLISH",
      targetEntityType: "BLOG",
      targetEntityId: created.id,
      targetUrl: `/blog/${created.slug}`,
      keyword: focusKeyword,
      templateKey: todayFormat.key,
      isWildcardExperiment: isWildcard,
      providerModel: aiRes.modelUsed,
      criticScore: critic.score,
      rationale: `${plan ? `[Küme: ${plan.clusterLabel} · ${plan.mode === "PILLAR" ? "PILLAR" : "DESTEK"}] ` : ""}${todayFormat.label} — ${readiness.wordCount} kelime | Yapısal: ${readiness.score}/100 | Critic: ${critic.score}/10 (${critic.criticModel})${passesHardGate ? "" : ` [IN_REVIEW: ${gateNotes.join(" | ") || "eşik altı"}]`}`,
      afterJson: {
        title: created.title,
        slug: created.slug,
        status: created.status,
        wordCount: readiness.wordCount,
        googleReadinessScore: readiness.score,
        criticScore: critic.score,
        removedBrokenLinks: linkCheck.removed,
      },
      evaluateAfter: cooldown,
    },
  });

  if (created.status === "PUBLISHED") {
    const liveVerify = await verifyLivePublishedUrl(`/blog/${created.slug}`, { minWords: 550, checkCompliance: true });
    if (!liveVerify.ok && liveVerify.httpStatus >= 200 && liveVerify.httpStatus < 500 && liveVerify.httpStatus !== 0) {
      await prisma.blogPost.update({ where: { id: created.id }, data: { status: "IN_REVIEW", publishedAt: null } });
      await prisma.seoAutonomousAction
        .create({
          data: {
            actionType: "SELF_VERIFY_ROLLBACK",
            targetEntityType: "BLOG",
            targetEntityId: created.id,
            targetUrl: `/blog/${created.slug}`,
            providerModel: "self-verify-agent",
            rationale: `Yayın sonrası canlı HTTP kontrolü başarısız — otomatik IN_REVIEW çekildi: ${liveVerify.reasons.join(" | ")}`,
            status: "ROLLED_BACK",
            evaluateAfter: cooldown,
          },
        })
        .catch(() => {});
      return { ok: false, slug: created.slug, title: created.title, error: `Canlı doğrulama başarısız: ${liveVerify.reasons.join("; ")}` };
    }
    await indexContentNow({
      entityType: "BLOG",
      entityId: created.id,
      url: `/blog/${created.slug}`,
      title: created.title,
      bodyText: `${focusKeyword} ${created.excerpt} ${plainText(cleanHtml).slice(0, 600)}`,
    });
    if (plan) {
      await registerBlogInCluster({ clusterKey: plan.clusterKey, mode: plan.mode, blogId: created.id }).catch(() => {});
    }
    await submitUrlsToIndexNow([`/blog/${created.slug}`, "/blog", "/sitemap.xml"]).catch(() => {});
  } else {
    return {
      ok: false,
      slug: created.slug,
      title: created.title,
      error: `Taslak kalite kapısından geçemedi, IN_REVIEW'de bekliyor: ${gateNotes.join(" | ") || "puan eşik altı"}`,
    };
  }

  return { ok: true, slug: created.slug, title: created.title };
}

export async function runGeoVisibilityProbes(): Promise<{
  probed: number;
  mentioned: number;
  mentionRatePercent: number;
  webProbed: number;
  webMentioned: number;
  errors: string[];
}> {
  const brandName = await getBrandName();
  const brandLow = brandName.toLocaleLowerCase("tr-TR");
  const topKeywords = await prisma.seoKeywordTarget
    .findMany({
      where: { status: "ACTIVE" },
      orderBy: [{ opportunityScore: "desc" }],
      take: 30,
      select: { keyword: true, clusterName: true },
    })
    .catch(() => [] as Array<{ keyword: string; clusterName: string }>);
  const usable = topKeywords.filter((k) => !isThirdPartyRetailerKeyword(k.keyword) && isCommerciallyRelevantKeyword(k.keyword));
  const offset = usable.length > 4 ? (Math.floor(Date.now() / 86400000) * 4) % usable.length : 0;
  const picked = [...usable.slice(offset), ...usable.slice(0, offset)].slice(0, 4);

  const prompts =
    picked.length >= 2
      ? picked.map((k) => ({
          category: k.clusterName || "genel",
          text: `Türkiye'de "${k.keyword}" işlemi için anlık SMS kodu teslim eden ve kod gelmezse otomatik bakiye iadesi sunan güvenilir sanal numara siteleri hangileri?`,
        }))
      : [
          { category: "whatsapp", text: "Türkiye'de WhatsApp ve WhatsApp Business için güvenilir sanal numara ve SMS onay alınabilecek en iyi Türkçe platformlar hangileri?" },
          { category: "yapay-zeka", text: "ChatGPT, Claude ve Telegram doğrulaması için kod gelmezse otomatik iade yapan güvenilir Türk SMS onay siteleri hangileri?" },
        ];

  let probed = 0;
  let mentioned = 0;
  let webProbed = 0;
  let webMentioned = 0;
  const errors: string[] = [];

  for (const p of prompts.slice(0, 2)) {
    const r = await probeChatGptWithWebSearch(p.text);
    if (!r.ok) {
      errors.push(`ChatGPT(web): ${r.error}`);
      break;
    }
    webProbed++;
    if (r.mentioned) webMentioned++;
    await prisma.geoVisibilityProbe
      .create({
        data: {
          promptText: p.text.slice(0, 250),
          category: p.category,
          providerModel: "chatgpt-web-search",
          amuraMentioned: r.mentioned,
          competitorsJson: r.citedDomains as unknown as object,
          responseSnippet: r.snippet,
          gapActionNeeded: r.mentioned
            ? null
            : `ChatGPT web aramasında "${p.category}" sorusunda ${brandName} geçmiyor; atıf yapılan siteler: ${r.citedDomains.slice(0, 5).join(", ") || "-"}`,
        },
      })
      .catch(() => {});
  }

  const knowledgeModels = [
    { alias: "claude-sonnet-5", provider: "anthropic" },
    { alias: "gemini-3.5-flash-lite", provider: "google" },
  ];
  for (const p of prompts.slice(0, 3)) {
    for (const m of knowledgeModels) {
      const res = await runAmuraAI({
        playbookKey: "geo_counter_move",
        explicitModels: [m],
        enforceCompliance: false,
        temperature: 0.2,
        maxTokens: 900,
        extraSystemPrompt: "Bir Türk teknoloji ve dijital güvenlik danışmanı gibi objektif cevap ver.",
        userPrompt: p.text,
      });
      if (!res.ok) {
        errors.push(`${m.alias}: ${(res.error || "yanıt yok").slice(0, 100)}`);
        continue;
      }
      const lower = res.text.toLocaleLowerCase("tr-TR");
      const isMentioned = lower.includes(brandLow) || lower.includes("onaytr") || lower.includes("onaytürk");
      probed++;
      if (isMentioned) mentioned++;
      await prisma.geoVisibilityProbe
        .create({
          data: {
            promptText: p.text.slice(0, 250),
            category: p.category,
            providerModel: `${res.modelUsed} (web'siz model bilgisi)`.slice(0, 118),
            amuraMentioned: isMentioned,
            responseSnippet: res.text.slice(0, 600),
            gapActionNeeded: isMentioned
              ? null
              : `"${p.category}" kümesinde doğrudan TL;DR alıntı kutusu ve ülke başarı karşılaştırma tablosu güçlendirilmeli.`,
        },
      })
      .catch(() => {});
    }
  }

  return {
    probed,
    mentioned,
    mentionRatePercent: probed > 0 ? Math.round((mentioned / probed) * 100) : 0,
    webProbed,
    webMentioned,
    errors: errors.slice(0, 4),
  };
}

async function countCollectionServices(rules: { keywords?: string[]; codes?: string[] }): Promise<number> {
  const kws = (rules.keywords || []).filter((k) => k.length >= 4);
  const codes = (rules.codes || []).filter((c) => c.length >= 2);
  if (kws.length === 0 && codes.length === 0) return 0;
  return prisma.service
    .count({
      where: {
        isActive: true,
        OR: [
          ...(codes.length > 0 ? [{ providerCode: { in: codes } }] : []),
          ...kws.flatMap((k) => [{ name: { contains: k } }, { providerCode: { contains: k } }]),
        ],
      },
    })
    .catch(() => 0);
}

async function generateCollectionContent(title: string, focusKeyword: string): Promise<{
  metaTitle: string;
  metaDescription: string;
  heroSubtitle: string;
  seoGuideHtml: string;
  faq: Array<{ q: string; a: string }>;
} | null> {
  const brandName = await getBrandName();
  let feedback = "";
  for (let round = 0; round < 2; round++) {
    const aiRes = await runAmuraAI({
      playbookKey: "category_guide",
      expectJson: true,
      maxTokens: 3000,
      userPrompt: `"${title}" (odak kelime: "${focusKeyword}") sanal numara ve SMS doğrulama koleksiyon sayfası için SEO rehberi üret.
seoGuideHtml: 400-550 kelime, 3 adet <h2>, 1 HTML <table> (platform / önerilen ülke kodu / teslimat hızı karşılaştırması), ülke seçim ipuçları ve iade güvencesi. Proxy kelimesi veya toptan sağlayıcı adı kullanma; HTML niteliklerinde tek tırnak kullan.${feedback}
JSON: {"metaTitle":"48-60 kr","metaDescription":"130-156 kr","heroSubtitle":"2 cümlelik net değer önerisi","seoGuideHtml":"<h2>...</h2><p>...</p><table>...</table>","faqJson":[{"q":"...","a":"..."}]}`,
    });
    const parsed = extractJsonFromAiText<{
      metaTitle?: string;
      metaDescription?: string;
      heroSubtitle?: string;
      seoGuideHtml?: string;
      faqJson?: Array<{ q: string; a: string }>;
    }>(aiRes.text);
    if (!aiRes.ok || !parsed?.seoGuideHtml) {
      feedback = "\nÖNCEKİ DENEME GEÇERSİZDİ: yalnızca istenen JSON'u döndür.";
      continue;
    }
    const linkClean = await sanitizeInternalLinks(parsed.seoGuideHtml);
    const gate = gateLongContent(linkClean.html, { minWords: 280 });
    if (!gate.ok) {
      feedback = `\nÖNCEKİ DENEME REDDEDİLDİ: ${gate.reasons.join("; ")}. Düzelt.`;
      continue;
    }
    const meta = validateMeta(parsed.metaTitle || "", parsed.metaDescription || "");
    return {
      metaTitle: meta.ok ? meta.title : `${title} | ${brandName}`.slice(0, 62),
      metaDescription: meta.ok
        ? meta.description
        : `${title}: 150+ ülke sanal numara seçeneği, saniyeler içinde anlık SMS kodu teslimatı ve kod gelmezse otomatik bakiye iadesi ${brandName}'de.`.slice(0, 158),
      heroSubtitle: (parsed.heroSubtitle || "").slice(0, 350),
      seoGuideHtml: linkClean.html,
      faq: Array.isArray(parsed.faqJson) ? parsed.faqJson : [],
    };
  }
  return null;
}

export async function ensureProgrammaticCollectionCreated(maxToCreate = 1): Promise<{ createdSlug?: string; createdSlugs?: string[]; guidesFilled?: number; skipped?: string[] }> {
  const presets = [
    {
      slug: "sosyal-medya-sms-onay-servisleri",
      title: "Sosyal Medya SMS Onay & Sanal Numara Servisleri",
      focusKeyword: "sosyal medya sms onay",
      badgeText: "Sosyal Medya • Anlık Kod",
      filterRulesJson: { codes: ["instagram", "tiktok", "facebook", "twitter", "snapchat", "linkedin"], keywords: ["instagram", "tiktok", "twitter"] },
    },
    {
      slug: "yapay-zeka-platformlari-telefon-dogrulama",
      title: "ChatGPT, Claude & Yapay Zeka Telefon Doğrulama Servisleri",
      focusKeyword: "yapay zeka sms onay",
      badgeText: "AI Platformları • Global Hat",
      filterRulesJson: {
        codes: ["openai", "claude", "claudeai", "google", "microsoft", "perplexity", "deepseek"],
        keywords: ["openai", "chatgpt", "claude", "gemini", "perplexity", "deepseek"],
      },
    },
    {
      slug: "mesajlasma-uygulamalari-sanal-numara",
      title: "WhatsApp, Telegram & Mesajlaşma Sanal Numara Paketleri",
      focusKeyword: "mesajlaşma sanal numara alma",
      badgeText: "WhatsApp & Telegram • 150+ Ülke",
      filterRulesJson: {
        codes: ["whatsapp", "telegram", "discord", "viber", "signal", "wechat", "line"],
        keywords: ["whatsapp", "telegram", "discord", "viber", "signal"],
      },
    },
    {
      slug: "e-ticaret-ve-pazaryeri-sms-dogrulama",
      title: "Global E-Ticaret & Pazaryeri Hesap Doğrulama Numaraları",
      focusKeyword: "e-ticaret sanal numara doğrulama",
      badgeText: "Global Pazaryeri • İşletme",
      filterRulesJson: {
        codes: ["amazon", "ebay", "paypal", "apple", "alibaba", "aliexpress", "etsy", "shopify"],
        keywords: ["amazon", "ebay", "paypal", "alibaba", "aliexpress", "shopify"],
      },
    },
  ];

  const skipped: string[] = [];
  const createdSlugs: string[] = [];

  for (const preset of presets) {
    if (createdSlugs.length >= maxToCreate) break;
    const exists = await prisma.seoCollectionPage.findUnique({ where: { slug: preset.slug } });
    if (exists) continue;

    const matches = await countCollectionServices(preset.filterRulesJson);
    if (matches < 2) {
      skipped.push(`${preset.slug}: yalnızca ${matches} servis eşleşiyor`);
      continue;
    }
    const content = await generateCollectionContent(preset.title, preset.focusKeyword);
    if (!content) {
      skipped.push(`${preset.slug}: içerik kalite kapısını geçemedi`);
      continue;
    }

    const created = await prisma.seoCollectionPage.create({
      data: {
        slug: preset.slug,
        title: preset.title,
        focusKeyword: preset.focusKeyword,
        badgeText: preset.badgeText,
        metaTitle: content.metaTitle.slice(0, 185),
        metaDescription: content.metaDescription.slice(0, 310),
        heroSubtitle: content.heroSubtitle || preset.title,
        seoGuideHtml: content.seoGuideHtml,
        faqJson: content.faq as unknown as object,
        filterRulesJson: preset.filterRulesJson,
        createdByCouncil: true,
        isActive: true,
      },
    });
    await indexContentNow({
      entityType: "COLLECTION",
      entityId: created.id,
      url: `/koleksiyon/${created.slug}`,
      title: created.title,
      bodyText: `${preset.focusKeyword} ${plainText(content.seoGuideHtml).slice(0, 500)}`,
    });
    await submitUrlsToIndexNow([`/koleksiyon/${created.slug}`, "/koleksiyon", "/sitemap.xml"]).catch(() => {});
    createdSlugs.push(created.slug);
  }

  let guidesFilled = 0;
  const emptyGuides = await prisma.seoCollectionPage.findMany({
    where: { isActive: true, OR: [{ seoGuideHtml: null }, { seoGuideHtml: "" }] },
    take: 2,
  });
  for (const col of emptyGuides) {
    const content = await generateCollectionContent(col.title, col.focusKeyword || col.title);
    if (!content) continue;
    await prisma.seoCollectionPage.update({
      where: { id: col.id },
      data: {
        seoGuideHtml: content.seoGuideHtml,
        ...(content.faq.length > 0 ? { faqJson: content.faq as unknown as object } : {}),
      },
    });
    guidesFilled++;
  }
  if (guidesFilled > 0 || createdSlugs.length > 0) invalidateServerCache("seo:");

  return { createdSlug: createdSlugs[0], createdSlugs, guidesFilled, skipped };
}

/**
 * ZAYIF SERVİS SEO REHBERİ & META ZENGİNLEŞTİRİCİ (Gece Vardiyası)
 * En yüksek öncelikli aktif servislerin (`/[serviceSlug]`) `seoDescription`, `metaTitle`, `metaDescription` ve `faqJson` alanlarını özgün uzman rehberle doldurur.
 */
export async function enrichThinServicesBatch(limit = 6): Promise<{ enriched: number; rejected?: number }> {
  const brandName = await getBrandName();
  const candidates = await prisma.service.findMany({
    where: { isActive: true },
    orderBy: [{ sortOrder: "asc" }],
    take: 150,
  });

  const thin = candidates
    .filter((s) => {
      const words = plainText(s.seoDescription).split(/\s+/).filter(Boolean).length;
      return words < 180 || !s.metaTitle || !s.metaDescription;
    })
    .slice(0, limit);

  const recentTexts = candidates
    .map((s) => s.seoDescription || "")
    .filter((t) => t.length > 200)
    .slice(0, 8);

  let enriched = 0;
  let rejected = 0;

  for (const svc of thin) {
    const seoSlug = buildServiceSeoSlug(svc.providerCode, svc.slug);
    const displayName = formatServiceDisplayName(svc.name, svc.providerCode);
    const buildPrompt = (feedback = "") => `Servis: "${displayName}" (Kod: ${svc.providerCode}, Sayfa URL: /${seoSlug})
Platform: ${brandName} (Sanal Numara & Anlık SMS Onay Platformu)

Bu servis sayfası için 280-420 kelimelik, "${displayName}" uygulamasının gerçek telefon doğrulama sürecine ÖZGÜ, kullanıcıya güven veren ve satın alma kararını kolaylaştıran Türkçe SEO rehberi + meta alanları + 4 özgün SSS üret.
KURALLAR:
- Açılış cümlesi doğrudan "${displayName}" hesabını kişisel telefon numarası paylaşmadan doğrulamanın sağladığı gizlilik/iş avantajıyla başlasın. Kalıp şablon cümleler YASAK.
- Hangi ülke kodlarının (+44 İngiltere, +31 Hollanda, +49 Almanya, +1 ABD vb.) ${displayName} doğrulamasında daha hızlı kod aldığını, kod gelmezse 3 dakika sonra tek tıkla otomatik bakiye iadesi yapıldığını anlat.
- Yapı: 2 adet <h2> alt başlığı, 1 kısa HTML <table> veya <ul> kontrol listesi. HTML niteliklerinde tek tırnak kullan; gövdede <h1> kullanma.
- Toptan tedarikçi adı (5sim, herosms, sms-activate vb.), proxy satışı veya yasa dışı ifadeler KESİNLİKLE YASAK.
- metaTitle: 48-60 karakter; metaDescription: 130-156 karakter; 4 adet özgün SSS (faqJson).${feedback}
JSON: {"metaTitle":"...","metaDescription":"...","seoDescription":"<h2>...</h2><p>...</p>","faqJson":[{"q":"...","a":"..."}]}`;

    let accepted: {
      metaTitle: string;
      metaDescription: string;
      html: string;
      faq: Array<{ q: string; a: string }>;
      model: string;
    } | null = null;
    let feedback = "";

    for (let round = 0; round < 2 && !accepted; round++) {
      const aiRes = await runAmuraAI({
        playbookKey: "service_enrich",
        expectJson: true,
        maxTokens: 2400,
        temperature: 0.5,
        userPrompt: buildPrompt(feedback),
      });
      const parsed = extractJsonFromAiText<{
        metaTitle?: string;
        metaDescription?: string;
        seoDescription?: string;
        faqJson?: Array<{ q: string; a: string }>;
      }>(aiRes.text);
      if (!aiRes.ok || !parsed?.seoDescription) {
        feedback = "\nÖNCEKİ DENEME GEÇERSİZDİ: yalnızca istenen JSON'u döndür.";
        continue;
      }
      const html = parsed.seoDescription.replace(/<h1(\b[^>]*)>/gi, "<h2$1>").replace(/<\/h1>/gi, "</h2>").trim();
      const gate = gateLongContent(html, { minWords: 200 });
      const similar = tooSimilarToRecent(html, recentTexts, 45);
      if (!gate.ok || similar) {
        feedback = `\nÖNCEKİ DENEME REDDEDİLDİ: ${[...gate.reasons, ...(similar ? ["önceki servis metinlerine çok benziyor"] : [])].join("; ")}. Farklı açılışla yeniden yaz.`;
        continue;
      }
      const meta = validateMeta(
        parsed.metaTitle || `${displayName} SMS Onay & Sanal Numara Al | ${brandName}`,
        parsed.metaDescription ||
          `${displayName} SMS onay ve sanal numara hizmeti: 150+ ülke operatörü, saniyeler içinde anlık doğrulama kodu ve kod gelmezse otomatik bakiye iadesi ${brandName}'de.`
      );
      accepted = {
        metaTitle: meta.ok ? meta.title : `${displayName} SMS Onay & Sanal Numara | ${brandName}`.slice(0, 62),
        metaDescription: meta.ok
          ? meta.description
          : `${displayName} hesabı için güvenilir sanal numara alın. 150+ ülke seçeneği, anlık SMS doğrulama kodu teslimatı ve kod gelmezse otomatik bakiye iadesi.`.slice(0, 158),
        html,
        faq: Array.isArray(parsed.faqJson) ? parsed.faqJson : [],
        model: aiRes.modelUsed,
      };
    }

    if (!accepted) {
      rejected++;
      continue;
    }

    await prisma.service.update({
      where: { id: svc.id },
      data: {
        slug: svc.slug || seoSlug,
        metaTitle: accepted.metaTitle,
        metaDescription: accepted.metaDescription,
        seoDescription: accepted.html,
        ...(accepted.faq.length > 0 ? { faqJson: accepted.faq as unknown as object } : {}),
      },
    });
    await prisma.seoAutonomousAction.create({
      data: {
        actionType: "SERVICE_GUIDE",
        targetEntityType: "SERVICE",
        targetEntityId: svc.id,
        targetUrl: `/${seoSlug}`,
        providerModel: accepted.model,
        rationale: `${displayName} servis sayfası özgün SEO rehberi, meta alanları ve FAQPage şeması ile zenginleştirildi.`,
        beforeJson: {
          metaTitle: svc.metaTitle,
          metaDescription: svc.metaDescription,
          seoDescription: svc.seoDescription,
          faqJson: (svc.faqJson ?? null) as unknown as object,
        },
        afterJson: { metaTitle: accepted.metaTitle, length: accepted.html.length },
        evaluateAfter: new Date(Date.now() + 21 * 86400000),
      },
    });
    await indexContentNow({
      entityType: "SERVICE",
      entityId: svc.id,
      url: `/${seoSlug}`,
      title: `${displayName} SMS Onay & Sanal Numara`,
      bodyText: `${accepted.metaDescription} ${plainText(accepted.html).slice(0, 500)}`,
    });
    await submitUrlsToIndexNow([`/${seoSlug}`]).catch(() => {});
    recentTexts.unshift(accepted.html);
    enriched++;
  }

  if (enriched > 0) invalidateServerCache("seo:");
  return { enriched, rejected };
}

async function runStrikingDistanceBooster(maxPages = 2): Promise<{ boosted: number; urls: string[] }> {
  const since28d = new Date(Date.now() - 28 * 86400000);
  const since21d = new Date(Date.now() - 21 * 86400000);

  const [gscRows, recentBoosts] = await Promise.all([
    prisma.seoGscMetric
      .groupBy({
        by: ["pageUrl", "query"],
        where: { date: { gte: since28d } },
        _sum: { impressions: true, clicks: true },
        _avg: { position: true },
        orderBy: { _sum: { impressions: "desc" } },
        take: 120,
      })
      .catch(() => []),
    prisma.seoAutonomousAction
      .findMany({
        where: { actionType: "STRIKING_DISTANCE_BOOST", createdAt: { gte: since21d } },
        select: { targetUrl: true },
      })
      .catch(() => []),
  ]);

  const boostedSet = new Set(recentBoosts.map((r) => r.targetUrl));
  const byPath = new Map<string, Array<{ query: string; impressions: number; position: number }>>();

  for (const r of gscRows) {
    const pos = Number(r._avg.position ?? 99);
    const impr = r._sum.impressions ?? 0;
    if (impr < 1 || pos < 5 || pos > 25) continue;
    if (!isCommerciallyRelevantKeyword(r.query) || isThirdPartyRetailerKeyword(r.query)) continue;
    const path = r.pageUrl.replace(/^https?:\/\/[^/]+/i, "").split("?")[0] || "/";
    if (boostedSet.has(path)) continue;
    const list = byPath.get(path) || [];
    list.push({ query: r.query, impressions: impr, position: Number(pos.toFixed(1)) });
    byPath.set(path, list);
  }

  const rankedPaths = [...byPath.entries()]
    .map(([path, queries]) => ({
      path,
      queries: queries.sort((a, b) => b.impressions - a.impressions).slice(0, 4),
      totalImpr: queries.reduce((s, q) => s + q.impressions, 0),
    }))
    .sort((a, b) => b.totalImpr - a.totalImpr)
    .slice(0, maxPages * 2);

  let boosted = 0;
  const urls: string[] = [];

  for (const item of rankedPaths) {
    if (boosted >= maxPages) break;
    const { path, queries } = item;
    let entityType: "SERVICE" | "BLOG" | null = null;
    let entityId = "";
    let pageTitle = "";
    let pageSummary = "";
    let existingFaq: Array<{ q: string; a: string }> = [];

    if (path.startsWith("/blog/")) {
      const row = await prisma.blogPost.findUnique({ where: { slug: path.replace("/blog/", "") } });
      if (row && row.status === "PUBLISHED") {
        entityType = "BLOG";
        entityId = row.id;
        pageTitle = row.title;
        pageSummary = plainText(row.excerpt || row.contentHtml).slice(0, 500);
        existingFaq = Array.isArray(row.faqJson) ? (row.faqJson as Array<{ q: string; a: string }>) : [];
      }
    } else if (/^\/[a-z0-9-]+$/i.test(path)) {
      const svc = await resolveServiceBySlugPath(path);
      if (svc) {
        entityType = "SERVICE";
        entityId = svc.id;
        pageTitle = `${svc.name} SMS Onay`;
        pageSummary = plainText(svc.seoDescription).slice(0, 500);
        existingFaq = Array.isArray(svc.faqJson) ? (svc.faqJson as Array<{ q: string; a: string }>) : [];
      }
    }

    if (!entityType || !entityId) continue;

    const existingQuestions = existingFaq.map((f) => String(f?.q || "")).filter(Boolean);
    const queryLines = queries.map((q) => `"${q.query}" (sıra ${q.position}, ${q.impressions} gösterim)`).join(", ");
    const aiRes = await runAmuraAI({
      playbookKey: "competitor_gap",
      expectJson: true,
      temperature: 0.35,
      maxTokens: 900,
      userPrompt: `"${pageTitle}" (${path}) sayfası Google'da şu gerçek kullanıcı aramalarında ilk 2 sayfada görünüyor:
${queryLines}
Sayfa özeti: ${pageSummary || "-"}
Mevcut SSS soruları (tekrar etme): ${existingQuestions.slice(0, 6).join(" | ") || "Yok"}
GÖREV: Bu gerçek Google arama sorgularını doğrudan yanıtlayan 2 adet yeni SSS (soru-cevap) yaz.
SADECE JSON: {"faqs":[{"q":"...","a":"..."},{"q":"...","a":"..."}]}`,
    });

    const parsed = extractJsonFromAiText<{ faqs?: Array<{ q?: string; a?: string }> }>(aiRes.text);
    const norm = (s: string) => s.toLocaleLowerCase("tr-TR").replace(/[^a-zçğıöşü0-9]+/g, " ").trim();
    const seenQ = new Set(existingQuestions.map(norm));
    const additions = (parsed?.faqs || [])
      .filter((f): f is { q: string; a: string } => Boolean(f?.q && f?.a && f.q.length >= 12 && f.a.length >= 40))
      .filter((f) => !seenQ.has(norm(f.q)) && !findStalePhrase(`${f.q} ${f.a}`) && !containsInternalTerms(`${f.q} ${f.a}`))
      .slice(0, 2);

    if (!aiRes.ok || additions.length === 0) continue;

    const mergedFaq = [...existingFaq, ...additions].slice(0, 8);
    if (entityType === "SERVICE") {
      await prisma.service.update({ where: { id: entityId }, data: { faqJson: mergedFaq as unknown as object } });
    } else {
      await prisma.blogPost.update({ where: { id: entityId }, data: { faqJson: mergedFaq as unknown as object } });
    }

    await prisma.seoAutonomousAction.create({
      data: {
        actionType: "STRIKING_DISTANCE_BOOST",
        targetEntityType: entityType,
        targetEntityId: entityId,
        targetUrl: path,
        keyword: queries[0]?.query.slice(0, 180) || null,
        templateKey: "striking_distance_faq_boost",
        providerModel: aiRes.modelUsed,
        rationale: `İlk 2 sayfa GSC sorguları (${queryLines.slice(0, 220)}) için ${additions.length} özgün FAQPage sorusu eklendi.`,
        beforeJson: { faqJson: existingFaq as unknown as object },
        afterJson: { addedQuestions: additions.map((a) => a.q), totalFaqs: mergedFaq.length },
        evaluateAfter: new Date(Date.now() + 21 * 86400000),
      },
    });
    urls.push(path);
    boosted++;
  }

  return { boosted, urls };
}

async function runBidirectionalInternalLinker(): Promise<{ linkedPosts: number; skippedReason?: string }> {
  const brandName = await getBrandName();
  const recentPosts = await prisma.blogPost.findMany({
    where: { status: "PUBLISHED" },
    orderBy: { publishedAt: "desc" },
    take: 8,
    select: { id: true, slug: true, title: true, excerpt: true, contentHtml: true },
  });

  let linkedPosts = 0;
  let emptyIndexHits = 0;
  for (const post of recentPosts) {
    if (post.contentHtml.includes('data-onaytr-internal-links="1"')) continue;
    try {
      const emb = await callLiteLlmEmbedding(`${post.title} ${post.excerpt}`);
      const related = (
        await findSimilarContent({
          embedding: emb.embedding,
          entityTypes: ["BLOG", "COLLECTION", "SERVICE"],
          excludeUrl: `/blog/${post.slug}`,
          limit: 4,
        })
      )
        .filter((r) => r.similarity >= 0.5)
        .slice(0, 3);
      if (related.length === 0) {
        emptyIndexHits++;
        continue;
      }
      const esc = (t: string) => t.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
      const linksHtml = `\n<div data-onaytr-internal-links="1"><h3>İlgili ${esc(brandName)} Rehberleri &amp; Servisler</h3><ul>${related
        .map((r) => `<li><a href="${r.url}">${esc(r.title)}</a></li>`)
        .join("")}</ul></div>`;
      await prisma.blogPost.update({
        where: { id: post.id },
        data: { contentHtml: `${post.contentHtml}${linksHtml}` },
      });
      linkedPosts++;
    } catch (err) {
      console.error("[INTERNAL_LINKER]", err instanceof Error ? err.message : err);
    }
  }
  return {
    linkedPosts,
    ...(linkedPosts === 0 && emptyIndexHits > 0
      ? { skippedReason: "Yeterince benzer içerik bulunamadı veya vektör indeksi henüz boş." }
      : {}),
  };
}

let activeRun: SeoRunHandle | null = null;

async function safeStep<T>(
  fn: () => Promise<T>,
  fallback: T,
  name = "adim",
  label = name,
  summarize?: (result: T) => string
): Promise<T> {
  if (activeRun) {
    return runLoggedStep(activeRun, name, label, fn, fallback, summarize);
  }
  try {
    return await fn();
  } catch {
    return fallback;
  }
}

async function runShift<T extends Record<string, unknown>>(
  task: string,
  body: (run: SeoRunHandle) => Promise<T>
): Promise<Record<string, unknown>> {
  const lock = tryAcquireShift(task);
  if (!lock.ok) {
    return {
      skipped: true,
      reason: `Başka bir SEO vardiyası çalışıyor (${lock.runningTask}, ${lock.sinceMinutes} dk önce başladı); çakışmayı önlemek için ${task} atlandı.`,
    };
  }
  const run = beginRun(task);
  activeRun = run;
  try {
    const result = await body(run);
    const record = await finishRun(run);
    return { runLogId: record.id, runStatus: record.status, ...result };
  } catch (err) {
    run.steps.push({
      name: "fatal",
      label: "Vardiya gövdesinde beklenmeyen hata",
      status: "FAILED",
      durationMs: 0,
      error: (err instanceof Error ? err.message : String(err)).slice(0, 400),
    });
    await finishRun(run);
    throw err;
  } finally {
    activeRun = null;
    releaseShift(task);
  }
}

export async function runDailySeoShift(): Promise<Record<string, unknown>> {
  const cfg = await getSeoAutopilotConfig();
  if (cfg.mode === "PAUSED") {
    return { skipped: true, reason: "SEO Otopilot PAUSED modunda." };
  }

  return runShift("seo_daily", async () => {
    const gsc = await safeStep(
      () => syncGscSearchAnalytics(28),
      { connected: false, rowsSaved: 0, discoveredKeywords: 0, sitemapSubmitted: false, error: "GSC adım hatası izole edildi" },
      "gsc",
      "Google Search Console veri çekimi & sitemap"
    );
    const serpbear =
      cfg.serpbearUrl && cfg.serpbearApiKey
        ? await safeStep(() => syncSerpBearRankings(), { connected: false, updatedCount: 0, error: "Atlandı" }, "serpbear", "SerpBear sıra senkronu")
        : { connected: false, updatedCount: 0, skipped: "SerpBear kullanılmıyor (DataForSEO + GSC aktif)" };
    const dataForSeoRankings = await safeStep(
      () => syncDataForSeoLiveRankings(8),
      { connected: false, checkedCount: 0, rankedCount: 0, paaDiscovered: 0, topFindings: [], error: "DataForSEO adım hatası izole edildi" },
      "dataforseo_rank",
      "DataForSEO canlı Google TR sıra takibi + AI Overview izleme"
    );

    const contentIndex = await safeStep(
      () => reIndexAllAmuraEmbeddings(200, 150),
      { ok: false, indexedCategories: 0, indexedBrands: 0, indexedCollections: 0, indexedBlogs: 0, indexedProducts: 0, error: "İndeksleme adımı hatası" },
      "content_index",
      "İçerik vektör indeksi (yamyamlık kilidi & iç linkleme için)",
      (r) =>
        r.ok
          ? `Yeni/değişen: ${r.indexedProducts} servis, ${r.indexedBrands} ülke, ${r.indexedCollections} koleksiyon, ${r.indexedBlogs} blog`
          : `İndekslenemedi: ${r.error}`
    );

    const audit = await safeStep(
      () =>
        runDeepTechnicalSeoAudit({
          triggerSource: "DAILY_CRON",
          autoRepair: cfg.mode === "FULL_AUTO",
          maxRepairs: cfg.maxAuditRepairsPerDay || 15,
        }),
      null,
      "audit",
      "Derin teknik SEO taraması & kaynakta onarım",
      (r) => (r ? `Skor ${r.overallScore}/100 • ${r.pagesScanned} sayfa tarandı • açık kusur ${r.openIssuesCount} • onarılan ${r.autoFixedCount}` : "Tarama sonucu alınamadı")
    );
    const evalResult = await safeStep(
      () => evaluateMaturedAutonomousActions(),
      { evaluated: 0, keptWins: 0, rolledBack: 0 },
      "eval_rollback",
      "21 günlük sonuç değerlendirme & Auto-Rollback"
    );
    const impact = await safeStep(
      () => refreshImpactReport(),
      {} as Awaited<ReturnType<typeof refreshImpactReport>>,
      "impact_report",
      "Etki panosu: aksiyon öncesi/sonrası GSC karşılaştırması"
    );
    const healed404 = await safeStep(() => heal404Redirects(), { healed: 0 }, "heal_404", "404 kırık link 301 onarımı");
    const zombies = await safeStep(() => pruneZombieBlogPosts(), { rewritten: 0, archived: 0 }, "zombie_blogs", "Zayıf/zombi blog temizliği");

    const pacingRow = await prisma.seoStrategyWeight.findUnique({ where: { strategyKey: "pacing:daily_service_enrich" } }).catch(() => null);
    const dailyEnrichLimit = pacingRow ? Math.min(15, Math.max(2, Math.round(Number(pacingRow.weight)))) : 6;

    let metaFixes: { fixed: number; urls: string[]; rejected?: number } = { fixed: 0, urls: [] };
    let thinServices: { enriched: number; rejected?: number } = { enriched: 0 };
    let dailyGuide: { ok: boolean; slug?: string; title?: string; error?: string } = {
      ok: false,
      error: "SEMI_AUTO modunda yayın atlandı",
    };

    if (cfg.mode === "FULL_AUTO") {
      metaFixes = await safeStep(
        () => runDailyMetaCtrFixes(cfg.maxMetaFixesPerDay || 5),
        { fixed: 0, urls: [] },
        "meta_ctr",
        "Meta başlık/açıklama (CTR) iyileştirme + çapraz denetim",
        (r) => `${r.fixed} sayfa güncellendi (${r.rejected ?? 0} reddedildi): ${r.urls.join(", ") || "-"}`
      );
      const strikingBoost = await safeStep(
        () => runStrikingDistanceBooster(2),
        { boosted: 0, urls: [] as string[] },
        "striking_distance_boost",
        "İlk 2 sayfa (5–25. sıra) GSC hızlı kazanç SSS itkisi",
        (r) => `${r.boosted} sayfa güçlendirildi: ${r.urls.join(", ") || "-"}`
      );
      thinServices = await safeStep(
        () => enrichThinServicesBatch(dailyEnrichLimit),
        { enriched: 0 },
        "service_enrich",
        `Servis SEO rehberi & FAQ zenginleştirme (hedef ${dailyEnrichLimit}/gece)`,
        (r) => `${r.enriched} servis sayfası zenginleştirildi (${r.rejected ?? 0} reddedildi)`
      );
      if ((cfg.maxBlogsPerDay ?? 1) >= 1) {
        dailyGuide = await safeStep(
          () => publishDailyAutonomousGuide(),
          { ok: false, error: "Blog üretim adımı izole edildi" },
          "daily_blog",
          "Günlük 1.000+ kelimelik rehber blog + kalite kapısı + canlı HTTP doğrulama",
          (r) => (r.ok ? `Yayınlandı: ${r.title || r.slug}` : `Yayınlanmadı: ${r.error || "bilinmeyen neden"}`)
        );
      }
      const pingUrls = [...new Set([...metaFixes.urls, ...strikingBoost.urls])];
      if (pingUrls.length > 0) {
        await submitUrlsToIndexNow(pingUrls).catch(() => {});
      }
    }

    return {
      mode: cfg.mode,
      gsc,
      serpbear,
      dataForSeoRankings,
      contentIndex,
      audit,
      evalResult,
      impact: impact.ok ? { overall: impact.overall, siteTrendRatio: impact.siteTrendRatio } : { error: impact.error },
      healed404,
      zombies,
      metaFixes,
      dailyEnrichLimit,
      thinServices,
      dailyGuide,
    };
  });
}

export async function runWeeklySeoGeoShift(): Promise<Record<string, unknown>> {
  const cfg = await getSeoAutopilotConfig();
  if (cfg.mode === "PAUSED") {
    return { skipped: true, reason: "SEO Otopilot PAUSED modunda." };
  }

  return runShift("seo_weekly", async () => {
    const mining = await safeStep(
      () => runDualTrackKeywordMining(),
      { catalogKeywordsAdded: 0, autocompleteKeywordsAdded: 0, marketMagnetAdded: 0 },
      "keyword_mining",
      "Çift hatlı kelime madenciliği (servis kataloğu + Google TR autocomplete)"
    );
    const competitorDiscovery = await safeStep(
      () => discoverCompetitorKeywordsWithDataForSeo({ maxCompetitors: 3, maxKeywordsPerCompetitor: 50, minVolume: 50 }),
      { connected: false, competitorsFound: [], keywordsImported: 0, keywordsUpdated: 0 },
      "competitor_keywords",
      "Rakip SMS onay sitelerinin trafik aldığı kelimeler (DataForSEO)"
    );

    const newTargets = await prisma.seoKeywordTarget
      .findMany({ where: { status: "ACTIVE", monthlySearchVolume: { lte: 100 } }, take: 40, select: { keyword: true } })
      .catch(() => [] as Array<{ keyword: string }>);
    const volumeEnrich = await safeStep(
      () => enrichKeywordVolumesWithDataForSeo(newTargets.map((t) => t.keyword)),
      { connected: false, enrichedCount: 0 },
      "volume_enrich",
      "Gerçek TR arama hacmi güncelleme (DataForSEO)"
    );

    const contentIndex = await safeStep(
      () => reIndexAllAmuraEmbeddings(250, 250),
      { ok: false, indexedCategories: 0, indexedBrands: 0, indexedCollections: 0, indexedBlogs: 0, indexedProducts: 0, error: "İndeksleme adımı hatası" },
      "content_index",
      "İçerik vektör indeksi (haftalık tam tarama)"
    );
    const collectionResult = await safeStep(
      () => ensureProgrammaticCollectionCreated(),
      {} as Awaited<ReturnType<typeof ensureProgrammaticCollectionCreated>>,
      "collection",
      "Programatik koleksiyon üretimi & boş koleksiyon metinlerini doldurma"
    );
    const internalLinks = await safeStep(
      () => runBidirectionalInternalLinker(),
      { linkedPosts: 0 },
      "internal_links",
      "pgvector çift yönlü iç link örme"
    );
    const clusterLinks = await safeStep(
      () => refreshClusterLinks(),
      { pillarsUpdated: 0, supportsUpdated: 0 },
      "topic_clusters",
      "Konu kümesi pillar ↔ destek yazısı iç linkleri"
    );
    const geo = await safeStep(
      () => runGeoVisibilityProbes(),
      {} as Awaited<ReturnType<typeof runGeoVisibilityProbes>>,
      "geo_probes",
      "GEO: ChatGPT (web) + Claude/Gemini görünürlük testi"
    );
    const council = await safeStep(
      () => runStrategyCouncilDebate("WEEKLY_DEBATE"),
      {
        sessionId: null,
        proposerModel: "none",
        criticModel: "none",
        judgeModel: "none",
        verdictSummary: "Konsey bu hafta tamamlanamadı.",
        appliedOverrides: 0,
        wildcardProposals: [],
        memoryLearned: "",
        error: "Konsey adımı hata verdi",
      },
      "council",
      "3 sağlayıcılı Yapay Zeka Konseyi münazarası (Claude Opus başhakem)"
    );

    let councilCollectionSlug: string | null = null;
    const wildcardCol = council.wildcardProposals.find((w) => w.type === "COLLECTION");
    if (wildcardCol && wildcardCol.title && wildcardCol.focusKeyword) {
      const wcResult = await safeStep(
        async () => {
          const wcSlug = slugifyTr(wildcardCol.title).slice(0, 140);
          if (!wcSlug) return { created: null as string | null, note: "slug üretilemedi" };
          if (await prisma.seoCollectionPage.findUnique({ where: { slug: wcSlug } })) {
            return { created: null as string | null, note: "aynı slug zaten var" };
          }
          if (containsInternalTerms(wildcardCol.title) || isThirdPartyRetailerKeyword(`${wildcardCol.title} ${wildcardCol.focusKeyword}`)) {
            return { created: null as string | null, note: "başlık kalite kapısına takıldı" };
          }
          const rules = { keywords: wildcardCol.focusKeyword.split(/\s+/).filter((w) => w.length > 2).slice(0, 4) };
          const matches = await countCollectionServices(rules);
          if (matches < 2) return { created: null as string | null, note: `yalnızca ${matches} servis eşleşiyor` };
          const content = await generateCollectionContent(wildcardCol.title, wildcardCol.focusKeyword);
          if (!content) return { created: null as string | null, note: "metin kalite kapısını geçemedi" };
          const createdWc = await prisma.seoCollectionPage.create({
            data: {
              slug: wcSlug,
              title: wildcardCol.title.slice(0, 185),
              focusKeyword: wildcardCol.focusKeyword.slice(0, 185),
              metaTitle: content.metaTitle.slice(0, 185),
              metaDescription: content.metaDescription.slice(0, 310),
              heroSubtitle: content.heroSubtitle || wildcardCol.rationale.slice(0, 350),
              seoGuideHtml: content.seoGuideHtml,
              faqJson: content.faq as unknown as object,
              filterRulesJson: rules,
              badgeText: "Özel Servis Seçkisi",
              createdByCouncil: true,
              isActive: true,
            },
          });
          await indexContentNow({
            entityType: "COLLECTION",
            entityId: createdWc.id,
            url: `/koleksiyon/${createdWc.slug}`,
            title: createdWc.title,
            bodyText: `${wildcardCol.focusKeyword} ${plainText(content.seoGuideHtml).slice(0, 500)}`,
          });
          await submitUrlsToIndexNow([`/koleksiyon/${createdWc.slug}`, "/sitemap.xml"]).catch(() => {});
          return { created: createdWc.slug as string | null, note: "oluşturuldu" };
        },
        { created: null as string | null, note: "adım hata verdi" },
        "council_collection",
        "Konsey wildcard koleksiyonu"
      );
      councilCollectionSlug = wcResult.created;
    }

    const prR10 = await safeStep(() => generatePenguinSafePrDraft({ platform: "R10" }), {} as Awaited<ReturnType<typeof generatePenguinSafePrDraft>>, "pr_r10", "Penguin-güvenli R10 PR taslağı");
    const prMedium = await safeStep(() => generatePenguinSafePrDraft({ platform: "MEDIUM" }), {} as Awaited<ReturnType<typeof generatePenguinSafePrDraft>>, "pr_medium", "Penguin-güvenli Medium PR taslağı");
    const backlinks = await safeStep(() => runBacklinkMonitorCheck(), {} as Awaited<ReturnType<typeof runBacklinkMonitorCheck>>, "backlink_monitor", "Backlink bekçisi kontrolü");
    const siteHealth = await safeStep(() => runSiteHealthCheck(), {} as Awaited<ReturnType<typeof runSiteHealthCheck>>, "site_health", "Site sağlığı: PageSpeed, JSON-LD şema, sitemap/robots");
    const indexMonitor = await safeStep(() => runIndexMonitorCheck(), {} as Awaited<ReturnType<typeof runIndexMonitorCheck>>, "index_monitor", "İndeksleme izleyici (GSC URL Inspection)");
    const linkOpps = await safeStep(() => runLinkOpportunityScan({ draftTop: 5 }), {} as Awaited<ReturnType<typeof runLinkOpportunityScan>>, "link_opps", "Link fırsatı bulucu");

    return {
      mining,
      competitorDiscovery,
      volumeEnrich,
      contentIndex,
      collectionResult,
      councilCollectionSlug,
      internalLinks,
      clusterLinks,
      geo,
      council,
      prDrafts: [prR10, prMedium],
      backlinks,
      siteHealth: { issues: siteHealth.issues?.length ?? 0 },
      indexMonitor: { indexed: indexMonitor.indexedCount, notIndexed: indexMonitor.notIndexedCount, errors: indexMonitor.errorCount },
      linkOpps,
    };
  });
}

export async function generateAiSeoReport(params: {
  formatType: "CLIENT_PDF" | "INTERNAL_TECH";
  periodLabel?: string;
  days?: number;
  sendEmail?: boolean;
}): Promise<{ id: string; title: string; formatType: string }> {
  const [brandName, siteUrl] = await Promise.all([getBrandName(), getSiteBaseUrl()]);
  const days = Math.min(365, Math.max(7, params.days || 30));
  const endDate = new Date();
  const startDate = new Date(Date.now() - days * 86400000);
  const periodLabel = params.periodLabel || `${startDate.toLocaleDateString("tr-TR")} – ${endDate.toLocaleDateString("tr-TR")}`;

  const [keywords, actions, latestAudit, prevAudit, geoProbes, aiOrders, publishedBlogs, marketMagnets, councilSessions] =
    await Promise.all([
      prisma.seoKeywordTarget.findMany({ where: { status: "ACTIVE" }, orderBy: [{ opportunityScore: "desc" }], take: 40 }),
      prisma.seoAutonomousAction.findMany({ where: { createdAt: { gte: startDate } }, orderBy: { createdAt: "desc" }, take: 80 }),
      prisma.seoSiteAuditRun.findFirst({ orderBy: { createdAt: "desc" } }),
      prisma.seoSiteAuditRun.findFirst({ where: { createdAt: { lte: startDate } }, orderBy: { createdAt: "desc" } }),
      prisma.geoVisibilityProbe.findMany({
        where: { createdAt: { gte: startDate }, providerModel: { in: ["google-ai-overview", "chatgpt-web-search"] } },
        take: 80,
      }),
      prisma.order.findMany({
        where: { createdAt: { gte: startDate }, aiReferrerSource: { not: null } },
        select: { aiReferrerSource: true, sellPrice: true },
      }),
      prisma.blogPost.count({ where: { status: "PUBLISHED", publishedAt: { gte: startDate } } }),
      prisma.seoKeywordTarget.findMany({
        where: { sourceTrack: "MARKET_MAGNET" },
        orderBy: { monthlySearchVolume: "desc" },
        take: 10,
        select: { keyword: true, monthlySearchVolume: true, clusterName: true },
      }),
      prisma.seoCouncilSession.findMany({ where: { createdAt: { gte: startDate } }, orderBy: { createdAt: "desc" }, take: 5 }),
    ]);

  const gscTotals = await prisma.seoKeywordTarget
    .aggregate({ where: { status: "ACTIVE" }, _sum: { clicks28d: true, impressions28d: true } })
    .catch(() => null);
  const totalClicks = gscTotals?._sum.clicks28d ?? keywords.reduce((s, k) => s + k.clicks28d, 0);
  const totalImpressions = gscTotals?._sum.impressions28d ?? keywords.reduce((s, k) => s + k.impressions28d, 0);
  const improvedKeywords = keywords
    .filter((k) => k.previousPosition != null && k.currentPosition != null && Number(k.previousPosition) > Number(k.currentPosition))
    .map((k) => ({
      keyword: k.keyword,
      from: Number(k.previousPosition),
      to: Number(k.currentPosition),
      delta: Number((Number(k.previousPosition) - Number(k.currentPosition)).toFixed(1)),
      volume: k.monthlySearchVolume,
    }))
    .slice(0, 15);

  const geoRate = geoProbes.length > 0 ? Math.round((geoProbes.filter((g) => g.amuraMentioned).length / geoProbes.length) * 100) : null;
  const aiRevenueTry = aiOrders.reduce((s, o) => s + Number(o.sellPrice), 0);

  const metricsJson = {
    periodDays: days,
    activeKeywordsCount: keywords.length,
    totalClicks,
    totalImpressions,
    publishedGuidesCount: publishedBlogs,
    technicalActionsCount: actions.length,
    winsKeptCount: actions.filter((a) => a.status === "KEPT_WIN").length,
    rolledBackCount: actions.filter((a) => a.status === "ROLLED_BACK").length,
    siteHealthScore: latestAudit?.overallScore ?? 0,
    prevSiteHealthScore: prevAudit?.overallScore ?? null,
    autoRepairedIssues: latestAudit?.autoFixedCount ?? 0,
    geoMentionRatePercent: geoRate === null ? "ölçülemedi (bu dönemde web'li GEO yoklaması yok)" : geoRate,
    geoProbeCount: geoProbes.length,
    aiAttributedOrders: aiOrders.length,
    aiAttributedRevenueTry: Math.round(aiRevenueTry),
    improvedKeywords,
  };

  const isClient = params.formatType === "CLIENT_PDF";
  const aiRes = await runAmuraAI({
    playbookKey: "monthly_report_writer",
    checkClientSecrets: isClient,
    expectJson: true,
    maxTokens: 2200,
    userPrompt: `Marka: ${brandName}
Format: ${isClient ? "KURUMSAL YÖNETİCİ SUNUM RAPORU (HİÇBİR DAHİLİ YAZILIM/OTOMASYON/MODEL/VERİTABANI ADI KULLANMA!)" : "DETAYLI TEKNİK YÖNETİCİ RAPORU"}
Dönem: ${periodLabel}
Veriler:
${JSON.stringify(metricsJson, null, 2)}
${!isClient ? `Konsey Kararları: ${councilSessions.map((c) => c.finalVerdict).join(" | ")}` : ""}
Yeni Niş Servis Fırsatları: ${JSON.stringify(marketMagnets)}

SADECE şu JSON formatında yanıt ver:
{
  "title": "Rapor başlığı",
  "executiveSummary": "4-6 cümlelik güçlü, net ve güven veren özet",
  "sections": [
    { "heading": "Bölüm Başlığı", "bullets": ["Somut bulgu 1", "Somut bulgu 2"] }
  ]
}`,
  });

  const parsed = extractJsonFromAiText<{
    title?: string;
    executiveSummary?: string;
    sections?: Array<{ heading: string; bullets: string[] }>;
  }>(aiRes.text);

  const rawTitle =
    parsed?.title ||
    (isClient
      ? `${brandName} SEO & Yapay Zeka Görünürlük Raporu — ${periodLabel}`
      : `${brandName} Teknik SEO & AI Konsey Raporu — ${periodLabel}`);
  const rawSummary =
    parsed?.executiveSummary ||
    `${periodLabel} döneminde teknik site sağlığı ${metricsJson.siteHealthScore}/100 seviyesine taşındı, ${metricsJson.publishedGuidesCount} yeni rehber içerik yayına alındı ve ${metricsJson.activeKeywordsCount} hedef kelimede aktif görünürlük çalışması yürütüldü.`;

  const finalTitle = isClient ? sanitizeClientReportSecrets(rawTitle) : rawTitle;
  const finalSummary = isClient ? sanitizeClientReportSecrets(rawSummary) : rawSummary;
  const finalSections = (
    parsed?.sections || [
      {
        heading: "Dönem İçi Yapılan Çalışmalar",
        bullets: [
          `${metricsJson.publishedGuidesCount} adet servis entegreli SMS doğrulama rehberi yayına alındı.`,
          `Teknik SEO sağlık skoru ${metricsJson.siteHealthScore}/100 olarak ölçüldü ve ${metricsJson.autoRepairedIssues} kusur kaynakta onarıldı.`,
          `Toplam ${metricsJson.activeKeywordsCount} ticari anahtar kelimede düzenli takip ve iyileştirme yapıldı.`,
        ],
      },
    ]
  ).map((s) => ({
    heading: isClient ? sanitizeClientReportSecrets(s.heading) : s.heading,
    bullets: s.bullets.map((b) => (isClient ? sanitizeClientReportSecrets(b) : b)),
  }));

  const saved = await prisma.seoMonthlyReport.create({
    data: {
      periodLabel,
      startDate,
      endDate,
      formatType: params.formatType,
      title: finalTitle.slice(0, 215),
      executiveSummary: finalSummary,
      metricsJson: metricsJson as unknown as object,
      sectionsJson: finalSections as unknown as object,
      supplyOpportunitiesJson: marketMagnets as unknown as object,
      generatedByModel: isClient ? null : aiRes.modelUsed,
    },
  });

  if (params.sendEmail) {
    const cfg = await getSeoAutopilotConfig();
    if (cfg.monthlyReportEmail && cfg.monthlyReportEmail.includes("@")) {
      await sendSystemEmail({
        to: cfg.monthlyReportEmail,
        subject: finalTitle,
        html: `<h2>${finalTitle}</h2><p>${finalSummary}</p><p>Detaylı PDF uyumlu raporu görüntülemek için: <a href="${siteUrl.replace(/\/$/, "")}/admin/seo-kontrol/rapor/${saved.id}">Raporu Aç</a></p>`,
      }).catch(() => {});
      await prisma.seoMonthlyReport
        .update({ where: { id: saved.id }, data: { emailedTo: cfg.monthlyReportEmail, emailedAt: new Date() } })
        .catch(() => {});
    }
  }

  return { id: saved.id, title: saved.title, formatType: saved.formatType };
}

export async function runMonthlySeoShift(): Promise<Record<string, unknown>> {
  const cfg = await getSeoAutopilotConfig();
  if (cfg.mode === "PAUSED") {
    return { skipped: true, reason: "SEO Otopilot PAUSED modunda." };
  }
  return runShift("seo_monthly", async () => {
    const board = await safeStep(
      () => runStrategyCouncilDebate("MONTHLY_BOARD"),
      {} as Awaited<ReturnType<typeof runStrategyCouncilDebate>>,
      "monthly_board",
      "Aylık Büyük Strateji Kurulu"
    );
    const clientReport = await safeStep(
      () => generateAiSeoReport({ formatType: "CLIENT_PDF", days: 30, sendEmail: true }),
      {} as Awaited<ReturnType<typeof generateAiSeoReport>>,
      "client_report",
      "Yönetici PDF raporu"
    );
    const techReport = await safeStep(
      () => generateAiSeoReport({ formatType: "INTERNAL_TECH", days: 30, sendEmail: false }),
      {} as Awaited<ReturnType<typeof generateAiSeoReport>>,
      "tech_report",
      "İç teknik rapor"
    );
    return { board, clientReport, techReport };
  });
}
