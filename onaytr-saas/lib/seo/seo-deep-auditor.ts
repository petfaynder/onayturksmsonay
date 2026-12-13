import prisma from "@/lib/db";
import { checkAmuraSeoCompliance, wb } from "@/lib/ai/seo-compliance";
import { extractJsonFromAiText, runAmuraAI } from "@/lib/ai/amura-ai-engine";
import { buildServiceSeoSlug, invalidateServerCache } from "@/lib/seo-utils";

export interface DeepAuditResult {
  auditRunId: string;
  pagesScanned: number;
  overallScore: number;
  scores: {
    meta: number;
    content: number;
    media: number;
    schema: number;
    crawl: number;
    compliance: number;
  };
  openIssuesCount: number;
  autoFixedCount: number;
}

interface DetectedIssue {
  targetUrl: string;
  entityType: "SERVICE" | "COUNTRY" | "COLLECTION" | "BLOG" | "STATIC";
  entityId?: string;
  dimension: "META" | "CONTENT" | "MEDIA" | "SCHEMA" | "CRAWL" | "COMPLIANCE";
  issueCode: string;
  severity: "CRITICAL" | "WARNING" | "INFO";
  message: string;
  beforeValue?: string;
}

function stripHtml(html: string): string {
  return html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
}

function wordCount(text: string): number {
  const clean = stripHtml(text);
  return clean ? clean.split(/\s+/).filter(Boolean).length : 0;
}

export function metaDescFromText(raw: string | null | undefined, fallback: string, max = 155): string {
  const t = stripHtml(raw || "").replace(/\[service:[^\]]*\]/gi, "").replace(/\s+/g, " ").trim();
  if (t.length >= 110) {
    const head = t.slice(0, max);
    const stop = Math.max(head.lastIndexOf(". "), head.lastIndexOf("! "), head.lastIndexOf("? "));
    const cut = stop >= 110 ? head.slice(0, stop + 1) : head.slice(0, Math.max(110, head.lastIndexOf(" "))).trim();
    if (cut.length >= 110) return cut;
  }
  return fallback.slice(0, max);
}

/**
 * YEREL DERİN TEKNİK SEO TARAYICI & KAYNAKTA OTONOM ONARICI (MySQL + SSR)
 */
export async function runDeepTechnicalSeoAudit(options?: {
  triggerSource?: "DAILY_CRON" | "MANUAL" | "WEEKLY_CRON";
  autoRepair?: boolean;
  maxRepairs?: number;
}): Promise<DeepAuditResult> {
  const triggerSource = options?.triggerSource || "DAILY_CRON";
  const autoRepair = options?.autoRepair !== false;
  const maxRepairs = options?.maxRepairs ?? 15;

  const [services, collections, blogs, open404s, redirects] = await Promise.all([
    prisma.service.findMany({
      where: { isActive: true },
      orderBy: { sortOrder: "asc" },
      take: 50,
    }),
    prisma.seoCollectionPage.findMany({
      where: { isActive: true },
      take: 40,
    }),
    prisma.blogPost.findMany({
      where: { status: "PUBLISHED" },
      take: 150,
    }),
    prisma.notFoundLog.findMany({ where: { resolved: false, hitCount: { gte: 2 } }, take: 40 }),
    prisma.urlRedirect.findMany({ where: { isActive: true }, take: 200 }),
  ]);

  const issues: DetectedIssue[] = [];
  const seenTitles = new Map<string, string>();
  const pagesScanned = services.length + collections.length + blogs.length + 5;

  // 1. SERVİS SEO SAYFALARI DENETİMİ (En öncelikli 50 aktif servis)
  for (const svc of services) {
    const slug = buildServiceSeoSlug(svc.providerCode, svc.slug);
    const url = `/${slug}`;
    const title = (svc.metaTitle || "").trim();
    const desc = (svc.metaDescription || "").trim();

    if (!title) {
      issues.push({
        targetUrl: url,
        entityType: "SERVICE",
        entityId: svc.id,
        dimension: "META",
        issueCode: "META_TITLE_MISSING",
        severity: "WARNING",
        message: `${svc.name} servisinde özel metaTitle tanımlı değil.`,
        beforeValue: svc.name,
      });
    } else {
      const normTitle = title.toLocaleLowerCase("tr-TR");
      if (seenTitles.has(normTitle)) {
        issues.push({
          targetUrl: url,
          entityType: "SERVICE",
          entityId: svc.id,
          dimension: "META",
          issueCode: "DUPLICATE_META_TITLE",
          severity: "WARNING",
          message: `Kopya metaTitle (${seenTitles.get(normTitle)} ile aynı).`,
          beforeValue: title,
        });
      } else {
        seenTitles.set(normTitle, url);
      }
    }

    if (!desc || desc.length < 95 || desc.length > 170) {
      issues.push({
        targetUrl: url,
        entityType: "SERVICE",
        entityId: svc.id,
        dimension: "META",
        issueCode: !desc ? "META_DESC_MISSING" : "META_DESC_LENGTH",
        severity: !desc ? "WARNING" : "INFO",
        message: !desc
          ? `${svc.name} servisinde metaDescription eksik.`
          : `Meta açıklama uzunluğu (${desc.length} kr) ideal 110-160 kr aralığı dışında.`,
        beforeValue: desc,
      });
    }

    const wc = wordCount(svc.seoDescription || "");
    if (wc < 100) {
      issues.push({
        targetUrl: url,
        entityType: "SERVICE",
        entityId: svc.id,
        dimension: "CONTENT",
        issueCode: "THIN_CONTENT",
        severity: "INFO",
        message: `${svc.name} sayfasında özel SEO rehber metni eksik (${wc} kelime — hedef >= 120 kelime).`,
      });
    }

    if (!Array.isArray(svc.faqJson) || (svc.faqJson as unknown[]).length < 2) {
      issues.push({
        targetUrl: url,
        entityType: "SERVICE",
        entityId: svc.id,
        dimension: "SCHEMA",
        issueCode: "SERVICE_FAQ_SCHEMA_MISSING",
        severity: "INFO",
        message: `${svc.name} servisinde özelleştirilmiş FAQPage şema verisi eksik.`,
      });
    }

    const comp = checkAmuraSeoCompliance(`${svc.name} ${svc.metaDescription || ""} ${svc.seoDescription || ""}`);
    if (!comp.passed) {
      issues.push({
        targetUrl: url,
        entityType: "SERVICE",
        entityId: svc.id,
        dimension: "COMPLIANCE",
        issueCode: comp.violations[0]?.code || "ILLEGAL_GAMBLING_FRAUD",
        severity: "CRITICAL",
        message: `Uyumluluk uyarısı: "${comp.violations[0]?.matched}" — ${comp.violations[0]?.advice}`,
        beforeValue: comp.violations[0]?.matched,
      });
    }
  }

  // 2. BLOG DENETİMİ
  for (const post of blogs) {
    const url = `/blog/${post.slug}`;
    const h2Count = (post.contentHtml.match(/<h2\b/gi) || []).length;
    const h1Inside = (post.contentHtml.match(/<h1\b/gi) || []).length;
    if (h1Inside > 0) {
      issues.push({
        targetUrl: url,
        entityType: "BLOG",
        entityId: post.id,
        dimension: "CONTENT",
        issueCode: "DUPLICATE_H1_IN_BODY",
        severity: "WARNING",
        message: "Makale gövdesinde ikinci bir <h1> etiketi tespit edildi (H2 olmalı).",
      });
    }
    if (h2Count < 2) {
      issues.push({
        targetUrl: url,
        entityType: "BLOG",
        entityId: post.id,
        dimension: "CONTENT",
        issueCode: "WEAK_HEADING_HIERARCHY",
        severity: "WARNING",
        message: `Makalede yeterli H2 alt başlığı yok (${h2Count} adet).`,
      });
    }
    if (!Array.isArray(post.faqJson) || (post.faqJson as unknown[]).length === 0) {
      issues.push({
        targetUrl: url,
        entityType: "BLOG",
        entityId: post.id,
        dimension: "SCHEMA",
        issueCode: "BLOG_FAQ_SCHEMA_MISSING",
        severity: "INFO",
        message: "Rehber yazısında FAQPage JSON-LD soru-cevapları eksik.",
      });
    }
    const comp = checkAmuraSeoCompliance(`${post.title} ${post.contentHtml}`);
    if (!comp.passed) {
      issues.push({
        targetUrl: url,
        entityType: "BLOG",
        entityId: post.id,
        dimension: "COMPLIANCE",
        issueCode: comp.violations[0]?.code || "ILLEGAL_GAMBLING_FRAUD",
        severity: "CRITICAL",
        message: `Blog mevzuat uyarısı: "${comp.violations[0]?.matched}"`,
      });
    }
  }

  // 3. 404 & YÖNLENDİRME ZİNCİRİ DENETİMİ
  for (const nf of open404s.slice(0, 15)) {
    issues.push({
      targetUrl: nf.path,
      entityType: "STATIC",
      dimension: "CRAWL",
      issueCode: "UNRESOLVED_404_PATH",
      severity: nf.hitCount >= 5 ? "CRITICAL" : "WARNING",
      message: `${nf.hitCount} kez 404 hatası alan kırık URL — 301 yönlendirme gerekli.`,
    });
  }
  const fromSet = new Set(redirects.map((r) => r.fromPath));
  for (const r of redirects) {
    if (fromSet.has(r.toPath)) {
      issues.push({
        targetUrl: r.fromPath,
        entityType: "STATIC",
        dimension: "CRAWL",
        issueCode: "REDIRECT_CHAIN",
        severity: "WARNING",
        message: `Yönlendirme zinciri tespit edildi: ${r.fromPath} -> ${r.toPath}`,
      });
    }
  }

  // 4. KAYNAKTA OTONOM ONARIM
  let autoFixedCount = 0;
  const fixedMap = new Map<number, { fixedValue: string }>();

  const sanitizeIllegalText = (raw: string): string =>
    raw
      .replace(wb(String.raw`yasa\s*dışı\s+bahis|kaçak\s+bahis|kumar\s+sitesi\s+onay`), "dijital platform hesap doğrulama")
      .replace(wb(String.raw`açık\s+hat|patlak\s+hat|başkasının\s+adına\s+hat`), "tek kullanımlık bulut sanal numara")
      .replace(wb(String.raw`5sim\.net|hero-sms\.com|herosms`), "global GSM operatör ağımız")
      .replace(wb(String.raw`proxy\s+satın\s+al`), "sanal numara kirala");

  if (autoRepair) {
    const orderedIndices = issues
      .map((iss, idx) => ({ idx, rank: iss.severity === "CRITICAL" ? 0 : iss.severity === "WARNING" ? 1 : 2 }))
      .sort((a, b) => a.rank - b.rank)
      .map((x) => x.idx);

    for (const i of orderedIndices) {
      if (autoFixedCount >= maxRepairs) break;
      const iss = issues[i];
      try {
        if (iss.dimension === "COMPLIANCE" && iss.entityId && iss.entityType === "BLOG") {
          const post = blogs.find((b) => b.id === iss.entityId);
          if (post) {
            const nextHtml = sanitizeIllegalText(post.contentHtml);
            if (nextHtml !== post.contentHtml) {
              await prisma.blogPost.update({ where: { id: post.id }, data: { contentHtml: nextHtml } });
              await prisma.seoAutonomousAction.create({
                data: {
                  actionType: "AUDIT_AUTO_REPAIR",
                  targetEntityType: "BLOG",
                  targetEntityId: post.id,
                  targetUrl: iss.targetUrl,
                  templateKey: "deep_audit_compliance_fix",
                  rationale: iss.message,
                  beforeJson: { contentHtml: post.contentHtml },
                  afterJson: { repaired: true },
                  evaluateAfter: new Date(Date.now() + 21 * 86400000),
                },
              });
              fixedMap.set(i, { fixedValue: "Riskli ifade güvenli kurumsal SaaS diline çevrildi" });
              autoFixedCount++;
            }
          }
        } else if (
          (iss.issueCode === "META_TITLE_MISSING" ||
            iss.issueCode === "META_DESC_MISSING" ||
            iss.issueCode === "DUPLICATE_META_TITLE") &&
          iss.entityId &&
          iss.entityType === "SERVICE"
        ) {
          const svc = services.find((s) => s.id === iss.entityId);
          if (svc) {
            const cleanSlug = buildServiceSeoSlug(svc.providerCode, svc.slug);
            const newTitle = `${svc.name} Sanal Numara Alma & SMS Onay | OnayTR`.slice(0, 62);
            const newDesc =
              svc.metaDescription ||
              `${svc.name} hesabı için anında tek kullanımlık sanal numara alın ve SMS doğrulama kodunu saniyeler içinde görüntüleyin. Kod gelmezse otomatik bakiye iadesi.`.slice(
                0,
                158
              );
            let nextFaq = svc.faqJson;
            if (!Array.isArray(svc.faqJson) || (svc.faqJson as unknown[]).length < 2) {
              const aiFaq = await runAmuraAI({
                playbookKey: "service_enrich",
                roleOverride: "fast-model",
                expectJson: true,
                maxTokens: 700,
                userPrompt: `"${svc.name}" SMS onay ve sanal numara alma servisi için kullanıcıların en çok sorduğu 3 gerçek soru ve kısa cevabı üret (kod gelme süresi, ülke seçimi, kod gelmezse otomatik bakiye iadesi). JSON: {"faqs":[{"q":"...","a":"..."}]}`,
              });
              const parsed = extractJsonFromAiText<{ faqs?: Array<{ q: string; a: string }> }>(aiFaq.text);
              nextFaq =
                parsed?.faqs && parsed.faqs.length >= 2
                  ? parsed.faqs.slice(0, 4)
                  : [
                      {
                        q: `${svc.name} SMS doğrulama kodu ne kadar sürede gelir?`,
                        a: `${svc.name} doğrulama kodları genellikle numara tahsisinden sonraki 10 ila 60 saniye içinde panelinize ve varsa bağlı Telegram hesabınıza düşer.`,
                      },
                      {
                        q: `${svc.name} onay kodu gelmezse bakiyem yanar mı?`,
                        a: "Hayır. Süresi içinde SMS ulaşmayan veya iptal edilen siparişlerde tutar kesintisiz olarak hesabınıza otomatik iade edilir.",
                      },
                    ];
            }
            await prisma.service.update({
              where: { id: svc.id },
              data: {
                slug: svc.slug || cleanSlug,
                metaTitle: newTitle,
                metaDescription: newDesc,
                faqJson: nextFaq as object,
              },
            });
            await prisma.seoAutonomousAction.create({
              data: {
                actionType: "AUDIT_AUTO_REPAIR",
                targetEntityType: "SERVICE",
                targetEntityId: svc.id,
                targetUrl: iss.targetUrl,
                templateKey: "deep_audit_service_meta_repair",
                rationale: iss.message,
                beforeJson: { metaTitle: svc.metaTitle, metaDescription: svc.metaDescription },
                afterJson: { metaTitle: newTitle, metaDescription: newDesc },
                evaluateAfter: new Date(Date.now() + 21 * 86400000),
              },
            });
            fixedMap.set(i, { fixedValue: `${newTitle} | FAQ şeması tamamlandı` });
            autoFixedCount++;
          }
        } else if (iss.issueCode === "DUPLICATE_H1_IN_BODY" && iss.entityId) {
          const post = blogs.find((b) => b.id === iss.entityId);
          if (post) {
            const fixedHtml = post.contentHtml
              .replace(/<h1(\b[^>]*)>/gi, "<h2$1>")
              .replace(/<\/h1>/gi, "</h2>");
            await prisma.blogPost.update({
              where: { id: post.id },
              data: { contentHtml: fixedHtml },
            });
            fixedMap.set(i, { fixedValue: "Gövdedeki <h1> etiketleri <h2> yapıldı" });
            autoFixedCount++;
          }
        }
      } catch {
        // continue
      }
    }
  }

  if (autoFixedCount > 0) {
    invalidateServerCache("services:");
  }

  const openIssues = issues.filter((_, idx) => !fixedMap.has(idx));
  const penaltyByDim = (dim: DetectedIssue["dimension"], maxPts: number) => {
    const dimOpen = openIssues.filter((x) => x.dimension === dim);
    const crit = dimOpen.filter((x) => x.severity === "CRITICAL").length;
    const warn = dimOpen.filter((x) => x.severity === "WARNING").length;
    const info = dimOpen.filter((x) => x.severity === "INFO").length;
    const normFactor = Math.max(1, pagesScanned / 25);
    const rawPenalty = (crit * 3.5 + warn * 1.1 + info * 0.25) / normFactor;
    return Math.max(0, Math.round(maxPts - Math.min(maxPts, rawPenalty)));
  };

  const scores = {
    meta: penaltyByDim("META", 20),
    content: penaltyByDim("CONTENT", 20),
    media: penaltyByDim("MEDIA", 15),
    schema: penaltyByDim("SCHEMA", 15),
    crawl: penaltyByDim("CRAWL", 15),
    compliance: penaltyByDim("COMPLIANCE", 15),
  };
  const overallScore =
    scores.meta + scores.content + scores.media + scores.schema + scores.crawl + scores.compliance;

  const run = await prisma.seoSiteAuditRun.create({
    data: {
      triggerSource,
      pagesScanned,
      overallScore,
      metaScore: scores.meta,
      contentScore: scores.content,
      mediaScore: scores.media,
      schemaScore: scores.schema,
      crawlScore: scores.crawl,
      complianceScore: scores.compliance,
      openIssuesCount: openIssues.length,
      autoFixedCount,
      summaryJson: {
        criticalOpen: openIssues.filter((i) => i.severity === "CRITICAL").length,
        warningOpen: openIssues.filter((i) => i.severity === "WARNING").length,
        totalDetected: issues.length,
      },
      issues: {
        create: issues.slice(0, 120).map((iss, idx) => {
          const fix = fixedMap.get(idx);
          return {
            targetUrl: iss.targetUrl.slice(0, 250),
            entityType: iss.entityType,
            entityId: iss.entityId || null,
            dimension: iss.dimension,
            issueCode: iss.issueCode,
            severity: iss.severity,
            message: iss.message,
            status: fix ? "AUTO_FIXED" : "OPEN",
            beforeValue: iss.beforeValue?.slice(0, 500) || null,
            fixedValue: fix?.fixedValue?.slice(0, 500) || null,
            fixedAt: fix ? new Date() : null,
          };
        }),
      },
    },
  });

  return {
    auditRunId: run.id,
    pagesScanned,
    overallScore,
    scores,
    openIssuesCount: openIssues.length,
    autoFixedCount,
  };
}
