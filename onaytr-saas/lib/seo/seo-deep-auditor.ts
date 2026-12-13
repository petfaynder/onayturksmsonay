import prisma from "@/lib/db";
import { checkAmuraSeoCompliance, wb } from "@/lib/ai/seo-compliance";
import { extractJsonFromAiText, runAmuraAI } from "@/lib/ai/amura-ai-engine";
import { buildServiceSeoSlug, formatServiceDisplayName, getBrandName, invalidateServerCache } from "@/lib/seo-utils";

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

function buildBaselineServiceGuideHtml(displayName: string, brandName: string): string {
  return `<h2>${displayName} Sanal Numara Alma ve Anlık SMS Onay Süreci</h2>
<p>Kişisel cep telefonu hattınızı iş hesaplarında, çoklu profil kurulumlarında veya açık dijital platformlarda paylaşmak istemediğinizde <strong>${displayName} sanal numara</strong> altyapısı güvenli ve pratik bir doğrulama katmanı sunar. ${brandName} paneli üzerinden tahsis edilen tek kullanımlık numaralar 150'den fazla ülkenin fiziksel GSM operatör havuzundan anlık olarak atanır ve gönderilen OTP doğrulama kodu saniyeler içinde canlı sipariş ekranınıza düşer.</p>
<p>Doğrulama başarı oranını en üst seviyede tutmak için özellikle <strong>İngiltere (+44)</strong>, <strong>Hollanda (+31)</strong>, <strong>Almanya (+49)</strong> ve <strong>Polonya (+48)</strong> şebeke hatları tercih edilebilir. Herhangi bir operatör yoğunluğu nedeniyle 3 dakika içinde SMS ulaşmazsa siparişinizi tek tıkla iptal edebilir ve kesintisiz otomatik bakiye iadesi güvencesiyle farklı bir ülke numarasını anında deneyebilirsiniz.</p>
<h2>${displayName} Hesap Güvenliği ve Ülke Seçim İpuçları</h2>
<ul>
  <li><strong>Uygulamayı Hazır Tutun:</strong> Numarayı tahsis etmeden hemen önce ${displayName} kayıt veya telefon doğrulama ekranını açarak zaman aşımı riskini ortadan kaldırın.</li>
  <li><strong>İki Adımlı Doğrulama (2FA):</strong> SMS onay kodunu girip hesabınızı aktif ettikten sonra uygulama içi güvenlik ayarlarından 2FA parolasını veya kurtarma e-postasını tanımlayın.</li>
  <li><strong>Süreli Kiralama Seçeneği:</strong> Aynı numaraya günler veya haftalar boyunca tekrar doğrulama mesajı almanız gereken kurumsal senaryolarda <a href='/numara-kiralama'>sanal numara kiralama</a> modülünü kullanın.</li>
</ul>`;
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
  const maxRepairs = options?.maxRepairs ?? 25;
  const brandName = await getBrandName();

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
  const pagesScanned = services.length + collections.length + blogs.length + 6;

  // 1. SERVİS SEO SAYFALARI DENETİMİ (En öncelikli 50 aktif servis)
  for (const svc of services) {
    const slug = buildServiceSeoSlug(svc.providerCode, svc.slug);
    const url = `/${slug}`;
    const displayName = formatServiceDisplayName(svc.name, svc.providerCode);
    const title = (svc.metaTitle || "").trim();
    const desc = (svc.metaDescription || "").trim();
    const startsLowercase = Boolean(title && /^[a-zçğıöşü]/.test(title));

    if (!title || startsLowercase) {
      issues.push({
        targetUrl: url,
        entityType: "SERVICE",
        entityId: svc.id,
        dimension: "META",
        issueCode: !title ? "META_TITLE_MISSING" : "META_TITLE_CASE",
        severity: "WARNING",
        message: !title
          ? `${displayName} servisinde özel metaTitle tanımlı değil.`
          : `${displayName} metaTitle küçük harfle başlıyor ("${title}").`,
        beforeValue: title || svc.name,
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
          ? `${displayName} servisinde metaDescription eksik.`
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
        message: `${displayName} sayfasında özel SEO rehber metni eksik (${wc} kelime — hedef >= 120 kelime).`,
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
        message: `${displayName} servisinde özelleştirilmiş FAQPage şema verisi eksik.`,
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

  // 4. KAYNAKTA OTONOM ONARIM (Servis başına tek atomik onarım + tüm kardeş kusurları işaretleme)
  let autoFixedCount = 0;
  let repairedUnits = 0;
  const fixedMap = new Map<number, { fixedValue: string }>();
  const repairedServiceIds = new Set<string>();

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

    let aiFaqBudget = 5; // Limit live AI calls inside synchronous audit so HTTP response finishes within a few seconds

    for (const i of orderedIndices) {
      if (repairedUnits >= maxRepairs) break;
      if (fixedMap.has(i)) continue;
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
              repairedUnits++;
            }
          }
        } else if (
          iss.entityType === "SERVICE" &&
          iss.entityId &&
          !repairedServiceIds.has(iss.entityId) &&
          [
            "META_TITLE_MISSING",
            "META_TITLE_CASE",
            "META_DESC_MISSING",
            "META_DESC_LENGTH",
            "DUPLICATE_META_TITLE",
            "SERVICE_FAQ_SCHEMA_MISSING",
            "THIN_CONTENT",
          ].includes(iss.issueCode)
        ) {
          const svc = services.find((s) => s.id === iss.entityId);
          if (svc) {
            repairedServiceIds.add(svc.id);
            const cleanSlug = buildServiceSeoSlug(svc.providerCode, svc.slug);
            const displayName = formatServiceDisplayName(svc.name, svc.providerCode);
            const newTitle = `${displayName} Sanal Numara Alma & SMS Onay | ${brandName}`.slice(0, 62);
            const existingDesc = (svc.metaDescription || "").trim();
            const newDesc =
              existingDesc.length >= 110 && existingDesc.length <= 165 && !/^[a-zçğıöşü]/.test(existingDesc)
                ? existingDesc
                : `${displayName} hesabı için anında tek kullanımlık sanal numara alın ve SMS doğrulama kodunu saniyeler içinde görüntüleyin. Kod gelmezse otomatik iade.`.slice(
                    0,
                    158
                  );

            const nextSeoDesc =
              wordCount(svc.seoDescription || "") >= 100
                ? svc.seoDescription
                : buildBaselineServiceGuideHtml(displayName, brandName);

            let nextFaq = svc.faqJson;
            if (!Array.isArray(svc.faqJson) || (svc.faqJson as unknown[]).length < 2) {
              if (aiFaqBudget > 0) {
                aiFaqBudget--;
                const aiFaq = await runAmuraAI({
                  playbookKey: "service_enrich",
                  roleOverride: "fast-model",
                  expectJson: true,
                  maxTokens: 700,
                  userPrompt: `"${displayName}" SMS onay ve sanal numara alma servisi için kullanıcıların en çok sorduğu 3 gerçek soru ve kısa cevabı üret (kod gelme süresi, ülke seçimi, kod gelmezse otomatik bakiye iadesi). JSON: {"faqs":[{"q":"...","a":"..."}]}`,
                });
                const parsed = extractJsonFromAiText<{ faqs?: Array<{ q: string; a: string }> }>(aiFaq.text);
                if (parsed?.faqs && parsed.faqs.length >= 2) {
                  nextFaq = parsed.faqs.slice(0, 4);
                }
              }
              if (!Array.isArray(nextFaq) || (nextFaq as unknown[]).length < 2) {
                nextFaq = [
                  {
                    q: `${displayName} SMS doğrulama kodu ne kadar sürede gelir?`,
                    a: `${displayName} doğrulama kodları genellikle numara tahsisinden sonraki 5 ila 30 saniye içinde canlı panelinize ve bağlıysa Telegram hesabınıza düşer.`,
                  },
                  {
                    q: `${displayName} onay kodu gelmezse bakiyem yanar mı?`,
                    a: "Hayır. 3 dakika içinde SMS ulaşmayan siparişleri tek tıkla iptal edebilir veya süre sonunda otomatik iptal edilmesini bekleyebilirsiniz; tutar kesintisiz olarak bakiyenize iade edilir.",
                  },
                  {
                    q: `${displayName} için hangi ülke sanal numaraları daha hızlı onay alır?`,
                    a: `İngiltere (+44), Hollanda (+31), Almanya (+49) ve Polonya (+48) fiziksel SIM şebekeleri ${displayName} doğrulamasında en yüksek teslimat başarısına sahip ülkelerdir.`,
                  },
                ];
              }
            }

            await prisma.service.update({
              where: { id: svc.id },
              data: {
                slug: svc.slug || cleanSlug,
                metaTitle: newTitle,
                metaDescription: newDesc,
                seoDescription: nextSeoDesc,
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
                rationale: `${displayName} servis sayfasının eksik meta, SEO rehberi ve FAQPage şeması kaynakta tamamlandı.`,
                beforeJson: {
                  metaTitle: svc.metaTitle,
                  metaDescription: svc.metaDescription,
                  seoDescription: svc.seoDescription,
                },
                afterJson: { metaTitle: newTitle, metaDescription: newDesc },
                evaluateAfter: new Date(Date.now() + 21 * 86400000),
              },
            });

            // Mark all repaired sibling issues for this service in fixedMap
            for (let j = 0; j < issues.length; j++) {
              const cand = issues[j];
              if (
                cand.entityType === "SERVICE" &&
                cand.entityId === svc.id &&
                [
                  "META_TITLE_MISSING",
                  "META_TITLE_CASE",
                  "META_DESC_MISSING",
                  "META_DESC_LENGTH",
                  "DUPLICATE_META_TITLE",
                  "SERVICE_FAQ_SCHEMA_MISSING",
                  "THIN_CONTENT",
                ].includes(cand.issueCode)
              ) {
                fixedMap.set(j, { fixedValue: `${newTitle} | Rehber & FAQPage şeması tamamlandı` });
                autoFixedCount++;
              }
            }
            repairedUnits++;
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
            repairedUnits++;
          }
        }
      } catch {
        // continue
      }
    }
  }

  if (autoFixedCount > 0) {
    invalidateServerCache("services:");
    invalidateServerCache("seo:");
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
