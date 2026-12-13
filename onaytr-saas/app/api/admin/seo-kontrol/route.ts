import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/auth";
import prisma from "@/lib/db";
import { getSiteBaseUrl, invalidateServerCache } from "@/lib/seo-utils";
import { listAmuraRules, deleteAmuraRule, searchSeoMemories, upsertAmuraRule } from "@/lib/ai/amura-pgvector";
import { ensureDefaultGovernanceSeeded } from "@/lib/ai/amura-governance";
import { reIndexAllAmuraEmbeddings, runModelWatchdogCheck } from "@/lib/ai/model-watchdog";
import { getLiteLlmQuotaSnapshot } from "@/lib/ai/litellm-client";
import { runStrategyCouncilDebate } from "@/lib/ai/seo-council";
import {
  enrichThinServicesBatch,
  ensureProgrammaticCollectionCreated,
  generateAiSeoReport,
  publishDailyAutonomousGuide,
  rollbackAutonomousAction,
  runDailySeoShift,
  runGeoVisibilityProbes,
  runWeeklySeoGeoShift,
} from "@/lib/seo/seo-autopilot-engine";
import { runAutonomousSeoSentinel } from "@/lib/seo/seo-autonomous-agent";
import {
  discoverCompetitorKeywordsWithDataForSeo,
  fetchGscLiveQueryPages,
  getSeoAutopilotConfig,
  getTrackedCompetitors,
  inferPreferredSerpType,
  isCommerciallyRelevantKeyword,
  runDualTrackKeywordMining,
  saveTrackedCompetitors,
} from "@/lib/seo/seo-data-providers";
import { runDeepTechnicalSeoAudit } from "@/lib/seo/seo-deep-auditor";
import { getSeoRunLogs } from "@/lib/seo/seo-run-log";
import { generatePenguinSafePrDraft, runBacklinkMonitorCheck } from "@/lib/seo/seo-pr-outreach";
import { buildClusterPlan, refreshClusterLinks } from "@/lib/seo/seo-topic-clusters";
import { getCachedImpactReport, refreshImpactReport } from "@/lib/seo/seo-impact";
import { getCachedSiteHealth, runSiteHealthCheck } from "@/lib/seo/seo-site-health";
import { getCachedIndexMonitor, runIndexMonitorCheck } from "@/lib/seo/seo-index-monitor";
import {
  getLinkOpportunities,
  regenerateLinkOpportunityPitch,
  runLinkOpportunityScan,
  updateLinkOpportunity,
} from "@/lib/seo/seo-link-opportunities";
import { ensureInitialBlogsSeeded } from "@/lib/blog-service";

export const dynamic = "force-dynamic";

async function requireAdmin() {
  const session = await auth();
  if (!session?.user?.email) return null;
  const user = await prisma.user.findUnique({
    where: { email: session.user.email },
    select: { id: true, email: true, role: true },
  });
  return user?.role === "ADMIN" ? user : null;
}

export async function GET() {
  const admin = await requireAdmin();
  if (!admin) {
    return NextResponse.json({ error: "Yetkisiz erişim." }, { status: 403 });
  }

  await Promise.all([
    ensureDefaultGovernanceSeeded().catch(() => {}),
    ensureInitialBlogsSeeded().catch(() => {}),
  ]);

  // Eğer hiç hedef kelime yoksa ilk kez otomatik katalog + autocomplete kelime tohumlarını üret
  const kwCount = await prisma.seoKeywordTarget.count().catch(() => 0);
  if (kwCount === 0) {
    await runDualTrackKeywordMining().catch(() => {});
  }

  const [
    config,
    keywords,
    latestAudit,
    actions,
    councilSessions,
    strategyWeights,
    geoProbes,
    prDrafts,
    backlinks,
    reports,
    collections,
    aiOrders,
    rules,
    memories,
    watchdog,
    competitors,
    litellmQuota,
    linkOpps,
  ] = await Promise.all([
    getSeoAutopilotConfig(),
    prisma.seoKeywordTarget.findMany({
      orderBy: [{ opportunityScore: "desc" }, { monthlySearchVolume: "desc" }],
      take: 150,
    }),
    prisma.seoSiteAuditRun.findFirst({
      orderBy: { createdAt: "desc" },
      include: {
        issues: { orderBy: [{ status: "asc" }, { severity: "asc" }], take: 60 },
      },
    }),
    prisma.seoAutonomousAction.findMany({
      orderBy: { createdAt: "desc" },
      take: 150,
    }),
    prisma.seoCouncilSession.findMany({
      orderBy: { createdAt: "desc" },
      take: 15,
    }),
    prisma.seoStrategyWeight.findMany({
      orderBy: { weight: "desc" },
      take: 30,
    }),
    prisma.geoVisibilityProbe.findMany({
      orderBy: { createdAt: "desc" },
      take: 24,
    }),
    prisma.seoPrCampaignDraft.findMany({
      orderBy: { createdAt: "desc" },
      take: 20,
    }),
    prisma.seoBacklinkMonitor.findMany({
      orderBy: { updatedAt: "desc" },
      take: 40,
    }),
    prisma.seoMonthlyReport.findMany({
      orderBy: { createdAt: "desc" },
      take: 20,
      select: {
        id: true,
        periodLabel: true,
        formatType: true,
        title: true,
        executiveSummary: true,
        createdAt: true,
        emailedAt: true,
      },
    }),
    prisma.seoCollectionPage.findMany({
      orderBy: { updatedAt: "desc" },
      take: 25,
    }),
    prisma.order.findMany({
      where: { aiReferrerSource: { not: null } },
      orderBy: { createdAt: "desc" },
      take: 30,
      select: { id: true, serviceCode: true, aiReferrerSource: true, sellPrice: true, createdAt: true },
    }),
    listAmuraRules().catch(() => []),
    searchSeoMemories({ limit: 15 }).catch(() => []),
    runModelWatchdogCheck(false).catch(() => null),
    getTrackedCompetitors().catch(() => []),
    getLiteLlmQuotaSnapshot().catch(() => null),
    getLinkOpportunities().catch(() => ({ items: [], lastRun: null })),
  ]);

  const latestGscSnap = await prisma.seoGscMetric
    .findFirst({ orderBy: { date: "desc" }, select: { date: true } })
    .catch(() => null);
  const gscLive = latestGscSnap
    ? await prisma.seoGscMetric
        .findMany({
          where: { date: latestGscSnap.date },
          orderBy: [{ impressions: "desc" }, { clicks: "desc" }],
          take: 300,
        })
        .then((rows) =>
          rows.map((r) => ({
            query: r.query,
            pageUrl: r.pageUrl,
            clicks: r.clicks ?? 0,
            impressions: r.impressions ?? 0,
            position: r.position != null ? Number(Number(r.position).toFixed(1)) : null,
            lastSeen: r.date,
          }))
        )
        .catch(() => [])
    : [];

  const [clusterPlan, impactReport, siteHealth, indexMonitor] = await Promise.all([
    buildClusterPlan()
      .then((p) =>
        p.clusters
          .filter((c) => c.isFocus || c.pillar)
          .map((c) => ({
            key: c.key,
            label: c.label,
            totalVolume: c.totalVolume,
            keywordCount: c.keywordCount,
            headKeyword: c.headKeyword,
            impressions28d: c.impressions28d,
            isFocus: c.isFocus,
            pillar: c.pillar ? { slug: c.pillar.slug, title: c.pillar.title, words: c.pillar.words } : null,
            supports: c.supports.map((s) => ({ slug: s.slug, title: s.title, words: s.words })),
          }))
      )
      .catch(() => []),
    getCachedImpactReport(),
    getCachedSiteHealth(),
    getCachedIndexMonitor(),
  ]);

  const [runLogs, blogsInReview] = await Promise.all([
    getSeoRunLogs().catch(() => ({ runs: [], sentinelRuns: [] })),
    prisma.blogPost
      .findMany({
        where: { status: "IN_REVIEW" },
        orderBy: { updatedAt: "desc" },
        take: 8,
        select: { id: true, slug: true, title: true, seoScore: true, updatedAt: true },
      })
      .catch(() => []),
  ]);

  let dataForSeoBalanceUsd: number | null = null;
  if (config.dataForSeoLogin && config.dataForSeoPassword) {
    try {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 3500);
      const authHeader = Buffer.from(`${config.dataForSeoLogin}:${config.dataForSeoPassword}`).toString("base64");
      const dr = await fetch("https://api.dataforseo.com/v3/appendix/user_data", {
        signal: ctrl.signal,
        headers: { Authorization: `Basic ${authHeader}` },
      });
      clearTimeout(timer);
      if (dr.ok) {
        const dd = (await dr.json()) as {
          tasks?: Array<{ result?: Array<{ money?: { balance?: number } }> }>;
        };
        const bal = dd.tasks?.[0]?.result?.[0]?.money?.balance;
        if (typeof bal === "number") dataForSeoBalanceUsd = Number(bal.toFixed(4));
      }
    } catch {
      // ignore
    }
  }

  const safeConfig = {
    ...config,
    gscServiceAccountJson: config.gscServiceAccountJson ? "__CONFIGURED__" : "",
    serpbearApiKey: config.serpbearApiKey ? "__CONFIGURED__" : "",
    dataForSeoPassword: config.dataForSeoPassword ? "__CONFIGURED__" : "",
  };

  return NextResponse.json({
    ok: true,
    config: safeConfig,
    reviewReward: {
      enabled: false,
      discountPercent: 10,
      validDays: 30,
    },
    keywords: keywords.map((k) => ({
      ...k,
      cpcTry: k.cpcTry ? Number(k.cpcTry) : null,
      opportunityScore: Number(k.opportunityScore),
      catalogMatchScore: Number(k.catalogMatchScore),
      currentPosition: k.currentPosition ? Number(k.currentPosition) : null,
      previousPosition: k.previousPosition ? Number(k.previousPosition) : null,
      bestPosition: k.bestPosition ? Number(k.bestPosition) : null,
      ctr28d: Number(k.ctr28d),
    })),
    latestAudit,
    actions: actions.map((a) => ({
      ...a,
      criticScore: a.criticScore ? Number(a.criticScore) : null,
      baselinePosition: a.baselinePosition ? Number(a.baselinePosition) : null,
      evalPosition: a.evalPosition ? Number(a.evalPosition) : null,
    })),
    councilSessions,
    strategyWeights: strategyWeights.map((w) => ({ ...w, weight: Number(w.weight) })),
    geoProbes,
    prDrafts: prDrafts.map((p) => ({
      ...p,
      estimatedCostTry: p.estimatedCostTry ? Number(p.estimatedCostTry) : null,
    })),
    backlinks: backlinks.map((b) => ({
      ...b,
      costTry: b.costTry ? Number(b.costTry) : null,
    })),
    reports,
    collections,
    aiOrders: aiOrders.map((o) => ({
      id: o.id,
      orderNumber: `${o.serviceCode.toUpperCase()}-${o.id.slice(0, 6)}`,
      aiReferrerSource: o.aiReferrerSource,
      grandTotalTry: Number(o.sellPrice),
      createdAt: o.createdAt,
    })),
    competitors,
    linkOpps: { items: linkOpps.items.slice(0, 120), lastRun: linkOpps.lastRun },
    clusterPlan,
    impactReport: impactReport ? { ...impactReport, rows: (impactReport.rows || []).slice(0, 60) } : null,
    siteHealth,
    indexMonitor,
    gscLive,
    runLogs,
    blogsInReview,
    quota: {
      litellm: litellmQuota,
      dataForSeoBalanceUsd,
    },
    rules,
    memories,
    watchdog,
  });
}

export async function POST(request: NextRequest) {
  const admin = await requireAdmin();
  if (!admin) {
    return NextResponse.json({ error: "Yetkisiz erişim." }, { status: 403 });
  }

  try {
    const body = (await request.json()) as Record<string, unknown>;
    const action = String(body.action || "");

    if (action === "run_deep_audit") {
      const autoRepair = body.autoRepair !== false;
      const result = await runDeepTechnicalSeoAudit({
        triggerSource: "MANUAL",
        autoRepair,
        maxRepairs: Number(body.maxRepairs || 25),
      });
      return NextResponse.json({ ok: true, result });
    }

    if (action === "enrich_services_now") {
      const limit = Math.min(20, Math.max(1, Number(body.limit || 6)));
      const result = await enrichThinServicesBatch(limit);
      return NextResponse.json({ ok: true, result });
    }

    if (action === "seed_collections_now") {
      const maxToCreate = Math.min(4, Math.max(1, Number(body.maxToCreate || 2)));
      const result = await ensureProgrammaticCollectionCreated(maxToCreate);
      return NextResponse.json({ ok: true, result });
    }

    if (action === "run_daily_shift") {
      const result = await runDailySeoShift();
      return NextResponse.json({ ok: true, result });
    }

    if (action === "run_weekly_shift") {
      const result = await runWeeklySeoGeoShift();
      return NextResponse.json({ ok: true, result });
    }

    if (action === "run_sentinel") {
      const result = await runAutonomousSeoSentinel({ forceResearch: Boolean(body.forceResearch) });
      return NextResponse.json({ ok: true, result });
    }

    if (action === "run_council_debate") {
      const sessionType = body.sessionType === "MONTHLY_BOARD" ? "MONTHLY_BOARD" : "WEEKLY_DEBATE";
      const result = await runStrategyCouncilDebate(sessionType);
      return NextResponse.json({ ok: true, result });
    }

    if (action === "run_geo_probes") {
      const result = await runGeoVisibilityProbes();
      return NextResponse.json({ ok: true, result });
    }

    if (action === "publish_guide_now") {
      const result = await publishDailyAutonomousGuide({
        forceWildcard: Boolean(body.forceWildcard),
      });
      return NextResponse.json({ ok: result.ok, result, error: result.error });
    }

    if (action === "generate_report") {
      const formatType = body.formatType === "INTERNAL_TECH" ? "INTERNAL_TECH" : "CLIENT_PDF";
      const days = Math.min(365, Math.max(7, Number(body.days || 30)));
      const result = await generateAiSeoReport({
        formatType,
        days,
        periodLabel: typeof body.periodLabel === "string" && body.periodLabel.trim() ? body.periodLabel.trim() : undefined,
        sendEmail: Boolean(body.sendEmail),
      });
      return NextResponse.json({ ok: true, result });
    }

    if (action === "rollback_action") {
      const actionId = String(body.actionId || "");
      const result = await rollbackAutonomousAction(
        actionId,
        typeof body.reason === "string" ? body.reason : "Admin panelinden manuel geri alma"
      );
      return NextResponse.json(result);
    }

    if (action === "generate_pr_draft") {
      const platform = (["R10", "WHITEPRESS", "COLLABORATOR", "MEDIUM", "SUBSTACK"].includes(String(body.platform || ""))
        ? String(body.platform)
        : "R10") as "R10" | "WHITEPRESS" | "COLLABORATOR" | "MEDIUM" | "SUBSTACK";
      const result = await generatePenguinSafePrDraft({
        platform,
        targetKeyword: typeof body.targetKeyword === "string" ? body.targetKeyword.trim() : undefined,
      });
      return NextResponse.json(result);
    }

    if (action === "add_backlink_monitor") {
      const defaultSite = await getSiteBaseUrl();
      const sourceUrl = String(body.sourceUrl || "").trim();
      const targetUrl = String(body.targetUrl || defaultSite).trim();
      if (!sourceUrl.startsWith("http")) {
        return NextResponse.json({ error: "Geçerli bir https:// kaynak URL girin." }, { status: 400 });
      }
      const sourceDomain = new URL(sourceUrl).hostname;
      const created = await prisma.seoBacklinkMonitor.upsert({
        where: { sourceUrl: sourceUrl.slice(0, 190) },
        create: {
          sourceUrl: sourceUrl.slice(0, 190),
          sourceDomain: sourceDomain.slice(0, 118),
          targetUrl: targetUrl.slice(0, 250),
          expectedAnchor: typeof body.expectedAnchor === "string" ? body.expectedAnchor.slice(0, 148) : null,
          platform: typeof body.platform === "string" ? body.platform.slice(0, 46) : "EXTERNAL",
          costTry: body.costTry ? Number(body.costTry) : null,
        },
        update: {
          targetUrl: targetUrl.slice(0, 250),
          expectedAnchor: typeof body.expectedAnchor === "string" ? body.expectedAnchor.slice(0, 148) : undefined,
        },
      });
      const check = await runBacklinkMonitorCheck();
      return NextResponse.json({ ok: true, created, check });
    }

    if (action === "refresh_impact") {
      const result = await refreshImpactReport();
      if (!result.ok) return NextResponse.json({ ok: false, error: result.error || "Etki raporu hesaplanamadı." });
      return NextResponse.json({ ok: true, result: { overall: result.overall } });
    }

    if (action === "fetch_gsc_live") {
      const days = Number(body.days) === 90 ? 90 : 28;
      const result = await fetchGscLiveQueryPages(days);
      if (!result.ok) return NextResponse.json({ ok: false, error: result.error });
      return NextResponse.json({ ok: true, days: result.days, rows: result.rows });
    }

    if (action === "run_site_health") {
      const result = await runSiteHealthCheck();
      return NextResponse.json({ ok: true, result: { issues: result.issues.length } });
    }

    if (action === "run_index_monitor") {
      const result = await runIndexMonitorCheck();
      return NextResponse.json({
        ok: true,
        result: { indexed: result.indexedCount, notIndexed: result.notIndexedCount, errors: result.errorCount },
      });
    }

    if (action === "refresh_cluster_links") {
      const result = await refreshClusterLinks();
      return NextResponse.json({ ok: true, result });
    }

    if (action === "scan_link_opps") {
      const result = await runLinkOpportunityScan({ force: true, draftTop: 5 });
      if (!result.ok) return NextResponse.json({ ok: false, error: result.error || "Tarama başarısız." });
      return NextResponse.json({ ok: true, result });
    }

    if (action === "update_link_opp") {
      const domain = String(body.domain || "");
      const defaultSite = await getSiteBaseUrl();
      const result = await updateLinkOpportunity(domain, {
        status: typeof body.status === "string" ? body.status : undefined,
        note: typeof body.note === "string" ? body.note : undefined,
        wonUrl: typeof body.wonUrl === "string" ? body.wonUrl.trim() : undefined,
        contactEmails: Array.isArray(body.contactEmails) ? body.contactEmails.map(String) : undefined,
      });
      if (!result.ok) return NextResponse.json({ ok: false, error: result.error });
      const won = result.item;
      if (won && won.status === "LINK_WON" && won.wonUrl && /^https?:\/\//i.test(won.wonUrl)) {
        try {
          await prisma.seoBacklinkMonitor.upsert({
            where: { sourceUrl: won.wonUrl.slice(0, 190) },
            create: {
              sourceUrl: won.wonUrl.slice(0, 190),
              sourceDomain: won.domain.slice(0, 118),
              targetUrl: (won.pitch?.targetUrl || defaultSite).slice(0, 250),
              platform: "OUTREACH",
            },
            update: {},
          });
          await runBacklinkMonitorCheck();
        } catch {
          // ignore
        }
      }
      return NextResponse.json({ ok: true, item: result.item });
    }

    if (action === "draft_link_opp_pitch") {
      const result = await regenerateLinkOpportunityPitch(String(body.domain || ""), body.refreshContacts !== false);
      return NextResponse.json(result.ok ? { ok: true, item: result.item } : { ok: false, error: result.error });
    }

    if (action === "check_backlinks") {
      const result = await runBacklinkMonitorCheck();
      return NextResponse.json({ ok: true, result });
    }

    if (action === "add_competitor") {
      const rawDom = String(body.domain || "")
        .trim()
        .toLowerCase()
        .replace(/^https?:\/\//, "")
        .replace(/^www\./, "")
        .split("/")[0];
      if (!rawDom || !rawDom.includes(".")) {
        return NextResponse.json({ error: "Geçerli bir domain girin (örn: smsonay.com)." }, { status: 400 });
      }
      const list = await getTrackedCompetitors();
      if (!list.some((c) => c.domain === rawDom)) {
        list.push({
          domain: rawDom,
          label: String(body.label || "SMS Onay Rakibi").trim().slice(0, 80),
          estMonthlyTraffic: 0,
          organicKeywords: 0,
          source: "MANUAL",
          lastScannedAt: new Date().toISOString(),
        });
        await saveTrackedCompetitors(list);
      }
      return NextResponse.json({ ok: true, competitors: list });
    }

    if (action === "remove_competitor") {
      const dom = String(body.domain || "").trim().toLowerCase();
      const list = (await getTrackedCompetitors()).filter((c) => c.domain !== dom);
      await saveTrackedCompetitors(list);
      return NextResponse.json({ ok: true, competitors: list });
    }

    if (action === "mine_competitors") {
      const result = await discoverCompetitorKeywordsWithDataForSeo({
        maxCompetitors: 4,
        maxKeywordsPerCompetitor: 50,
        minVolume: 50,
      });
      return NextResponse.json({ ok: true, result });
    }

    if (action === "add_keyword") {
      const kw = String(body.keyword || "").trim();
      if (!isCommerciallyRelevantKeyword(kw)) {
        return NextResponse.json({ error: "Bu kelime ticari alaka/güvenlik filtresinden geçemedi." }, { status: 400 });
      }
      const created = await prisma.seoKeywordTarget.upsert({
        where: { keyword: kw.slice(0, 190) },
        create: {
          keyword: kw.slice(0, 190),
          normalizedKeyword: kw.toLocaleLowerCase("tr-TR").slice(0, 190),
          clusterName: typeof body.clusterName === "string" && body.clusterName.trim() ? body.clusterName.trim().slice(0, 118) : "whatsapp",
          tier: Number(body.tier || 2),
          sourceTrack: String(body.sourceTrack || "CATALOG_DRIVEN"),
          serpPreferredType: inferPreferredSerpType(kw),
          monthlySearchVolume: Number(body.monthlySearchVolume || 100),
          opportunityScore: 75,
          targetUrl: typeof body.targetUrl === "string" && body.targetUrl.trim() ? body.targetUrl.trim().slice(0, 250) : null,
        },
        update: {
          status: "ACTIVE",
        },
      });
      return NextResponse.json({ ok: true, created });
    }

    if (action === "save_config") {
      const current = await getSeoAutopilotConfig();
      const incoming = (body.config || {}) as Record<string, unknown>;
      const merged = {
        ...current,
        mode: ["FULL_AUTO", "SEMI_AUTO", "PAUSED"].includes(String(incoming.mode)) ? String(incoming.mode) : current.mode,
        maxBlogsPerDay: Math.min(5, Math.max(0, Number(incoming.maxBlogsPerDay ?? current.maxBlogsPerDay))),
        maxMetaFixesPerDay: Math.min(20, Math.max(0, Number(incoming.maxMetaFixesPerDay ?? current.maxMetaFixesPerDay))),
        maxAuditRepairsPerDay: Math.min(50, Math.max(0, Number(incoming.maxAuditRepairsPerDay ?? current.maxAuditRepairsPerDay))),
        gscSiteUrl: typeof incoming.gscSiteUrl === "string" ? incoming.gscSiteUrl.trim() : current.gscSiteUrl,
        gscServiceAccountJson:
          typeof incoming.gscServiceAccountJson === "string" && incoming.gscServiceAccountJson !== "__CONFIGURED__"
            ? incoming.gscServiceAccountJson.trim()
            : current.gscServiceAccountJson,
        serpbearUrl: typeof incoming.serpbearUrl === "string" ? incoming.serpbearUrl.trim() : current.serpbearUrl,
        serpbearApiKey:
          typeof incoming.serpbearApiKey === "string" && incoming.serpbearApiKey !== "__CONFIGURED__"
            ? incoming.serpbearApiKey.trim()
            : current.serpbearApiKey,
        dataForSeoLogin: typeof incoming.dataForSeoLogin === "string" ? incoming.dataForSeoLogin.trim() : current.dataForSeoLogin,
        dataForSeoPassword:
          typeof incoming.dataForSeoPassword === "string" && incoming.dataForSeoPassword !== "__CONFIGURED__"
            ? incoming.dataForSeoPassword.trim()
            : current.dataForSeoPassword,
        indexNowKey: typeof incoming.indexNowKey === "string" ? incoming.indexNowKey.trim() : current.indexNowKey,
        monthlyReportEmail: typeof incoming.monthlyReportEmail === "string" ? incoming.monthlyReportEmail.trim() : current.monthlyReportEmail,
      };

      await prisma.siteSetting.upsert({
        where: { key: "seo.autopilot" },
        create: { key: "seo.autopilot", group: "SEO", valueJson: merged as unknown as object },
        update: { valueJson: merged as unknown as object },
      });

      invalidateServerCache("seo:");
      return NextResponse.json({ ok: true });
    }

    if (action === "add_rule") {
      const title = String(body.title || "").trim();
      const content = String(body.content || "").trim();
      if (!title || !content) {
        return NextResponse.json({ error: "Başlık ve kural içeriği zorunludur." }, { status: 400 });
      }
      await upsertAmuraRule({
        id: `rule-custom-${Date.now()}`,
        scope: (["GLOBAL", "MODULE", "FEATURE"].includes(String(body.scope)) ? String(body.scope) : "GLOBAL") as
          | "GLOBAL"
          | "MODULE"
          | "FEATURE",
        scopeKey: String(body.scopeKey || "all"),
        ruleType: (["DO", "DONT", "EXCLUSION", "THRESHOLD"].includes(String(body.ruleType)) ? String(body.ruleType) : "DO") as
          | "DO"
          | "DONT"
          | "EXCLUSION"
          | "THRESHOLD",
        title: title.slice(0, 195),
        content: content.slice(0, 1500),
        priority: Math.min(95, Math.max(10, Number(body.priority || 75))),
        isActive: true,
        source: "ADMIN_PANEL",
      });
      return NextResponse.json({ ok: true });
    }

    if (action === "delete_rule") {
      const id = String(body.id || "");
      if (id.startsWith("rule-global-constitution-")) {
        return NextResponse.json({ error: "Katman-A Anayasa kuralları silinemez." }, { status: 400 });
      }
      await deleteAmuraRule(id);
      return NextResponse.json({ ok: true });
    }

    if (action === "ping_watchdog") {
      const result = await runModelWatchdogCheck(true);
      return NextResponse.json({ ok: true, result });
    }

    if (action === "reindex_pgvector") {
      const result = await reIndexAllAmuraEmbeddings(250, 120);
      return NextResponse.json({ ok: result.ok, result, error: result.error });
    }

    return NextResponse.json({ error: `Bilinmeyen işlem: ${action}` }, { status: 400 });
  } catch (err) {
    console.error("[SEO_KONTROL_POST_ERROR]", err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "İşlem sırasında hata oluştu." },
      { status: 500 }
    );
  }
}
