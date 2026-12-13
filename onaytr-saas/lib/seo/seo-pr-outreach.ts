import prisma from "@/lib/db";
import { extractJsonFromAiText, runAmuraAI } from "@/lib/ai/amura-ai-engine";
import { buildServiceSeoSlug, getEnvSiteUrl, getSiteBaseUrl } from "@/lib/seo-utils";

const AUTHORITY_NEIGHBORS = [
  { label: "OWASP Çok Faktörlü Kimlik Doğrulama (MFA) Rehberi", url: "https://cheatsheetseries.owasp.org/cheatsheets/Multifactor_Authentication_Cheat_Sheet.html" },
  { label: "KVKK Kişisel Verilerin Korunması Kurumu", url: "https://www.kvkk.gov.tr" },
  { label: "Cloudflare Dijital Gizlilik ve Bot Güvenliği", url: "https://www.cloudflare.com/learning/privacy/what-is-data-privacy/" },
];

export async function generatePenguinSafePrDraft(params?: {
  platform?: "R10" | "WHITEPRESS" | "COLLABORATOR" | "MEDIUM" | "SUBSTACK";
  targetKeyword?: string;
}): Promise<{ ok: boolean; draftId?: string; title?: string; error?: string }> {
  const platform = params?.platform || "R10";
  const siteUrl = (await getSiteBaseUrl().catch(() => getEnvSiteUrl())).replace(/\/$/, "");

  const existingDrafts = await prisma.seoPrCampaignDraft.findMany({
    select: { anchorCategory: true, targetUrl: true },
    take: 100,
  });
  const total = Math.max(1, existingDrafts.length);
  const brandRatio = existingDrafts.filter((d) => d.anchorCategory === "BRAND_URL").length / total;
  const naturalRatio = existingDrafts.filter((d) => d.anchorCategory === "NATURAL_PHRASE").length / total;

  const anchorCategory: "BRAND_URL" | "NATURAL_PHRASE" | "TARGET_KEYWORD" =
    brandRatio < 0.45 ? "BRAND_URL" : naturalRatio < 0.3 ? "NATURAL_PHRASE" : "TARGET_KEYWORD";

  const homeRatio = existingDrafts.filter((d) => d.targetUrl === siteUrl).length / total;
  const blogRatio = existingDrafts.filter((d) => d.targetUrl.includes("/blog/")).length / total;

  let targetUrl = siteUrl;
  let topicContext = "dijital platformlarda kişisel telefon numarası gizliliği, spam koruması ve sanal numara ile güvenli SMS doğrulama";
  let anchorText = "OnayTR";

  if (homeRatio >= 0.35 && blogRatio < 0.2) {
    const pillar = await prisma.blogPost.findFirst({
      where: { status: "PUBLISHED" },
      orderBy: [{ isPillarPage: "desc" }, { viewCount: "desc" }],
      select: { slug: true, title: true, focusKeyword: true },
    });
    if (pillar) {
      targetUrl = `${siteUrl}/blog/${pillar.slug}`;
      topicContext = pillar.focusKeyword || pillar.title;
    }
  } else if (homeRatio >= 0.35) {
    const svc = await prisma.service.findFirst({
      where: { isActive: true },
      orderBy: { sortOrder: "asc" },
      select: { providerCode: true, slug: true, name: true },
    });
    if (svc) {
      targetUrl = `${siteUrl}/${buildServiceSeoSlug(svc.providerCode, svc.slug)}`;
      topicContext = params?.targetKeyword || `${svc.name} sanal numara ve SMS doğrulama`;
    }
  }

  if (anchorCategory === "BRAND_URL") {
    anchorText = existingDrafts.length % 2 === 0 ? "OnayTR" : new URL(siteUrl).hostname;
  } else if (anchorCategory === "NATURAL_PHRASE") {
    anchorText = "güvenilir sanal numara ve SMS onay altyapısı";
  } else {
    anchorText = params?.targetKeyword || topicContext.slice(0, 60);
  }

  const authority = AUTHORITY_NEIGHBORS[existingDrafts.length % AUTHORITY_NEIGHBORS.length];

  const aiRes = await runAmuraAI({
    playbookKey: "pr_outreach_writer",
    expectJson: true,
    temperature: 0.5,
    maxTokens: 2400,
    userPrompt: `Dış yayın platformu (${platform}) için %100 özgün, Google Penguin uyumlu editoryal teknoloji & siber güvenlik makalesi üret.

KURALLAR:
1. Yazı reklam bülteni değil; %90 oranında kişisel veri gizliliği, KVKK, sosyal medya ve yapay zeka servislerine kaydolurken spam SMS'lerden korunma ve çift faktörlü doğrulama üzerine gerçekten faydalı bir teknoloji makalesi olsun.
2. Uzunluk: 650-850 kelime, 3 adet <h2> alt başlığı.
3. İlk paragrafta ASLA link verme! 2. veya 3. paragrafta doğal akışta şu bağlantıyı tam olarak 1 kez yerleştir:
   <a href="${targetUrl}">${anchorText}</a>
4. Yazının bir başka paragrafında doğal bilgi kaynağı olarak şu küresel otorite bağlantısını ekle:
   <a href="${authority.url}" rel="noopener noreferrer" target="_blank">${authority.label}</a>
5. Konu Odak Çerçevesi: ${topicContext}

SADECE şu JSON formatında yanıt ver:
{
  "title": "Teknoloji dergisi kalitesinde dikkat çekici başlık",
  "contentHtml": "<p>...</p><h2>...</h2>..."
}`,
  });

  if (!aiRes.ok) {
    return { ok: false, error: aiRes.error };
  }

  const parsed = extractJsonFromAiText<{ title?: string; contentHtml?: string }>(aiRes.text);
  if (!parsed?.title || !parsed?.contentHtml) {
    return { ok: false, error: "Tanıtım yazısı JSON ayrıştırılamadı." };
  }

  const costEstimate =
    platform === "MEDIUM" || platform === "SUBSTACK"
      ? 0
      : platform === "R10"
        ? 450
        : platform === "COLLABORATOR"
          ? 1250
          : 1850;

  const created = await prisma.seoPrCampaignDraft.create({
    data: {
      platform,
      title: parsed.title.slice(0, 215),
      targetUrl,
      anchorText: anchorText.slice(0, 148),
      anchorCategory,
      externalAuthorityLink: authority.url,
      contentHtml: parsed.contentHtml,
      estimatedCostTry: costEstimate,
      status: "READY",
    },
  });

  return { ok: true, draftId: created.id, title: created.title };
}

export async function runBacklinkMonitorCheck(): Promise<{
  checked: number;
  alive: number;
  alerts: number;
}> {
  const siteUrl = await getSiteBaseUrl().catch(() => getEnvSiteUrl());
  const ownHost = new URL(siteUrl).hostname.replace(/^www\./, "");
  const rows = await prisma.seoBacklinkMonitor.findMany({
    orderBy: { lastCheckedAt: "asc" },
    take: 50,
  });

  let alive = 0;
  let alerts = 0;

  for (const row of rows) {
    let httpStatus = 0;
    let linkFound = false;
    let isDofollow = false;
    let status: "ALIVE" | "NOFOLLOW_CHANGED" | "LINK_REMOVED" | "PAGE_404" | "UNREACHABLE" = "UNREACHABLE";

    try {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 8000);
      const res = await fetch(row.sourceUrl, {
        signal: ctrl.signal,
        headers: { "User-Agent": "Mozilla/5.0 (compatible; OnayTR-BacklinkGuard/1.0)" },
      });
      clearTimeout(timer);
      httpStatus = res.status;

      if (httpStatus === 404 || httpStatus === 410) {
        status = "PAGE_404";
      } else if (res.ok) {
        const html = await res.text();
        const escapedHost = ownHost.replace(/\./g, "\\.");
        const re = new RegExp(`<a\\b[^>]*href=["']([^"']*${escapedHost}[^"']*)["'][^>]*>`, "gi");
        const anchorMatches = [...html.matchAll(re)];
        if (anchorMatches.length === 0) {
          status = "LINK_REMOVED";
          linkFound = false;
        } else {
          linkFound = true;
          const anyDofollow = anchorMatches.some((m) => {
            const tag = m[0].toLowerCase();
            return !tag.includes("nofollow") && !tag.includes("ugc");
          });
          isDofollow = anyDofollow;
          status = anyDofollow ? "ALIVE" : "NOFOLLOW_CHANGED";
        }
      }
    } catch {
      status = "UNREACHABLE";
    }

    if (status === "ALIVE") alive++;
    else alerts++;

    await prisma.seoBacklinkMonitor
      .update({
        where: { id: row.id },
        data: {
          httpStatus,
          linkFound,
          isDofollow,
          status,
          lastCheckedAt: new Date(),
        },
      })
      .catch(() => {});
  }

  return { checked: rows.length, alive, alerts };
}
