"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  Activity,
  AlertTriangle,
  Brain,
  CheckCircle2,
  Copy,
  Database,
  ExternalLink,
  FileText,
  Globe,
  Layers,
  Loader2,
  Mic,
  MicOff,
  Play,
  Plus,
  Radar,
  RefreshCw,
  RotateCcw,
  Save,
  ShieldCheck,
  Sparkles,
  Trash2,
  TrendingUp,
} from "lucide-react";

interface SeoRunStepUi {
  name: string;
  label: string;
  status: "OK" | "WARN" | "FAILED";
  durationMs: number;
  detail?: string;
  error?: string;
  aiModels?: Array<{ model: string; ok: number; fail: number; lastError?: string }>;
}

interface SeoRunRecordUi {
  id: string;
  task: string;
  startedAt: string;
  finishedAt: string | null;
  durationMs: number;
  status: "OK" | "WARN" | "FAILED";
  steps: SeoRunStepUi[];
}

type TabId = "ACTIVITY" | "OVERVIEW" | "KEYWORDS" | "COUNCIL" | "REPORTS" | "GEO_PR" | "GOVERNANCE";

interface LinkOppUi {
  domain: string;
  kind: "BLOG_OR_MEDIA" | "DIRECTORY";
  score: number;
  status: string;
  linkedCompetitors: string[];
  sampleUrls: string[];
  sampleTitles: string[];
  maxRank: number;
  country: string | null;
  contactEmails: string[];
  pitch: { subject: string; body: string; targetUrl: string; angle: string } | null;
  note: string;
  wonUrl: string | null;
}

const LINK_OPP_STATUS_LABELS: Record<string, string> = {
  NEW: "Yeni",
  DRAFTED: "Taslak hazır",
  CONTACTED: "E-posta gönderildi",
  REPLIED: "Yanıt geldi",
  LINK_WON: "Link alındı",
  REJECTED: "Reddetti",
  IGNORED: "Yok say",
};

interface DashboardPayload {
  config: {
    mode: "FULL_AUTO" | "SEMI_AUTO" | "PAUSED";
    maxBlogsPerDay: number;
    maxMetaFixesPerDay: number;
    maxAuditRepairsPerDay: number;
    gscSiteUrl: string;
    gscServiceAccountJson: string;
    serpbearUrl: string;
    serpbearApiKey: string;
    dataForSeoLogin: string;
    dataForSeoPassword: string;
    indexNowKey: string;
    monthlyReportEmail: string;
  };
  reviewReward: {
    enabled: boolean;
    discountPercent: number;
    validDays: number;
  };
  keywords: Array<{
    id: string;
    keyword: string;
    clusterName: string;
    tier: number;
    sourceTrack: string;
    serpPreferredType: string;
    status: string;
    monthlySearchVolume: number;
    opportunityScore: number;
    currentPosition: number | null;
    previousPosition: number | null;
    clicks28d: number;
    impressions28d: number;
    targetUrl: string | null;
    urlCooldownUntil: string | null;
    createdAt?: string;
  }>;
  latestAudit: {
    id: string;
    pagesScanned: number;
    overallScore: number;
    metaScore: number;
    contentScore: number;
    mediaScore: number;
    schemaScore: number;
    crawlScore: number;
    complianceScore: number;
    openIssuesCount: number;
    autoFixedCount: number;
    createdAt: string;
    issues: Array<{
      id: string;
      targetUrl: string;
      dimension: string;
      issueCode: string;
      severity: string;
      message: string;
      status: string;
      fixedValue: string | null;
    }>;
  } | null;
  actions: Array<{
    id: string;
    actionType: string;
    targetUrl: string;
    keyword: string | null;
    templateKey: string | null;
    isWildcardExperiment: boolean;
    providerModel: string | null;
    criticScore: number | null;
    rationale: string | null;
    status: string;
    evaluateAfter: string;
    createdAt: string;
  }>;
  councilSessions: Array<{
    id: string;
    sessionType: string;
    topic: string;
    proposerModel: string;
    criticModel: string;
    judgeModel: string | null;
    proposerThesis: string;
    criticCounter: string;
    finalVerdict: string;
    wildcardProposalsJson: unknown;
    memoryLearned: string | null;
    createdAt: string;
  }>;
  strategyWeights: Array<{
    id: string;
    strategyKey: string;
    label: string;
    category: string;
    weight: number;
    winCount: number;
    lossCount: number;
    councilNote: string | null;
  }>;
  geoProbes: Array<{
    id: string;
    promptText: string;
    category: string;
    providerModel: string;
    amuraMentioned: boolean;
    gapActionNeeded: string | null;
    createdAt: string;
  }>;
  prDrafts: Array<{
    id: string;
    platform: string;
    title: string;
    targetUrl: string;
    anchorText: string;
    anchorCategory: string;
    contentHtml: string;
    estimatedCostTry: number | null;
    status: string;
    createdAt: string;
  }>;
  backlinks: Array<{
    id: string;
    sourceUrl: string;
    sourceDomain: string;
    targetUrl: string;
    platform: string;
    httpStatus: number | null;
    linkFound: boolean;
    isDofollow: boolean;
    status: string;
    lastCheckedAt: string | null;
  }>;
  reports: Array<{
    id: string;
    periodLabel: string;
    formatType: string;
    title: string;
    executiveSummary: string;
    createdAt: string;
    emailedAt: string | null;
  }>;
  collections: Array<{
    id: string;
    slug: string;
    title: string;
    focusKeyword: string;
    viewCount: number;
    isActive: boolean;
  }>;
  aiOrders: Array<{
    id: string;
    orderNumber: string;
    aiReferrerSource: string | null;
    grandTotalTry: number;
    createdAt: string;
  }>;
  clusterPlan?: Array<{
    key: string;
    label: string;
    totalVolume: number;
    keywordCount: number;
    headKeyword: string | null;
    impressions28d: number;
    isFocus: boolean;
    pillar: { slug: string; title: string; words: number } | null;
    supports: Array<{ slug: string; title: string; words: number }>;
  }>;
  impactReport?: {
    ok: boolean;
    error?: string;
    generatedAt: string;
    siteTrendRatio: number | null;
    overall: Record<"WAITING" | "NODATA" | "UP" | "NEUTRAL" | "DOWN", number>;
    summary: Record<string, Record<"WAITING" | "NODATA" | "UP" | "NEUTRAL" | "DOWN", number>>;
    rows: Array<{
      actionId: string;
      actionType: string;
      url: string;
      keyword: string | null;
      ageDays: number;
      beforeImprPerDay: number;
      afterImprPerDay: number;
      beforeClicks: number;
      afterClicks: number;
      beforePos: number | null;
      afterPos: number | null;
      adjustedRatio: number | null;
      verdict: "WAITING" | "NODATA" | "UP" | "NEUTRAL" | "DOWN";
    }>;
  } | null;
  siteHealth?: {
    generatedAt: string;
    issues: string[];
    pageSpeed: Array<{ url: string; label: string; ok: boolean; error?: string; performance?: number; seo?: number; lcpMs?: number; cls?: number }>;
    schema: Array<{ url: string; label: string; ok: boolean; httpStatus: number; types: string[]; missing: string[] }>;
    sitemap: { ok: boolean; error?: string; urlCount: number; sampled: number; badStatus: Array<{ url: string; status: number }>; robotsHasSitemap: boolean };
  } | null;
  indexMonitor?: {
    generatedAt: string;
    siteUrl: string;
    indexedCount: number;
    notIndexedCount: number;
    errorCount: number;
    issues: string[];
    results: Array<{
      url: string;
      label: string;
      ok: boolean;
      error?: string;
      verdict?: string;
      coverageState?: string;
      indexed?: boolean;
      robotsBlocked?: boolean;
      canonicalMismatch?: boolean;
      userCanonical?: string;
      googleCanonical?: string;
    }>;
  } | null;
  gscLive?: Array<{
    query: string;
    pageUrl: string;
    clicks: number;
    impressions: number;
    position: number | null;
    lastSeen: string;
  }>;
  linkOpps?: {
    items: LinkOppUi[];
    lastRun: {
      at: string;
      ok: boolean;
      error?: string;
      competitorsScanned: string[];
      rawLinksSeen: number;
      skipped: Record<string, number>;
      newFound: number;
      updated: number;
      drafted: number;
    } | null;
  };
  runLogs?: {
    runs: SeoRunRecordUi[];
    sentinelRuns: SeoRunRecordUi[];
  };
  blogsInReview?: Array<{
    id: string;
    slug: string;
    title: string;
    seoScore: number;
    updatedAt: string;
  }>;
  competitors?: Array<{
    domain: string;
    label: string;
    estMonthlyTraffic: number;
    organicKeywords: number;
    source: string;
    lastScannedAt: string;
  }>;
  quota?: {
    litellm: {
      connected: boolean;
      keyAlias: string | null;
      spendUsd: number;
      maxBudgetUsd: number | null;
      remainingBudgetUsd: number | null;
      budgetResetAt: string | null;
      rpmLimit: number | null;
      tpmLimit: number | null;
      softBudgetCooldown: boolean;
      modelSpend: Array<{ model: string; spendUsd: number }>;
      circuitBreaker: Array<{ alias: string; remainingSec: number }>;
      error?: string;
    } | null;
    dataForSeoBalanceUsd: number | null;
  };
  rules: Array<{
    id: string;
    scope: string;
    scopeKey: string;
    ruleType: string;
    title: string;
    content: string;
    priority: number;
    source: string;
  }>;
  memories: Array<{
    id: string;
    category: string;
    clusterName: string;
    summary: string;
    createdAt: string;
  }>;
  watchdog: {
    litellmReachable: boolean;
    registeredModelsCount: number;
    providerBreakdown: Record<string, number>;
    pgvector: {
      connected: boolean;
      mode: string;
      memoriesCount: number;
      embeddingsCount: number;
      rulesCount: number;
      lastError?: string | null;
    };
    roleChecks: Array<{
      role: string;
      label: string;
      ok: boolean;
      modelUsed: string;
      provider: string;
      latencyMs: number;
    }>;
  } | null;
}

export function SeoControlCenterClient() {
  const [tab, setTab] = useState<TabId>("ACTIVITY");
  const [actFilter, setActFilter] = useState<"ALL" | "PROBLEM">("ALL");
  const [data, setData] = useState<DashboardPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);
  const [toast, setToast] = useState<{ type: "ok" | "err"; msg: string } | null>(null);

  // Form states
  const [newKw, setNewKw] = useState("");
  const [newKwCluster, setNewKwCluster] = useState("vibratorler");
  const [newKwTrack, setNewKwTrack] = useState("CATALOG_DRIVEN");
  const [newCompDomain, setNewCompDomain] = useState("");
  const [newCompLabel, setNewCompLabel] = useState("Büyük Niş Rakip");
  const [kwSortBy, setKwSortBy] = useState<
    "monthlySearchVolume" | "opportunityScore" | "currentPosition" | "traffic" | "createdAt"
  >("monthlySearchVolume");
  const [kwSortDir, setKwSortDir] = useState<"desc" | "asc">("desc");
  const [reportFormat, setReportFormat] = useState<"CLIENT_PDF" | "INTERNAL_TECH">("CLIENT_PDF");
  const [reportDays, setReportDays] = useState(30);
  const [prPlatform, setPrPlatform] = useState<"R10" | "MEDIUM" | "SUBSTACK" | "WHITEPRESS" | "COLLABORATOR">("R10");
  const [blSourceUrl, setBlSourceUrl] = useState("");
  const [blTargetUrl, setBlTargetUrl] = useState("https://onaytrk-sms-onay-onayturk-t1rwl8-370765-169-58-50-200.sslip.io");
  const [blPlatform, setBlPlatform] = useState("R10");
  const [oppOpen, setOppOpen] = useState<string | null>(null);
  const [oppFilter, setOppFilter] = useState<"ACTIVE" | "ALL">("ACTIVE");
  const [gscRange, setGscRange] = useState<28 | 90>(28);
  const [gsc90Rows, setGsc90Rows] = useState<DashboardPayload["gscLive"] | null>(null);
  const [gsc90Loading, setGsc90Loading] = useState(false);

  const switchGscRange = useCallback(
    async (next: 28 | 90) => {
      setGscRange(next);
      if (next === 90 && gsc90Rows === null && !gsc90Loading) {
        setGsc90Loading(true);
        try {
          const res = await fetch("/api/admin/seo-kontrol", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ action: "fetch_gsc_live", days: 90 }),
          });
          const json = (await res.json()) as { ok?: boolean; rows?: DashboardPayload["gscLive"]; error?: string };
          if (json.ok && Array.isArray(json.rows)) {
            setGsc90Rows(json.rows);
          } else {
            setToast({ type: "err", msg: json.error || "90 günlük GSC verisi alınamadı." });
            setGscRange(28);
          }
        } catch {
          setToast({ type: "err", msg: "90 günlük GSC verisi alınamadı." });
          setGscRange(28);
        } finally {
          setGsc90Loading(false);
        }
      }
    },
    [gsc90Rows, gsc90Loading]
  );

  const [ruleTitle, setRuleTitle] = useState("");
  const [ruleContent, setRuleContent] = useState("");
  const [ruleType, setRuleType] = useState<"DO" | "DONT" | "EXCLUSION" | "THRESHOLD">("DO");
  const [recording, setRecording] = useState(false);
  const mediaRecRef = useRef<MediaRecorder | null>(null);

  const [cfgForm, setCfgForm] = useState<DashboardPayload["config"] | null>(null);
  const [reviewForm, setReviewForm] = useState<DashboardPayload["reviewReward"]>({
    enabled: true,
    discountPercent: 10,
    validDays: 30,
  });

  const loadAll = useCallback(async () => {
    try {
      const res = await fetch("/api/admin/seo-kontrol", { cache: "no-store" });
      if (!res.ok) throw new Error("Veriler yüklenemedi.");
      const json = (await res.json()) as DashboardPayload;
      setData(json);
      setCfgForm(json.config);
      setReviewForm(json.reviewReward);
    } catch (e) {
      setToast({ type: "err", msg: e instanceof Error ? e.message : "Bağlantı hatası" });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  async function runAction(actionKey: string, payload: Record<string, unknown>, successMsg: string) {
    setBusy(actionKey);
    setToast(null);
    try {
      const res = await fetch("/api/admin/seo-kontrol", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: actionKey, ...payload }),
      });
      const json = await res.json();
      if (!res.ok || json.ok === false) {
        throw new Error(json.error || "İşlem tamamlanamadı.");
      }
      setToast({ type: "ok", msg: successMsg });
      await loadAll();
    } catch (e) {
      setToast({ type: "err", msg: e instanceof Error ? e.message : "Hata oluştu." });
    } finally {
      setBusy(null);
    }
  }

  async function toggleVoiceRuleDictation() {
    if (recording && mediaRecRef.current) {
      mediaRecRef.current.stop();
      setRecording(false);
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const rec = new MediaRecorder(stream);
      const chunks: BlobPart[] = [];
      rec.ondataavailable = (ev) => chunks.push(ev.data);
      rec.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        const blob = new Blob(chunks, { type: "audio/webm" });
        const fd = new FormData();
        fd.append("audio", blob, "voice.webm");
        setBusy("voice");
        try {
          const res = await fetch("/api/admin/seo-kontrol/voice", { method: "POST", body: fd });
          const json = await res.json();
          if (!res.ok || !json.ok) throw new Error(json.error || "Whisper çözümlenemedi.");
          setRuleContent((prev) => (prev ? `${prev} ${json.text}` : json.text));
          setToast({ type: "ok", msg: "Sesli Türkçe kural metne dönüştürüldü (whisper-tr)." });
        } catch (err) {
          setToast({ type: "err", msg: err instanceof Error ? err.message : "Ses hatası" });
        } finally {
          setBusy(null);
        }
      };
      mediaRecRef.current = rec;
      rec.start();
      setRecording(true);
    } catch {
      setToast({ type: "err", msg: "Mikrofon izni alınamadı." });
    }
  }

  if (loading || !data) {
    return (
      <div className="flex min-h-[420px] items-center justify-center gap-2 text-sm text-[#475467]">
        <Loader2 className="h-5 w-5 animate-spin text-[#6941C6]" />
        <span>OnayTR SEO &amp; GEO Komuta Merkezi yükleniyor...</span>
      </div>
    );
  }

  const geoMentioned = data.geoProbes.filter((g) => g.amuraMentioned).length;
  const geoRate = data.geoProbes.length > 0 ? Math.round((geoMentioned / data.geoProbes.length) * 100) : 0;
  const healthScore = data.latestAudit?.overallScore ?? 0;
  const aiRevenue = data.aiOrders.reduce((s, o) => s + o.grandTotalTry, 0);

  return (
    <div className="space-y-6">
      {/* Üst Başlık & Hızlı Vardiya Tetikleyiciler */}
      <div className="flex flex-wrap items-start justify-between gap-4 rounded-2xl border border-[#EAECF0] bg-white p-5 shadow-2xs">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-[#F4EBFF] px-2.5 py-0.5 text-[11px] font-bold text-[#6941C6]">
              <Radar className="h-3.5 w-3.5" />
              <span>TAM OTONOM SEO &amp; GEO MOTORU</span>
            </span>
            <span
              className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                data.config.mode === "FULL_AUTO"
                  ? "bg-emerald-50 text-emerald-700"
                  : data.config.mode === "SEMI_AUTO"
                    ? "bg-amber-50 text-amber-700"
                    : "bg-rose-50 text-rose-700"
              }`}
            >
              Mod: {data.config.mode}
            </span>
            <span className="rounded-full bg-[#F2F4F7] px-2.5 py-0.5 text-[11px] font-semibold text-[#344054]">
              LiteLLM: {data.watchdog?.litellmReachable ? `${data.watchdog.registeredModelsCount} Model Aktif` : "Fallback"}
            </span>
            <span className="rounded-full bg-[#F2F4F7] px-2.5 py-0.5 text-[11px] font-semibold text-[#344054]">
              pgvector: {data.watchdog?.pgvector.connected ? `${data.watchdog.pgvector.memoriesCount} Hafıza` : "Hazır Değil"}
            </span>
          </div>
          <h1 className="text-2xl font-bold text-[#101828]">OnayTR SEO &amp; GEO Komuta Merkezi</h1>
          <p className="text-xs text-[#667085]">
            150+ Kriterli Derin Teknik Denetçi • 4 Sağlayıcılı Yapay Zeka Konseyi • 21 Günlük Auto-Rollback • Kurumsal Sunum PDF Raporu
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            disabled={busy !== null}
            onClick={() =>
              runAction(
                "run_deep_audit",
                { autoRepair: true, maxRepairs: 20 },
                "Derin Teknik SEO Taraması tamamlandı ve uygun kusurlar kaynakta onarıldı."
              )
            }
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-[#6941C6] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#53389E] disabled:opacity-50"
          >
            {busy === "run_deep_audit" ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Activity className="h-3.5 w-3.5" />}
            <span>Tam Tarama &amp; Kaynakta Onar</span>
          </button>

          <button
            type="button"
            disabled={busy !== null}
            onClick={() =>
              runAction("run_daily_shift", {}, "Gece SEO vardiyası başarıyla çalıştırıldı.")
            }
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-[#D0D5DD] bg-white px-3 py-2 text-xs font-semibold text-[#344054] hover:bg-[#F9FAFB] disabled:opacity-50"
          >
            {busy === "run_daily_shift" ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Play className="h-3.5 w-3.5 text-[#6941C6]" />}
            <span>Günlük Vardiya</span>
          </button>

          <button
            type="button"
            disabled={busy !== null}
            onClick={() =>
              runAction(
                "publish_guide_now",
                { forceWildcard: false },
                "Yeni Servis Entegreli SEO Rehber yazısı üretildi ve değerlendirildi."
              )
            }
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-[#D0D5DD] bg-white px-3 py-2 text-xs font-semibold text-[#344054] hover:bg-[#F9FAFB] disabled:opacity-50"
          >
            {busy === "publish_guide_now" ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Sparkles className="h-3.5 w-3.5 text-[#D91E7C]" />}
            <span>Şimdi Rehber Yayınla</span>
          </button>
        </div>
      </div>

      {toast && (
        <div
          className={`flex items-center justify-between rounded-xl border px-4 py-3 text-xs font-medium ${
            toast.type === "ok"
              ? "border-emerald-200 bg-emerald-50 text-emerald-800"
              : "border-rose-200 bg-rose-50 text-rose-800"
          }`}
        >
          <span>{toast.msg}</span>
          <button type="button" onClick={() => setToast(null)} className="font-bold opacity-70 hover:opacity-100">
            ×
          </button>
        </div>
      )}

      {/* KPI Özet Kartları */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
        <div className="rounded-2xl border border-[#EAECF0] bg-white p-4">
          <p className="text-[11px] font-semibold text-[#667085]">Site Teknik Sağlık Skoru</p>
          <p className={`mt-1 text-3xl font-extrabold tabular-nums ${healthScore >= 85 ? "text-emerald-600" : healthScore >= 65 ? "text-amber-600" : "text-rose-600"}`}>
            {healthScore}<span className="text-sm font-medium text-[#98A2B3]">/100</span>
          </p>
          <p className="mt-1 text-[11px] text-[#667085]">
            {data.latestAudit ? `${data.latestAudit.autoFixedCount} kaynakta onarıldı` : "İlk taramayı başlatın"}
          </p>
        </div>

        <div className="rounded-2xl border border-[#EAECF0] bg-white p-4">
          <p className="text-[11px] font-semibold text-[#667085]">Takip Edilen Kelime</p>
          <p className="mt-1 text-3xl font-extrabold text-[#101828] tabular-nums">{data.keywords.length}</p>
          <p className="mt-1 text-[11px] text-[#667085]">
            {data.keywords.filter((k) => k.sourceTrack === "MARKET_MAGNET").length} Muadil Mıknatıs
          </p>
        </div>

        <div className="rounded-2xl border border-[#EAECF0] bg-white p-4">
          <p className="text-[11px] font-semibold text-[#667085]">GEO AI Görünürlük Oranı</p>
          <p className="mt-1 text-3xl font-extrabold text-[#6941C6] tabular-nums">%{geoRate}</p>
          <p className="mt-1 text-[11px] text-[#667085]">
            {geoMentioned}/{data.geoProbes.length} çoklu model testinde
          </p>
        </div>

        <div className="rounded-2xl border border-[#EAECF0] bg-white p-4">
          <p className="text-[11px] font-semibold text-[#667085]">AI Kaynaklı Siparişler</p>
          <p className="mt-1 text-3xl font-extrabold text-[#101828] tabular-nums">{data.aiOrders.length}</p>
          <p className="mt-1 text-[11px] text-emerald-700 font-semibold tabular-nums">
            {aiRevenue.toLocaleString("tr-TR")} TL ciro
          </p>
        </div>

        <div className="rounded-2xl border border-[#EAECF0] bg-white p-4">
          <p className="text-[11px] font-semibold text-[#667085]">Otonom Aksiyon / Rollback</p>
          <p className="mt-1 text-3xl font-extrabold text-[#101828] tabular-nums">{data.actions.length}</p>
          <p className="mt-1 text-[11px] text-[#667085]">
            {data.actions.filter((a) => a.status === "KEPT_WIN").length} kazanan • {data.actions.filter((a) => a.status === "ROLLED_BACK").length} geri alındı
          </p>
        </div>
      </div>

      {/* Sekme Menüsü */}
      <div className="flex flex-wrap gap-1.5 border-b border-[#EAECF0] pb-2">
        {[
          { id: "ACTIVITY" as TabId, label: "Canlı Günlük & Hatalar", icon: Activity },
{ id: "OVERVIEW" as TabId, label: "Derin Teknik Sağlık (0-100)", icon: Activity },
          { id: "KEYWORDS" as TabId, label: "Kelimeler & Koleksiyonlar", icon: TrendingUp },
          { id: "COUNCIL" as TabId, label: "AI Konsey & Auto-Rollback", icon: Brain },
          { id: "REPORTS" as TabId, label: "AI Rapor Üretici (PDF)", icon: FileText },
          { id: "GEO_PR" as TabId, label: "GEO, Tedarik & PR Bekçisi", icon: Globe },
          { id: "GOVERNANCE" as TabId, label: "AI Modeller, pgvector & Ayarlar", icon: Database },
        ].map((t) => {
          const Icon = t.icon;
          const active = tab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`inline-flex cursor-pointer items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold transition ${
                active
                  ? "bg-[#111315] text-white"
                  : "bg-white text-[#475467] border border-[#EAECF0] hover:bg-[#F9FAFB]"
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              <span>{t.label}</span>
            </button>
          );
        })}
      </div>

      {data.quota?.dataForSeoBalanceUsd != null && data.quota.dataForSeoBalanceUsd <= 1 && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-semibold text-rose-800">
          DataForSEO bakiyesi bitmek üzere (${data.quota.dataForSeoBalanceUsd.toFixed(2)}). Günlük sıra takibi, AI Overview izleme, ChatGPT GEO testi
          ve Link Fırsatı Bulucu çalışmaz. Kredi yükleyin.
        </div>
      )}

      {/* ==================== TAB 0: CANLI GÜNLÜK & HATALAR ==================== */}
      {tab === "ACTIVITY" &&
        (() => {
          const TASK_LABEL: Record<string, string> = {
            seo_daily: "Gece Vardiyası (her gece 03:30)",
            seo_weekly: "Haftalık Büyüme & Konsey (Pzt/Per 05:00)",
            seo_monthly: "Aylık Büyük Kurul (Ayın 1'i 06:00)",
            seo_sentinel: "4 Saatlik Canlı Bekçi",
          };
          const statusStyle = (s: string) =>
            s === "OK"
              ? "bg-emerald-50 text-emerald-700 border-emerald-200"
              : s === "WARN"
                ? "bg-amber-50 text-amber-800 border-amber-200"
                : "bg-rose-50 text-rose-700 border-rose-200";
          const statusText = (s: string) =>
            s === "OK" ? "BAŞARILI" : s === "WARN" ? "YEDEKLE TAMAMLANDI" : "HATA";
          const fmt = (iso: string) =>
            new Date(iso).toLocaleString("tr-TR", {
              day: "2-digit",
              month: "2-digit",
              hour: "2-digit",
              minute: "2-digit",
            });
          const fmtDur = (ms: number) =>
            ms >= 60000 ? `${Math.floor(ms / 60000)} dk ${Math.round((ms % 60000) / 1000)} sn` : `${Math.max(1, Math.round(ms / 1000))} sn`;

          const runs = data.runLogs?.runs || [];
          const sentinelRuns = data.runLogs?.sentinelRuns || [];
          const lastOf = (task: string) => runs.find((r) => r.task === task);

          const modelAgg = new Map<string, { ok: number; fail: number; lastError?: string }>();
          for (const r of [...runs.slice(0, 8), ...sentinelRuns.slice(0, 4)]) {
            for (const st of r.steps) {
              for (const m of st.aiModels || []) {
                const cur = modelAgg.get(m.model) || { ok: 0, fail: 0 };
                cur.ok += m.ok;
                cur.fail += m.fail;
                if (m.lastError) cur.lastError = m.lastError;
                modelAgg.set(m.model, cur);
              }
            }
          }
          const modelRows = [...modelAgg.entries()].sort((a, b) => b[1].ok + b[1].fail - (a[1].ok + a[1].fail));

          const problemActions = data.actions.filter(
            (a) => a.status === "ROLLED_BACK" || a.actionType === "SELF_VERIFY_ROLLBACK"
          );
          const shownActions = (actFilter === "PROBLEM" ? problemActions : data.actions).slice(0, 80);

          const renderRun = (r: SeoRunRecordUi, open: boolean) => (
            <details key={r.id} open={open} className="rounded-xl border border-[#EAECF0] bg-white">
              <summary className="flex cursor-pointer flex-wrap items-center justify-between gap-2 px-4 py-3">
                <div className="flex flex-wrap items-center gap-2">
                  <span className={`rounded-full border px-2.5 py-0.5 text-[10px] font-bold ${statusStyle(r.status)}`}>
                    {statusText(r.status)}
                  </span>
                  <span className="text-xs font-bold text-[#101828]">{TASK_LABEL[r.task] || r.task}</span>
                </div>
                <span className="text-[11px] text-[#667085] tabular-nums">
                  {fmt(r.startedAt)} • süre {fmtDur(r.durationMs)} • {r.steps.length} adım
                </span>
              </summary>
              <div className="divide-y divide-[#F2F4F7] border-t border-[#F2F4F7]">
                {r.steps.map((st, i) => (
                  <div key={`${r.id}-${i}`} className="px-4 py-2.5 text-xs space-y-1">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span className={`rounded border px-1.5 py-0.5 text-[10px] font-bold ${statusStyle(st.status)}`}>
                          {statusText(st.status)}
                        </span>
                        <span className="font-semibold text-[#101828]">{st.label}</span>
                      </div>
                      <span className="text-[11px] text-[#98A2B3] tabular-nums">{fmtDur(st.durationMs)}</span>
                    </div>
                    {st.detail && <p className="text-[11px] text-[#475467] break-words">{st.detail}</p>}
                    {st.error && (
                      <p className="rounded bg-rose-50 px-2 py-1 text-[11px] font-semibold text-rose-700 break-words">
                        Hata: {st.error}
                      </p>
                    )}
                    {st.aiModels && st.aiModels.length > 0 && (
                      <div className="flex flex-wrap gap-1.5 pt-0.5">
                        {st.aiModels.map((m) => (
                          <span
                            key={m.model}
                            title={m.lastError || ""}
                            className={`rounded border px-1.5 py-0.5 font-mono text-[10px] ${
                              m.fail > 0 ? "border-amber-200 bg-amber-50 text-amber-900" : "border-[#EAECF0] bg-[#F9FAFB] text-[#344054]"
                            }`}
                          >
                            {m.model}: {m.ok} başarılı{m.fail > 0 ? ` / ${m.fail} başarısız` : ""}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </details>
          );

          return (
            <div className="space-y-6">
              {/* Üst Özet: son vardiyalar */}
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
                {(["seo_daily", "seo_weekly", "seo_monthly"] as const).map((task) => {
                  const r = lastOf(task);
                  return (
                    <div key={task} className="rounded-2xl border border-[#EAECF0] bg-white p-4 space-y-1.5">
                      <p className="text-[11px] font-bold uppercase text-[#667085]">{TASK_LABEL[task]}</p>
                      {r ? (
                        <>
                          <span className={`inline-block rounded-full border px-2.5 py-0.5 text-[10px] font-bold ${statusStyle(r.status)}`}>
                            {statusText(r.status)}
                          </span>
                          <p className="text-xs text-[#475467]">
                            {fmt(r.startedAt)} • {fmtDur(r.durationMs)}
                          </p>
                        </>
                      ) : (
                        <p className="text-xs font-semibold text-amber-700">Henüz kayıtlı çalışma yok (bir sonraki vardiyada dolacak)</p>
                      )}
                    </div>
                  );
                })}
                <div className="rounded-2xl border border-[#EAECF0] bg-white p-4 space-y-1.5">
                  <p className="text-[11px] font-bold uppercase text-[#667085]">{TASK_LABEL.seo_sentinel}</p>
                  {sentinelRuns[0] ? (
                    <>
                      <span className={`inline-block rounded-full border px-2.5 py-0.5 text-[10px] font-bold ${statusStyle(sentinelRuns[0].status)}`}>
                        {statusText(sentinelRuns[0].status)}
                      </span>
                      <p className="text-xs text-[#475467]">
                        {fmt(sentinelRuns[0].startedAt)} • {fmtDur(sentinelRuns[0].durationMs)}
                      </p>
                    </>
                  ) : (
                    <p className="text-xs font-semibold text-amber-700">Henüz kayıt yok (4 saatte bir çalışır)</p>
                  )}
                </div>
              </div>

              {/* Yayından çekilen / inceleme bekleyen bloglar */}
              {(data.blogsInReview?.length || 0) > 0 && (
                <div className="rounded-2xl border border-amber-200 bg-amber-50 p-4 space-y-2">
                  <p className="text-xs font-bold text-amber-900">
                    Yayından çekilen / inceleme bekleyen bloglar ({data.blogsInReview?.length}) — kalite kapısı ya da canlı bekçi geçirmedi
                  </p>
                  <ul className="space-y-1 text-xs text-amber-900">
                    {data.blogsInReview?.map((b) => (
                      <li key={b.id} className="flex flex-wrap justify-between gap-2">
                        <span className="font-semibold">{b.title}</span>
                        <span className="font-mono text-[11px]">/blog/{b.slug}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {/* Vardiya günlüğü */}
              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="text-sm font-bold text-[#101828]">
                    Vardiya Günlüğü — her adımın süresi, sonucu, hatası ve hangi yapay zekanın çalıştığı
                  </h2>
                  <button
                    type="button"
                    disabled={busy !== null}
                    onClick={() => loadAll()}
                    className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-[#D0D5DD] bg-white px-3 py-1.5 text-xs font-semibold text-[#344054]"
                  >
                    <RefreshCw className="h-3.5 w-3.5" />
                    <span>Yenile</span>
                  </button>
                </div>
                {runs.length === 0 ? (
                  <p className="rounded-xl border border-dashed border-[#D0D5DD] bg-white p-6 text-center text-xs text-[#667085]">
                    Adım adım günlük bu sürümle başladı; ilk kayıt bir sonraki vardiyada (03:30 / 05:00) burada görünecek.
                  </p>
                ) : (
                  runs.slice(0, 12).map((r, idx) => renderRun(r, idx === 0))
                )}
              </div>

              {sentinelRuns.length > 0 && (
                <div className="space-y-2">
                  <h3 className="text-sm font-bold text-[#101828]">Canlı Bekçi (4 saatte bir) — son kontroller</h3>
                  {sentinelRuns.slice(0, 6).map((r) => renderRun(r, false))}
                </div>
              )}

              {/* Model karnesi */}
              {modelRows.length > 0 && (
                <div className="rounded-2xl border border-[#EAECF0] bg-white p-5 space-y-3">
                  <h3 className="text-sm font-bold text-[#101828]">Yapay Zeka Model Karnesi (son vardiyalar)</h3>
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead className="border-b border-[#EAECF0] bg-[#F9FAFB] text-[11px] font-bold text-[#475467]">
                        <tr>
                          <th className="px-3 py-2">Model</th>
                          <th className="px-3 py-2">Başarılı çağrı</th>
                          <th className="px-3 py-2">Başarısız çağrı</th>
                          <th className="px-3 py-2">Son hata</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#F2F4F7]">
                        {modelRows.map(([model, st]) => (
                          <tr key={model}>
                            <td className="px-3 py-2 font-mono font-semibold text-[#101828]">{model}</td>
                            <td className="px-3 py-2 tabular-nums text-emerald-700">{st.ok}</td>
                            <td className={`px-3 py-2 tabular-nums ${st.fail > 0 ? "font-bold text-rose-600" : "text-[#98A2B3]"}`}>
                              {st.fail}
                            </td>
                            <td className="px-3 py-2 text-[11px] text-[#667085] break-words">{st.lastError || "—"}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {/* İşlem defteri */}
              <div className="rounded-2xl border border-[#EAECF0] bg-white p-5 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-sm font-bold text-[#101828]">
                    İşlem Defteri — sitede yapılan her değişiklik ({data.actions.length} kayıt)
                  </h3>
                  <select
                    value={actFilter}
                    onChange={(e) => setActFilter(e.target.value as "ALL" | "PROBLEM")}
                    className="rounded-lg border border-[#D0D5DD] px-2.5 py-1.5 text-xs"
                  >
                    <option value="ALL">Tümü</option>
                    <option value="PROBLEM">Yalnız geri alınanlar / sorunlular ({problemActions.length})</option>
                  </select>
                </div>
                <div className="max-h-[520px] overflow-y-auto divide-y divide-[#F2F4F7] text-xs">
                  {shownActions.map((a) => (
                    <div key={a.id} className="py-2.5 space-y-0.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span
                            className={`rounded px-1.5 py-0.5 text-[10px] font-bold ${
                              a.status === "ROLLED_BACK" || a.actionType === "SELF_VERIFY_ROLLBACK"
                                ? "bg-rose-50 text-rose-700"
                                : "bg-[#F4EBFF] text-[#6941C6]"
                            }`}
                          >
                            {a.actionType}
                          </span>
                          <span className="font-mono text-[11px] font-semibold text-[#344054]">{a.targetUrl}</span>
                        </div>
                        <span className="text-[11px] text-[#98A2B3] tabular-nums">{fmt(a.createdAt)}</span>
                      </div>
                      <p className="text-[11px] text-[#667085]">
                        Model: <span className="font-mono font-semibold">{a.providerModel || "—"}</span>
                        {a.criticScore != null ? ` • Eleştirmen puanı: ${a.criticScore}/10` : ""} • Durum: {a.status}
                      </p>
                      {a.rationale && <p className="text-[11px] text-[#475467] break-words">{a.rationale}</p>}
                    </div>
                  ))}
                  {shownActions.length === 0 && (
                    <p className="py-6 text-center text-xs text-[#667085]">Bu filtrede kayıt yok.</p>
                  )}
                </div>
              </div>
            </div>
          );
        })()}

      {/* ==================== TAB 1: DERİN TEKNİK SAĞLIK ==================== */}
      {tab === "OVERVIEW" && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          {/* Etki Panosu */}
          <div className="lg:col-span-12 rounded-2xl border border-[#EAECF0] bg-white p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="max-w-3xl">
                <h2 className="text-sm font-bold text-[#101828]">Etki Panosu: Yaptığımız Değişiklikler İşe Yarıyor mu?</h2>
                <p className="text-xs text-[#667085]">
                  Her aksiyondan önceki 14 gün ile sonraki günler Google Search Console&apos;da sayfa bazında karşılaştırılır; sitenin genel eğilimi
                  düzeltme olarak uygulanır. En az 10 gün geçmeden ve yeterli gösterim olmadan hüküm verilmez. Bilgilendiricidir, kendiliğinden geri almaz.
                </p>
              </div>
              <button
                type="button"
                disabled={busy !== null}
                onClick={() => runAction("refresh_impact", {}, "Etki raporu güncellendi.")}
                className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-[#6941C6] px-3.5 py-1.5 text-xs font-semibold text-white disabled:opacity-60"
              >
                {busy === "refresh_impact" ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <TrendingUp className="h-3.5 w-3.5" />}
                <span>Şimdi Hesapla</span>
              </button>
            </div>
            {!data.impactReport ? (
              <p className="text-xs text-[#667085]">Henüz rapor yok. Gece vardiyası otomatik hesaplar ya da &quot;Şimdi Hesapla&quot;ya basın.</p>
            ) : !data.impactReport.ok ? (
              <p className="text-xs text-rose-700">Hesaplanamadı: {data.impactReport.error}</p>
            ) : (
              <div className="space-y-3">
                <div className="flex flex-wrap gap-2 text-[11px] font-semibold">
                  <span className="rounded-full bg-emerald-50 px-2.5 py-1 text-emerald-700">Artış: {data.impactReport.overall.UP}</span>
                  <span className="rounded-full bg-slate-100 px-2.5 py-1 text-slate-700">Nötr: {data.impactReport.overall.NEUTRAL}</span>
                  <span className="rounded-full bg-rose-50 px-2.5 py-1 text-rose-700">Düşüş: {data.impactReport.overall.DOWN}</span>
                  <span className="rounded-full bg-amber-50 px-2.5 py-1 text-amber-700">Ölçüm bekliyor: {data.impactReport.overall.WAITING}</span>
                  <span className="rounded-full bg-slate-50 px-2.5 py-1 text-slate-500">Yetersiz veri: {data.impactReport.overall.NODATA}</span>
                  {data.impactReport.siteTrendRatio != null && (
                    <span className="rounded-full bg-[#F4EBFF] px-2.5 py-1 text-[#6941C6]">Site geneli gösterim eğilimi ×{data.impactReport.siteTrendRatio}</span>
                  )}
                </div>
                <div className="max-h-72 overflow-y-auto divide-y divide-[#F2F4F7] text-xs">
                  {data.impactReport.rows
                    .filter((r) => r.verdict !== "WAITING")
                    .slice(0, 30)
                    .map((r) => (
                      <div key={r.actionId} className="py-2 flex flex-wrap items-center justify-between gap-2">
                        <div className="min-w-0">
                          <p className="truncate font-semibold text-[#101828]">{r.url}</p>
                          <p className="text-[11px] text-[#667085]">
                            {r.actionType} · {r.ageDays} gün önce · günlük gösterim {r.beforeImprPerDay} → {r.afterImprPerDay} · tıklama {r.beforeClicks} → {r.afterClicks}
                            {r.beforePos != null || r.afterPos != null ? ` · sıra ${r.beforePos ?? "-"} → ${r.afterPos ?? "-"}` : ""}
                          </p>
                        </div>
                        <span
                          className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold ${
                            r.verdict === "UP"
                              ? "bg-emerald-50 text-emerald-700"
                              : r.verdict === "DOWN"
                                ? "bg-rose-50 text-rose-700"
                                : "bg-slate-100 text-slate-600"
                          }`}
                        >
                          {r.verdict === "UP" ? "ARTIŞ" : r.verdict === "DOWN" ? "DÜŞÜŞ" : r.verdict === "NODATA" ? "VERİ YOK" : "NÖTR"}
                        </span>
                      </div>
                    ))}
                  {data.impactReport.rows.filter((r) => r.verdict !== "WAITING").length === 0 && (
                    <p className="py-2 text-[11px] text-[#667085]">Henüz hüküm verilecek kadar olgunlaşmış aksiyon yok.</p>
                  )}
                </div>
              </div>
            )}
          </div>

          {/* Konu Kümeleri */}
          <div className="lg:col-span-12 rounded-2xl border border-[#EAECF0] bg-white p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="max-w-3xl">
                <h2 className="text-sm font-bold text-[#101828]">Konu Kümeleri (Pillar + Günlük Destek Yazıları)</h2>
                <p className="text-xs text-[#667085]">
                  Günlük blog artık rastgele değil: hacmi en yüksek konu kümelerinde önce bir ana (pillar) rehber yazılır, sonraki günlerde o kümenin
                  alt sorularına destek yazıları gelir. Destek yazıları pillar&apos;a, pillar da onlara bağlanır.
                </p>
              </div>
              <button
                type="button"
                disabled={busy !== null}
                onClick={() => runAction("refresh_cluster_links", {}, "Küme iç linkleri güncellendi.")}
                className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-[#D0D5DD] px-3 py-1.5 text-xs font-semibold text-[#344054] disabled:opacity-60"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                <span>İç Linkleri Yenile</span>
              </button>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="border-b border-[#EAECF0] text-left text-[11px] text-[#667085]">
                    <th className="py-2 pr-3 font-semibold">Küme</th>
                    <th className="py-2 pr-3 font-semibold">Aylık hacim</th>
                    <th className="py-2 pr-3 font-semibold">Pillar rehber</th>
                    <th className="py-2 pr-3 font-semibold">Destek yazısı</th>
                    <th className="py-2 font-semibold">Bir sonraki</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F2F4F7]">
                  {(data.clusterPlan || []).map((c) => (
                    <tr key={c.key}>
                      <td className="py-2 pr-3 font-semibold text-[#101828]">
                        {c.label}
                        {!c.isFocus && <span className="ml-1 text-[10px] font-normal text-[#98A2B3]">(odak dışı)</span>}
                      </td>
                      <td className="py-2 pr-3">{c.totalVolume.toLocaleString("tr-TR")}</td>
                      <td className="py-2 pr-3">
                        {c.pillar ? (
                          <a href={`/blog/${c.pillar.slug}`} target="_blank" rel="noreferrer" className="text-[#6941C6] underline">
                            {c.pillar.title.slice(0, 48)} ({c.pillar.words} kelime)
                          </a>
                        ) : (
                          <span className="text-amber-700">Yok</span>
                        )}
                      </td>
                      <td className="py-2 pr-3">{c.supports.length}</td>
                      <td className="py-2 text-[#667085]">
                        {!c.pillar && c.isFocus ? `Pillar: "${c.headKeyword}"` : c.isFocus ? "Destek yazısı" : "-"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {(data.clusterPlan || []).length === 0 && <p className="py-2 text-xs text-[#667085]">Küme verisi yok (aktif kelime gerekir).</p>}
            </div>
          </div>

          {/* Site Sağlığı */}
          <div className="lg:col-span-12 rounded-2xl border border-[#EAECF0] bg-white p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="max-w-3xl">
                <h2 className="text-sm font-bold text-[#101828]">Site Sağlığı: Hız, Yapılandırılmış Veri, Sitemap</h2>
                <p className="text-xs text-[#667085]">
                  Canlı sitede mobil PageSpeed, ürün/kategori/blog JSON-LD şemaları ve sitemap/robots kontrolü. Haftalık otomatik çalışır.
                </p>
              </div>
              <button
                type="button"
                disabled={busy !== null}
                onClick={() => runAction("run_site_health", {}, "Site sağlığı denetimi tamamlandı.")}
                className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-[#6941C6] px-3.5 py-1.5 text-xs font-semibold text-white disabled:opacity-60"
              >
                {busy === "run_site_health" ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <ShieldCheck className="h-3.5 w-3.5" />}
                <span>Şimdi Denetle</span>
              </button>
            </div>
            {!data.siteHealth ? (
              <p className="text-xs text-[#667085]">Henüz denetim yok. &quot;Şimdi Denetle&quot; (yaklaşık 1-3 dk sürebilir).</p>
            ) : (
              <div className="space-y-3 text-xs">
                <p className="text-[11px] text-[#667085]">Son denetim: {new Date(data.siteHealth.generatedAt).toLocaleString("tr-TR")}</p>
                {data.siteHealth.issues.length === 0 ? (
                  <p className="rounded-lg bg-emerald-50 px-3 py-2 font-semibold text-emerald-700">Bulgu yok.</p>
                ) : (
                  <ul className="list-disc space-y-1 rounded-lg bg-amber-50 px-6 py-2 text-amber-800">
                    {data.siteHealth.issues.map((i, idx) => (
                      <li key={idx}>{i}</li>
                    ))}
                  </ul>
                )}
                <div className="grid grid-cols-1 gap-3 md:grid-cols-4">
                  {data.siteHealth.pageSpeed.map((p) => (
                    <div key={p.url} className="rounded-xl border border-[#EAECF0] p-3">
                      <p className="font-semibold text-[#101828]">{p.label} (mobil)</p>
                      {p.ok ? (
                        <p className="text-[11px] text-[#475467]">
                          Performans <b>{p.performance}</b> · SEO <b>{p.seo}</b>
                          <br />
                          LCP {((p.lcpMs ?? 0) / 1000).toFixed(1)} sn · CLS {p.cls}
                        </p>
                      ) : (
                        <p className="text-[11px] text-rose-700">{p.error}</p>
                      )}
                    </div>
                  ))}
                </div>
                <p className="text-[11px] text-[#475467]">
                  Sitemap: {data.siteHealth.sitemap.urlCount} URL · örneklenen {data.siteHealth.sitemap.sampled} · hatalı {data.siteHealth.sitemap.badStatus.length} ·
                  robots.txt Sitemap satırı {data.siteHealth.sitemap.robotsHasSitemap ? "var" : "YOK"}
                </p>
              </div>
            )}
          </div>

          {/* İndeksleme Durumu (GSC URL Inspection) */}
          <div className="lg:col-span-6 rounded-2xl border border-[#EAECF0] bg-white p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="max-w-xl">
                <h2 className="text-sm font-bold text-[#101828]">İndeksleme Durumu</h2>
                <p className="text-xs text-[#667085]">
                  Google&apos;ın örnek sayfaları gerçekten indeksleyip indekslemediği (URL Inspection API). Haftalık otomatik çalışır.
                </p>
              </div>
              <button
                type="button"
                disabled={busy !== null}
                onClick={() => runAction("run_index_monitor", {}, "İndeksleme izleyici tamamlandı.")}
                className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-[#6941C6] px-3.5 py-1.5 text-xs font-semibold text-white disabled:opacity-60"
              >
                {busy === "run_index_monitor" ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <ShieldCheck className="h-3.5 w-3.5" />}
                <span>Şimdi Kontrol Et</span>
              </button>
            </div>
            {!data.indexMonitor ? (
              <p className="text-xs text-[#667085]">Henüz kontrol yok. &quot;Şimdi Kontrol Et&quot; (yaklaşık 10-30 sn sürer, GSC servis hesabı gerekir).</p>
            ) : (
              <div className="space-y-3 text-xs">
                <p className="text-[11px] text-[#667085]">Son kontrol: {new Date(data.indexMonitor.generatedAt).toLocaleString("tr-TR")}</p>
                <div className="flex gap-4">
                  <span className="rounded-lg bg-emerald-50 px-3 py-1.5 font-semibold text-emerald-700">
                    İndeksli: {data.indexMonitor.indexedCount}
                  </span>
                  <span className="rounded-lg bg-amber-50 px-3 py-1.5 font-semibold text-amber-700">
                    İndekssiz: {data.indexMonitor.notIndexedCount}
                  </span>
                  {data.indexMonitor.errorCount > 0 && (
                    <span className="rounded-lg bg-rose-50 px-3 py-1.5 font-semibold text-rose-700">
                      Hata: {data.indexMonitor.errorCount}
                    </span>
                  )}
                </div>
                {data.indexMonitor.issues.length > 0 && (
                  <ul className="list-disc space-y-1 rounded-lg bg-amber-50 px-6 py-2 text-amber-800">
                    {data.indexMonitor.issues.map((i, idx) => (
                      <li key={idx}>{i}</li>
                    ))}
                  </ul>
                )}
                <div className="max-h-64 overflow-auto rounded-lg border border-[#EAECF0]">
                  <table className="w-full text-left text-[11px]">
                    <thead className="sticky top-0 bg-[#F9FAFB] text-[#667085]">
                      <tr>
                        <th className="px-2 py-1.5">Sayfa</th>
                        <th className="px-2 py-1.5">Durum</th>
                      </tr>
                    </thead>
                    <tbody>
                      {data.indexMonitor.results.map((r) => (
                        <tr key={r.url} className="border-t border-[#EAECF0]">
                          <td className="px-2 py-1.5">
                            <a href={r.url} target="_blank" rel="noreferrer" className="text-[#6941C6] hover:underline">
                              {r.label}
                            </a>
                          </td>
                          <td className="px-2 py-1.5">
                            {!r.ok ? (
                              <span className="text-rose-700">{r.error}</span>
                            ) : r.robotsBlocked ? (
                              <span className="font-semibold text-rose-700">robots.txt engelliyor!</span>
                            ) : r.indexed ? (
                              <span className="text-emerald-700">İndeksli ({r.coverageState})</span>
                            ) : (
                              <span className="text-amber-700">
                                İndeksli değil ({r.coverageState || r.verdict}
                                {r.canonicalMismatch ? ", canonical uyuşmazlığı" : ""})
                              </span>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </div>

          {/* Search Console Canlı (eşiksiz ham veri — 28 Gün / 90 Gün sekmeli) */}
          <div className="lg:col-span-6 rounded-2xl border border-[#EAECF0] bg-white p-5 space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h2 className="text-sm font-bold text-[#101828]">Search Console Canlı</h2>
                <p className="text-xs text-[#667085]">
                  Son {gscRange === 90 ? "90 günün (3 ay)" : "28 günün"} tüm sorgu × sayfa verisi, eşiksiz (marka aramaları dahil).
                </p>
              </div>
              <div className="inline-flex rounded-lg border border-[#D0D5DD] bg-[#F9FAFB] p-0.5 text-[11px] font-semibold">
                <button
                  type="button"
                  onClick={() => switchGscRange(28)}
                  className={`rounded-md px-2.5 py-1 transition ${
                    gscRange === 28 ? "bg-[#101828] text-white" : "text-[#475467] hover:text-[#101828]"
                  }`}
                >
                  Son 28 Gün
                </button>
                <button
                  type="button"
                  onClick={() => switchGscRange(90)}
                  disabled={gsc90Loading}
                  className={`rounded-md px-2.5 py-1 transition ${
                    gscRange === 90 ? "bg-[#101828] text-white" : "text-[#475467] hover:text-[#101828]"
                  }`}
                >
                  {gsc90Loading ? "Yükleniyor..." : "Son 90 Gün"}
                </button>
              </div>
            </div>
            {(() => {
              const activeGscRows = gscRange === 90 ? gsc90Rows || [] : data.gscLive || [];
              if (gscRange === 90 && gsc90Loading) {
                return <p className="text-xs text-[#667085]">Google Search Console 90 günlük verisi çekiliyor...</p>;
              }
              if (activeGscRows.length === 0) {
                return <p className="text-xs text-[#667085]">Son {gscRange} günde kayıt yok.</p>;
              }
              return (
                <div className="max-h-72 overflow-auto rounded-lg border border-[#EAECF0]">
                  <table className="w-full text-left text-[11px]">
                    <thead className="sticky top-0 bg-[#F9FAFB] text-[#667085]">
                      <tr>
                        <th className="px-2 py-1.5">Sorgu</th>
                        <th className="px-2 py-1.5">Sayfa</th>
                        <th className="px-2 py-1.5 text-right">Gösterim</th>
                        <th className="px-2 py-1.5 text-right">Tık.</th>
                        <th className="px-2 py-1.5 text-right">Sıra</th>
                      </tr>
                    </thead>
                    <tbody>
                      {activeGscRows.slice(0, 100).map((r, idx) => (
                        <tr key={`${r.query}-${r.pageUrl}-${idx}`} className="border-t border-[#EAECF0]">
                          <td className="px-2 py-1.5">{r.query}</td>
                          <td className="max-w-[220px] truncate px-2 py-1.5 text-[#667085]" title={r.pageUrl}>
                            {r.pageUrl.replace(/^https?:\/\/[^/]+/i, "")}
                          </td>
                          <td className="px-2 py-1.5 text-right">{r.impressions}</td>
                          <td className="px-2 py-1.5 text-right">{r.clicks}</td>
                          <td className="px-2 py-1.5 text-right">{r.position ?? "-"}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              );
            })()}
          </div>

          <div className="lg:col-span-5 rounded-2xl border border-[#EAECF0] bg-white p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-bold text-[#101828]">6 Boyutlu Teknik SEO Sağlık Karnesi</h2>
              <span className="text-xs font-semibold text-[#667085]">
                {data.latestAudit?.pagesScanned || 0} sayfa tarandı
              </span>
            </div>

            {data.latestAudit ? (
              <div className="space-y-3">
                {[
                  { label: "Meta, Başlık & Sosyal Kartlar", val: data.latestAudit.metaScore, max: 20 },
                  { label: "H1/H2 Hiyerarşi & İçerik Derinliği", val: data.latestAudit.contentScore, max: 20 },
                  { label: "Görsel Alt Etiketleri & Medya", val: data.latestAudit.mediaScore, max: 15 },
                  { label: "JSON-LD Şema Bütünlüğü", val: data.latestAudit.schemaScore, max: 15 },
                  { label: "Taranabilirlik, 404 & İç Linkler", val: data.latestAudit.crawlScore, max: 15 },
                  { label: "KVKK & Yasal Uyumluluk Kalkanı", val: data.latestAudit.complianceScore, max: 15 },
                ].map((bar) => {
                  const pct = Math.round((bar.val / bar.max) * 100);
                  return (
                    <div key={bar.label} className="space-y-1">
                      <div className="flex justify-between text-xs">
                        <span className="font-medium text-[#344054]">{bar.label}</span>
                        <span className="font-bold tabular-nums text-[#101828]">
                          {bar.val}/{bar.max}
                        </span>
                      </div>
                      <div className="h-2 w-full overflow-hidden rounded-full bg-[#F2F4F7]">
                        <div
                          className={`h-full rounded-full ${pct >= 80 ? "bg-emerald-500" : pct >= 55 ? "bg-amber-500" : "bg-rose-500"}`}
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : (
              <p className="text-xs text-[#667085]">
                Henüz tarama yapılmadı. Sağ üstten <strong>Tam Tarama &amp; Kaynakta Onar</strong> butonuna tıklayın.
              </p>
            )}

            {/* Admin Şalterli & Oranı Ayarlanabilir Gizli Yorum Teşvik Kuponu */}
            <div className="mt-4 rounded-xl border border-[#E9D7FE] bg-[#F9F5FF] p-4 space-y-3">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-xs font-bold text-[#53389E]">⭐⭐⭐⭐⭐ Yorum Teşvik Kuponu (Google Yıldız Çarkı)</p>
                  <p className="text-[11px] text-[#6941C6]">
                    Anonim yorum bırakan müşteriye otomatik tanımlanacak kupon şalteri ve yüzdesi
                  </p>
                </div>
                <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-bold text-[#53389E]">
                  <input
                    type="checkbox"
                    checked={reviewForm.enabled}
                    onChange={(e) => setReviewForm((p) => ({ ...p, enabled: e.target.checked }))}
                    className="h-4 w-4 accent-[#6941C6]"
                  />
                  <span>{reviewForm.enabled ? "AÇIK" : "KAPALI"}</span>
                </label>
              </div>
              <div className="flex flex-wrap items-center gap-3">
                <label className="text-xs text-[#344054]">
                  İndirim Oranı (%):
                  <input
                    type="number"
                    min={1}
                    max={50}
                    value={reviewForm.discountPercent}
                    onChange={(e) =>
                      setReviewForm((p) => ({ ...p, discountPercent: Number(e.target.value || 10) }))
                    }
                    className="ml-2 w-20 rounded-lg border border-[#D0D5DD] bg-white px-2.5 py-1 text-xs font-bold"
                  />
                </label>
                <label className="text-xs text-[#344054]">
                  Geçerlilik (Gün):
                  <input
                    type="number"
                    min={3}
                    max={180}
                    value={reviewForm.validDays}
                    onChange={(e) =>
                      setReviewForm((p) => ({ ...p, validDays: Number(e.target.value || 30) }))
                    }
                    className="ml-2 w-20 rounded-lg border border-[#D0D5DD] bg-white px-2.5 py-1 text-xs font-bold"
                  />
                </label>
                <button
                  type="button"
                  disabled={busy !== null}
                  onClick={() =>
                    runAction(
                      "save_config",
                      { config: cfgForm, reviewReward: reviewForm },
                      `Yorum ödül kuponu kaydedildi (${reviewForm.enabled ? `%${reviewForm.discountPercent} Aktif` : "Kapalı"}).`
                    )
                  }
                  className="ml-auto inline-flex cursor-pointer items-center gap-1 rounded-lg bg-[#6941C6] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#53389E]"
                >
                  <Save className="h-3.5 w-3.5" />
                  <span>Kaydet</span>
                </button>
              </div>
            </div>
          </div>

          <div className="lg:col-span-7 rounded-2xl border border-[#EAECF0] bg-white p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-bold text-[#101828]">
                Son Taramada Tespit Edilen &amp; Kaynakta Onarılan Kusurlar
              </h2>
              <span className="text-xs text-[#667085]">
                Açık: {data.latestAudit?.openIssuesCount || 0} • Onarılan: {data.latestAudit?.autoFixedCount || 0}
              </span>
            </div>
            <div className="max-h-[460px] overflow-y-auto divide-y divide-[#F2F4F7]">
              {(data.latestAudit?.issues || []).map((iss) => (
                <div key={iss.id} className="py-3 flex items-start justify-between gap-3 text-xs">
                  <div className="space-y-0.5">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span
                        className={`rounded px-1.5 py-0.5 text-[10px] font-bold ${
                          iss.status === "AUTO_FIXED"
                            ? "bg-emerald-50 text-emerald-700"
                            : iss.severity === "CRITICAL"
                              ? "bg-rose-50 text-rose-700"
                              : "bg-amber-50 text-amber-700"
                        }`}
                      >
                        {iss.status === "AUTO_FIXED" ? "ONARILDI (SSR)" : iss.severity}
                      </span>
                      <span className="font-mono text-[11px] font-semibold text-[#344054]">
                        {iss.targetUrl}
                      </span>
                      <span className="text-[10px] text-[#98A2B3]">{iss.issueCode}</span>
                    </div>
                    <p className="text-[#475467]">{iss.message}</p>
                    {iss.fixedValue && (
                      <p className="text-[11px] text-emerald-700">✓ Uygulanan: {iss.fixedValue}</p>
                    )}
                  </div>
                </div>
              ))}
              {(!data.latestAudit || data.latestAudit.issues.length === 0) && (
                <p className="py-8 text-center text-xs text-[#667085]">
                  Henüz denetim kaydı yok. Yukarıdan tam tarama başlatabilirsiniz.
                </p>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ==================== TAB 2: KELİMELER & KOLEKSİYONLAR ==================== */}
      {tab === "KEYWORDS" && (
        <div className="space-y-6">
          {/* Kelime Sağlığı */}
          {(() => {
            const act = data.keywords.filter((k) => k.status === "ACTIVE");
            const noPage = act.filter((k) => !k.targetUrl);
            const noImpr = act.filter((k) => k.targetUrl && k.impressions28d === 0);
            const seen = act.filter((k) => k.impressions28d > 0);
            const top = seen.filter((k) => k.currentPosition != null && k.currentPosition < 8);
            const striking = seen.filter((k) => k.currentPosition != null && k.currentPosition >= 8 && k.currentPosition <= 30);
            const rising = act.filter((k) => k.currentPosition != null && k.previousPosition != null && k.previousPosition - k.currentPosition >= 2);
            const falling = act.filter((k) => k.currentPosition != null && k.previousPosition != null && k.currentPosition - k.previousPosition >= 3);
            const untracked = act.filter((k) => k.currentPosition == null);
            const tile = (label: string, n: number, tone: string) => (
              <div className={`rounded-xl border px-3 py-2 ${tone}`}>
                <p className="text-lg font-bold">{n}</p>
                <p className="text-[11px] font-semibold">{label}</p>
              </div>
            );
            return (
              <div className="rounded-2xl border border-[#EAECF0] bg-white p-5 space-y-3">
                <div>
                  <h2 className="text-sm font-bold text-[#101828]">Kelime Sağlığı ({act.length} aktif kelime)</h2>
                  <p className="text-xs text-[#667085]">
                    Hangi kelimeyi Google gösteriyor, hangisi sayfasız, hangisi sıra kazanıyor ya da kaybediyor.
                  </p>
                </div>
                <div className="grid grid-cols-2 gap-2 md:grid-cols-4 lg:grid-cols-8">
                  {tile("Hedef sayfası yok", noPage.length, "border-rose-200 bg-rose-50 text-rose-800")}
                  {tile("Sayfa var, gösterim yok", noImpr.length, "border-amber-200 bg-amber-50 text-amber-800")}
                  {tile("Gösterim alıyor", seen.length, "border-emerald-200 bg-emerald-50 text-emerald-800")}
                  {tile("İlk 8", top.length, "border-emerald-200 bg-emerald-50 text-emerald-800")}
                  {tile("8-30. sıra (sıçrama)", striking.length, "border-sky-200 bg-sky-50 text-sky-800")}
                  {tile("Yükselen", rising.length, "border-emerald-200 bg-emerald-50 text-emerald-800")}
                  {tile("Düşen", falling.length, "border-rose-200 bg-rose-50 text-rose-800")}
                  {tile("Sırası ölçülmemiş", untracked.length, "border-slate-200 bg-slate-50 text-slate-700")}
                </div>
                {seen.length > 0 && (
                  <div className="text-[11px] text-[#475467]">
                    <b>Gösterim alanlar:</b>{" "}
                    {seen
                      .slice()
                      .sort((a, b) => b.impressions28d - a.impressions28d)
                      .slice(0, 8)
                      .map((k) => `${k.keyword} (${k.impressions28d} gösterim, ${k.clicks28d} tık, sıra ${k.currentPosition ?? "-"})`)
                      .join(" · ")}
                  </div>
                )}
              </div>
            );
          })()}
          {/* Takip Edilen Büyük Rakipler (Aylık Organik Trafik) */}
          <div className="rounded-2xl border border-[#EAECF0] bg-white p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-sm font-bold text-[#101828]">
                  Takip Edilen En Büyük Türkiye Rakipleri ({data.competitors?.length || 0})
                </h2>
                <p className="text-[11px] text-[#667085]">
                  DataForSEO Google TR indeksinden aylık tahmini organik trafiğe (ETV) göre sıralı — haftalık otonom kelime keşfinde kullanılır.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <input
                  value={newCompDomain}
                  onChange={(e) => setNewCompDomain(e.target.value)}
                  placeholder="rakipdomain.com"
                  className="w-40 rounded-lg border border-[#D0D5DD] px-2.5 py-1.5 text-xs"
                />
                <input
                  value={newCompLabel}
                  onChange={(e) => setNewCompLabel(e.target.value)}
                  placeholder="Etiket"
                  className="w-36 rounded-lg border border-[#D0D5DD] px-2.5 py-1.5 text-xs"
                />
                <button
                  type="button"
                  disabled={busy !== null || !newCompDomain.trim()}
                  onClick={async () => {
                    await runAction(
                      "add_competitor",
                      { domain: newCompDomain, label: newCompLabel },
                      `"${newCompDomain}" rakip listesine eklendi.`
                    );
                    setNewCompDomain("");
                  }}
                  className="inline-flex cursor-pointer items-center gap-1 rounded-lg bg-[#6941C6] px-3 py-1.5 text-xs font-semibold text-white"
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>Rakip Ekle</span>
                </button>
                <button
                  type="button"
                  disabled={busy !== null}
                  onClick={() =>
                    runAction(
                      "mine_competitors",
                      {},
                      "En büyük rakiplerin Google TR ilk 20 kelimeleri taranıp havuza aktarıldı."
                    )
                  }
                  className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-[#D0D5DD] bg-[#F9FAFB] px-3 py-1.5 text-xs font-semibold text-[#344054] hover:bg-white"
                >
                  {busy === "mine_competitors" ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RefreshCw className="h-3.5 w-3.5" />}
                  <span>Rakiplerden Kelime Çek</span>
                </button>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-[#EAECF0] bg-[#F9FAFB] text-[11px] font-bold text-[#475467]">
                  <tr>
                    <th className="px-3 py-2">Rakip Domain</th>
                    <th className="px-3 py-2">Segment</th>
                    <th className="px-3 py-2">Tahmini Aylık Trafik (ETV)</th>
                    <th className="px-3 py-2">Organik Kelime</th>
                    <th className="px-3 py-2 text-right">İşlem</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F2F4F7]">
                  {(data.competitors || []).map((c) => (
                    <tr key={c.domain} className="hover:bg-[#F9FAFB]">
                      <td className="px-3 py-2 font-mono font-semibold text-[#101828]">
                        <a
                          href={`https://${c.domain}`}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 hover:text-[#6941C6]"
                        >
                          <span>{c.domain}</span>
                          <ExternalLink className="h-3 w-3 text-[#98A2B3]" />
                        </a>
                      </td>
                      <td className="px-3 py-2 text-[#475467]">{c.label}</td>
                      <td className="px-3 py-2 font-bold text-emerald-700 tabular-nums">
                        {c.estMonthlyTraffic > 0 ? `~${c.estMonthlyTraffic.toLocaleString("tr-TR")} / ay` : "—"}
                      </td>
                      <td className="px-3 py-2 tabular-nums text-[#344054]">
                        {c.organicKeywords > 0 ? c.organicKeywords.toLocaleString("tr-TR") : "—"}
                      </td>
                      <td className="px-3 py-2 text-right">
                        <button
                          type="button"
                          disabled={busy !== null}
                          onClick={() =>
                            runAction("remove_competitor", { domain: c.domain }, `"${c.domain}" listeden çıkarıldı.`)
                          }
                          className="cursor-pointer text-[11px] font-semibold text-rose-600 hover:underline"
                        >
                          Sil
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div className="flex flex-wrap items-end justify-between gap-3 rounded-2xl border border-[#EAECF0] bg-white p-4">
            <div className="flex flex-wrap items-end gap-2">
              <div>
                <label className="block text-[11px] font-semibold text-[#475467]">Yeni Hedef Kelime</label>
                <input
                  value={newKw}
                  onChange={(e) => setNewKw(e.target.value)}
                  placeholder="Örn: sessiz su geçirmez vibratör"
                  className="mt-1 w-64 rounded-lg border border-[#D0D5DD] px-3 py-1.5 text-xs"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-[#475467]">Küme</label>
                <input
                  value={newKwCluster}
                  onChange={(e) => setNewKwCluster(e.target.value)}
                  className="mt-1 w-36 rounded-lg border border-[#D0D5DD] px-3 py-1.5 text-xs"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-[#475467]">Kaynak Hattı</label>
                <select
                  value={newKwTrack}
                  onChange={(e) => setNewKwTrack(e.target.value)}
                  className="mt-1 rounded-lg border border-[#D0D5DD] px-3 py-1.5 text-xs"
                >
                  <option value="CATALOG_DRIVEN">Katalog İçi (CATALOG)</option>
                  <option value="MARKET_MAGNET">Muadil Mıknatıs (MARKET_MAGNET)</option>
                  <option value="GSC_DISCOVERY">GSC Keşif</option>
                </select>
              </div>
              <button
                type="button"
                disabled={busy !== null || !newKw.trim()}
                onClick={async () => {
                  await runAction(
                    "add_keyword",
                    { keyword: newKw, clusterName: newKwCluster, sourceTrack: newKwTrack },
                    `"${newKw}" hedef kelime havuzuna eklendi.`
                  );
                  setNewKw("");
                }}
                className="inline-flex cursor-pointer items-center gap-1 rounded-lg bg-[#6941C6] px-3.5 py-1.5 text-xs font-semibold text-white"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>Ekle</span>
              </button>
            </div>

            <button
              type="button"
              disabled={busy !== null}
              onClick={() =>
                runAction(
                  "run_weekly_shift",
                  {},
                  "Haftalık çift hatlı kelime madenciliği, GEO testi ve koleksiyon üretimi tamamlandı."
                )
              }
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-[#D0D5DD] bg-[#F9FAFB] px-3 py-1.5 text-xs font-semibold text-[#344054] hover:bg-white"
            >
              {busy === "run_weekly_shift" ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RefreshCw className="h-3.5 w-3.5" />}
              <span>Çift Hatlı Kelime Madenciliği + Haftalık Vardiya</span>
            </button>
          </div>

          <div className="overflow-x-auto rounded-2xl border border-[#EAECF0] bg-white">
            {(() => {
              const toggleKwSort = (
                col: "monthlySearchVolume" | "opportunityScore" | "currentPosition" | "traffic" | "createdAt"
              ) => {
                if (kwSortBy === col) {
                  setKwSortDir((d) => (d === "desc" ? "asc" : "desc"));
                } else {
                  setKwSortBy(col);
                  setKwSortDir(col === "currentPosition" ? "asc" : "desc");
                }
              };
              const sortIcon = (
                col: "monthlySearchVolume" | "opportunityScore" | "currentPosition" | "traffic" | "createdAt"
              ) => (kwSortBy === col ? (kwSortDir === "desc" ? " ↓" : " ↑") : " ↕");

              const sortedKeywords = [...data.keywords].sort((a, b) => {
                if (kwSortBy === "currentPosition") {
                  const pa = a.currentPosition == null ? null : Number(a.currentPosition);
                  const pb = b.currentPosition == null ? null : Number(b.currentPosition);
                  if (pa === null && pb === null) return 0;
                  if (pa === null) return 1;
                  if (pb === null) return -1;
                  return kwSortDir === "asc" ? pa - pb : pb - pa;
                }
                if (kwSortBy === "createdAt") {
                  const ta = a.createdAt ? new Date(a.createdAt).getTime() : 0;
                  const tb = b.createdAt ? new Date(b.createdAt).getTime() : 0;
                  return kwSortDir === "desc" ? tb - ta : ta - tb;
                }
                const va =
                  kwSortBy === "traffic"
                    ? a.clicks28d * 1000 + a.impressions28d
                    : Number(a[kwSortBy] ?? 0);
                const vb =
                  kwSortBy === "traffic"
                    ? b.clicks28d * 1000 + b.impressions28d
                    : Number(b[kwSortBy] ?? 0);
                return kwSortDir === "desc" ? vb - va : va - vb;
              });

              return (
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-[#EAECF0] bg-[#F9FAFB] text-[11px] font-bold text-[#475467]">
                    <tr>
                      <th className="px-4 py-3">Anahtar Kelime</th>
                      <th className="px-4 py-3">Hat / SERP Tipi</th>
                      <th className="px-4 py-3">
                        <button
                          type="button"
                          onClick={() => toggleKwSort("monthlySearchVolume")}
                          className={`inline-flex cursor-pointer items-center gap-0.5 hover:text-[#6941C6] ${
                            kwSortBy === "monthlySearchVolume" ? "text-[#6941C6]" : ""
                          }`}
                        >
                          <span>TR Hacim</span>
                          <span>{sortIcon("monthlySearchVolume")}</span>
                        </button>
                      </th>
                      <th className="px-4 py-3">
                        <button
                          type="button"
                          onClick={() => toggleKwSort("opportunityScore")}
                          title="0-100 Fırsat Puanı: Yüksek TR hacim + düşük zorluk (KD) + katalog eşleşmesi + 8-50. sıra Quick-Win bonusu"
                          className={`inline-flex cursor-pointer items-center gap-0.5 hover:text-[#6941C6] ${
                            kwSortBy === "opportunityScore" ? "text-[#6941C6]" : ""
                          }`}
                        >
                          <span>Fırsat</span>
                          <span>{sortIcon("opportunityScore")}</span>
                        </button>
                      </th>
                      <th className="px-4 py-3">
                        <button
                          type="button"
                          onClick={() => toggleKwSort("currentPosition")}
                          className={`inline-flex cursor-pointer items-center gap-0.5 hover:text-[#6941C6] ${
                            kwSortBy === "currentPosition" ? "text-[#6941C6]" : ""
                          }`}
                        >
                          <span>Güncel Sıra</span>
                          <span>{sortIcon("currentPosition")}</span>
                        </button>
                      </th>
                      <th className="px-4 py-3">
                        <button
                          type="button"
                          onClick={() => toggleKwSort("traffic")}
                          className={`inline-flex cursor-pointer items-center gap-0.5 hover:text-[#6941C6] ${
                            kwSortBy === "traffic" ? "text-[#6941C6]" : ""
                          }`}
                        >
                          <span>28g Tık / Göst.</span>
                          <span>{sortIcon("traffic")}</span>
                        </button>
                      </th>
                      <th className="px-4 py-3">
                        <button
                          type="button"
                          onClick={() => toggleKwSort("createdAt")}
                          className={`inline-flex cursor-pointer items-center gap-0.5 hover:text-[#6941C6] ${
                            kwSortBy === "createdAt" ? "text-[#6941C6]" : ""
                          }`}
                        >
                          <span>Eklenme</span>
                          <span>{sortIcon("createdAt")}</span>
                        </button>
                      </th>
                      <th className="px-4 py-3">Hedef URL</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#F2F4F7]">
                    {sortedKeywords.map((kw) => {
                      const delta =
                        kw.previousPosition != null && kw.currentPosition != null
                          ? Number((kw.previousPosition - kw.currentPosition).toFixed(1))
                          : null;
                      return (
                        <tr key={kw.id} className="hover:bg-[#F9FAFB]">
                          <td className="px-4 py-2.5 font-semibold text-[#101828]">{kw.keyword}</td>
                          <td className="px-4 py-2.5">
                            <span className="rounded bg-[#F4EBFF] px-1.5 py-0.5 text-[10px] font-bold text-[#6941C6]">
                              {kw.sourceTrack}
                            </span>
                            <span className="ml-1 text-[10px] text-[#667085]">{kw.serpPreferredType}</span>
                          </td>
                          <td className="px-4 py-2.5 tabular-nums">
                            {kw.monthlySearchVolume.toLocaleString("tr-TR")}
                          </td>
                          <td className="px-4 py-2.5 font-bold text-[#6941C6] tabular-nums">{kw.opportunityScore}</td>
                          <td className="px-4 py-2.5 tabular-nums">
                            {kw.currentPosition ? (
                              <span className="font-bold text-[#101828]">
                                #{kw.currentPosition}
                                {delta !== null && delta !== 0 && (
                                  <span className={`ml-1 text-[11px] ${delta > 0 ? "text-emerald-600" : "text-rose-600"}`}>
                                    {delta > 0 ? `+${delta} ↑` : `${delta} ↓`}
                                  </span>
                                )}
                              </span>
                            ) : (
                              <span className="text-[#98A2B3]">Bekleniyor</span>
                            )}
                          </td>
                          <td className="px-4 py-2.5 tabular-nums text-[#475467]">
                            {kw.clicks28d} / {kw.impressions28d}
                          </td>
                          <td className="px-4 py-2.5 tabular-nums text-[11px] text-[#667085] whitespace-nowrap">
                            {kw.createdAt
                              ? (() => {
                                  const dt = new Date(kw.createdAt);
                                  const days = Math.max(
                                    0,
                                    Math.floor((Date.now() - dt.getTime()) / 86400000)
                                  );
                                  return `${dt.toLocaleDateString("tr-TR", {
                                    day: "2-digit",
                                    month: "2-digit",
                                  })} • ${days}g`;
                                })()
                              : "—"}
                          </td>
                          <td className="px-4 py-2.5 font-mono text-[11px] text-[#475467]">
                            {kw.targetUrl || "—"}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              );
            })()}
          </div>

          {data.collections.length > 0 && (
            <div className="rounded-2xl border border-[#EAECF0] bg-white p-5 space-y-3">
              <h3 className="flex items-center gap-2 text-sm font-bold text-[#101828]">
                <Layers className="h-4 w-4 text-[#6941C6]" />
                <span>Otonom Programatik Koleksiyon Vitrinleri (/koleksiyon/[slug])</span>
              </h3>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
                {data.collections.map((c) => (
                  <Link
                    key={c.id}
                    href={`/koleksiyon/${c.slug}`}
                    target="_blank"
                    className="rounded-xl border border-[#EAECF0] p-3.5 hover:border-[#6941C6] transition space-y-1"
                  >
                    <p className="text-xs font-bold text-[#101828]">{c.title}</p>
                    <p className="text-[11px] text-[#667085]">Odak: {c.focusKeyword}</p>
                    <p className="text-[11px] font-semibold text-[#6941C6] inline-flex items-center gap-1">
                      <span>/koleksiyon/{c.slug}</span>
                      <ExternalLink className="h-3 w-3" />
                    </p>
                  </Link>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* ==================== TAB 3: AI KONSEY & AUTO-ROLLBACK ==================== */}
      {tab === "COUNCIL" && (
        <div className="space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#EAECF0] bg-white p-4">
            <div>
              <h2 className="text-sm font-bold text-[#101828]">
                Çoklu Yapay Zeka Münazara &amp; Uzlaşı Konseyi (Katman-B Stratejik Özgürlük + %20 R&amp;D Wildcard)
              </h2>
              <p className="text-xs text-[#667085]">
                Google (Tez) → Groq/Cloudflare (Şeytanın Avukatı) → NVIDIA 550B (Başhakem) farklı sağlayıcılar birbirini denetler.
              </p>
            </div>
            <div className="flex gap-2">
              <button
                type="button"
                disabled={busy !== null}
                onClick={() =>
                  runAction(
                    "run_council_debate",
                    { sessionType: "WEEKLY_DEBATE" },
                    "Haftalık 3'lü Yapay Zeka Konsey Münazarası tamamlandı ve uzlaşı dersi pgvector'a kaydedildi."
                  )
                }
                className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-[#6941C6] px-3.5 py-2 text-xs font-semibold text-white"
              >
                {busy === "run_council_debate" ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Brain className="h-3.5 w-3.5" />}
                <span>Konseyi Şimdi Topla</span>
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            <div className="lg:col-span-7 space-y-4">
              {data.councilSessions.map((cs) => (
                <div key={cs.id} className="rounded-2xl border border-[#EAECF0] bg-white p-5 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="rounded-full bg-[#F4EBFF] px-2.5 py-0.5 text-[10px] font-bold text-[#6941C6]">
                      {cs.sessionType}
                    </span>
                    <span className="text-[11px] text-[#667085]">
                      {new Date(cs.createdAt).toLocaleString("tr-TR")}
                    </span>
                  </div>
                  <h3 className="text-sm font-bold text-[#101828]">{cs.topic}</h3>
                  <div className="grid grid-cols-1 gap-2 text-[11px] sm:grid-cols-3">
                    <div className="rounded-lg bg-[#F9FAFB] p-2.5">
                      <p className="font-bold text-[#344054]">1. Tez ({cs.proposerModel})</p>
                      <p className="mt-1 text-[#475467] line-clamp-4">{cs.proposerThesis}</p>
                    </div>
                    <div className="rounded-lg bg-amber-50/70 p-2.5">
                      <p className="font-bold text-amber-900">2. Red-Team ({cs.criticModel})</p>
                      <p className="mt-1 text-amber-800 line-clamp-4">{cs.criticCounter}</p>
                    </div>
                    <div className="rounded-lg bg-emerald-50/80 p-2.5">
                      <p className="font-bold text-emerald-900">3. Uzlaşı ({cs.judgeModel || "Hakem"})</p>
                      <p className="mt-1 text-emerald-800">{cs.finalVerdict}</p>
                    </div>
                  </div>
                  {cs.memoryLearned && (
                    <p className="rounded-lg border border-[#E9D7FE] bg-[#F9F5FF] px-3 py-2 text-[11px] text-[#53389E]">
                      <strong>pgvector Kalıcı Ders:</strong> {cs.memoryLearned}
                    </p>
                  )}
                </div>
              ))}
              {data.councilSessions.length === 0 && (
                <div className="rounded-2xl border border-dashed border-[#D0D5DD] bg-white p-8 text-center text-xs text-[#667085]">
                  Henüz Konsey tutanağı oluşmadı. &ldquo;Konseyi Şimdi Topla&rdquo; ile ilk çapraz firma münazarasını başlatabilirsiniz.
                </div>
              )}
            </div>

            <div className="lg:col-span-5 space-y-4">
              <div className="rounded-2xl border border-[#EAECF0] bg-white p-5 space-y-3">
                <h3 className="text-sm font-bold text-[#101828]">Öz-Öğrenen Strateji Ağırlıkları</h3>
                <div className="space-y-2">
                  {data.strategyWeights.map((w) => (
                    <div key={w.id} className="flex items-center justify-between rounded-lg bg-[#F9FAFB] px-3 py-2 text-xs">
                      <div>
                        <p className="font-semibold text-[#101828]">{w.label}</p>
                        <p className="text-[10px] text-[#667085]">{w.winCount}W / {w.lossCount}L</p>
                      </div>
                      <span className="font-mono text-xs font-bold text-[#6941C6]">{w.weight.toFixed(2)}×</span>
                    </div>
                  ))}
                </div>
              </div>

              <div className="rounded-2xl border border-[#EAECF0] bg-white p-5 space-y-3">
                <h3 className="text-sm font-bold text-[#101828]">Son Otonom Aksiyonlar &amp; Tek Tık Geri Al</h3>
                <div className="max-h-96 overflow-y-auto divide-y divide-[#F2F4F7]">
                  {data.actions.map((act) => (
                    <div key={act.id} className="py-2.5 flex items-start justify-between gap-2 text-xs">
                      <div className="space-y-0.5">
                        <div className="flex items-center gap-1.5">
                          <span className="font-bold text-[#101828]">{act.actionType}</span>
                          {act.isWildcardExperiment && (
                            <span className="rounded bg-pink-50 px-1.5 py-0.5 text-[10px] font-bold text-pink-700">
                              %20 WILDCARD
                            </span>
                          )}
                          <span className="rounded bg-[#F2F4F7] px-1.5 py-0.5 text-[10px] font-semibold">
                            {act.status}
                          </span>
                        </div>
                        <p className="font-mono text-[11px] text-[#475467]">{act.targetUrl}</p>
                        {act.rationale && <p className="text-[11px] text-[#667085]">{act.rationale}</p>}
                      </div>
                      {act.status !== "ROLLED_BACK" && (
                        <button
                          type="button"
                          disabled={busy !== null}
                          onClick={() =>
                            runAction("rollback_action", { actionId: act.id }, "Aksiyon eski haline geri alındı.")
                          }
                          className="shrink-0 cursor-pointer inline-flex items-center gap-1 rounded-md border border-rose-200 px-2 py-1 text-[10px] font-semibold text-rose-700 hover:bg-rose-50"
                        >
                          <RotateCcw className="h-3 w-3" />
                          <span>Geri Al</span>
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ==================== TAB 4: AI RAPOR ÜRETİCİ ==================== */}
      {tab === "REPORTS" && (
        <div className="space-y-6">
          <div className="rounded-2xl border border-[#EAECF0] bg-white p-5 space-y-4">
            <h2 className="text-sm font-bold text-[#101828]">Tek Tıkla İsteğe Bağlı AI Rapor Oluştur</h2>
            <p className="text-xs text-[#667085]">
              Format B (Müşteri PDF) raporunda <strong>hiçbir dahili araç/altyapı adı geçmez</strong>; doğrudan PDF yazdırmaya ve müşteriye iletmeye hazırdır.
            </p>
            <div className="flex flex-wrap items-end gap-3">
              <div>
                <label className="block text-[11px] font-semibold text-[#475467]">Rapor Formatı</label>
                <select
                  value={reportFormat}
                  onChange={(e) => setReportFormat(e.target.value as "CLIENT_PDF" | "INTERNAL_TECH")}
                  className="mt-1 rounded-lg border border-[#D0D5DD] px-3 py-2 text-xs font-semibold"
                >
                  <option value="CLIENT_PDF">Format B — Kurumsal Müşteri Sunum Raporu (Sırsız PDF)</option>
                  <option value="INTERNAL_TECH">Format A — Detaylı Teknik &amp; Strateji Raporu (İç Kullanım)</option>
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-[#475467]">Dönem Penceresi</label>
                <select
                  value={reportDays}
                  onChange={(e) => setReportDays(Number(e.target.value))}
                  className="mt-1 rounded-lg border border-[#D0D5DD] px-3 py-2 text-xs font-semibold"
                >
                  <option value={7}>Son 7 Gün</option>
                  <option value={14}>Son 14 Gün</option>
                  <option value={30}>Son 30 Gün (Aylık)</option>
                  <option value={90}>Son 90 Gün (Çeyrek)</option>
                  <option value={365}>Son 1 Yıl</option>
                </select>
              </div>
              <button
                type="button"
                disabled={busy !== null}
                onClick={() =>
                  runAction(
                    "generate_report",
                    { formatType: reportFormat, days: reportDays },
                    "AI Raporu başarıyla oluşturuldu! Aşağıdan açıp PDF olarak indirebilirsiniz."
                  )
                }
                className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-[#6941C6] px-4 py-2 text-xs font-semibold text-white hover:bg-[#53389E]"
              >
                {busy === "generate_report" ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <FileText className="h-3.5 w-3.5" />}
                <span>AI Rapor Üret</span>
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            {data.reports.map((rep) => (
              <div key={rep.id} className="rounded-2xl border border-[#EAECF0] bg-white p-5 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span
                    className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold ${
                      rep.formatType === "CLIENT_PDF"
                        ? "bg-emerald-50 text-emerald-700"
                        : "bg-slate-100 text-slate-700"
                    }`}
                  >
                    {rep.formatType === "CLIENT_PDF" ? "MÜŞTERİ SUNUM PDF" : "TEKNİK İÇ RAPOR"}
                  </span>
                  <span className="text-[11px] text-[#667085]">{rep.periodLabel}</span>
                </div>
                <h3 className="text-sm font-bold text-[#101828]">{rep.title}</h3>
                <p className="text-xs text-[#475467] line-clamp-3">{rep.executiveSummary}</p>
                <div className="pt-1 flex items-center justify-between">
                  <span className="text-[11px] text-[#98A2B3]">
                    {new Date(rep.createdAt).toLocaleString("tr-TR")}
                  </span>
                  <Link
                    href={`/admin/seo-kontrol/rapor/${rep.id}`}
                    target="_blank"
                    className="inline-flex items-center gap-1 rounded-lg bg-[#111315] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#23262B]"
                  >
                    <span>Raporu Aç / PDF Yazdır</span>
                    <ExternalLink className="h-3 w-3" />
                  </Link>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* ==================== TAB 5: GEO, TEDARİK & PR BEKÇİSİ ==================== */}
      {tab === "GEO_PR" && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            {/* GEO Radarı */}
            <div className="rounded-2xl border border-[#EAECF0] bg-white p-5 space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-bold text-[#101828]">Çoklu Yapay Zeka GEO Radarı</h2>
                <button
                  type="button"
                  disabled={busy !== null}
                  onClick={() => runAction("run_geo_probes", {}, "4 sağlayıcılı GEO görünürlük testi tamamlandı.")}
                  className="inline-flex cursor-pointer items-center gap-1 rounded-lg bg-[#6941C6] px-3 py-1.5 text-xs font-semibold text-white"
                >
                  {busy === "run_geo_probes" ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Radar className="h-3.5 w-3.5" />}
                  <span>Şimdi Test Et</span>
                </button>
              </div>
              <div className="max-h-80 overflow-y-auto divide-y divide-[#F2F4F7]">
                {data.geoProbes.map((g) => (
                  <div key={g.id} className="py-2.5 text-xs space-y-1">
                    <div className="flex items-center justify-between">
                      <span className="font-mono text-[10px] text-[#667085]">{g.providerModel}</span>
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                          g.amuraMentioned ? "bg-emerald-50 text-emerald-700" : "bg-amber-50 text-amber-700"
                        }`}
                      >
                        {g.amuraMentioned ? "OnayTR ÖNERİLDİ ✓" : "HENÜZ ANILMADI"}
                      </span>
                    </div>
                    <p className="font-medium text-[#101828]">{g.promptText}</p>
                    {g.gapActionNeeded && <p className="text-[11px] text-[#6941C6]">→ {g.gapActionNeeded}</p>}
                  </div>
                ))}
              </div>
            </div>

            {/* Penguin Korumalı Dış PR Taslakları */}
            <div className="rounded-2xl border border-[#EAECF0] bg-white p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-sm font-bold text-[#101828]">Dış Blog / Tanıtım Yazıları (Penguin Korumalı)</h2>
                <div className="flex items-center gap-2">
                  <select
                    value={prPlatform}
                    onChange={(e) => setPrPlatform(e.target.value as typeof prPlatform)}
                    className="rounded-lg border border-[#D0D5DD] px-2.5 py-1 text-xs"
                  >
                    <option value="R10">R10 / Ekonomik Blog</option>
                    <option value="MEDIUM">Medium (Ücretsiz DR95)</option>
                    <option value="SUBSTACK">Substack (Ücretsiz)</option>
                    <option value="WHITEPRESS">WhitePress TR</option>
                    <option value="COLLABORATOR">Collaborator.pro</option>
                  </select>
                  <button
                    type="button"
                    disabled={busy !== null}
                    onClick={() =>
                      runAction("generate_pr_draft", { platform: prPlatform }, `${prPlatform} tanıtım yazısı üretildi.`)
                    }
                    className="inline-flex cursor-pointer items-center gap-1 rounded-lg bg-[#111315] px-3 py-1.5 text-xs font-semibold text-white"
                  >
                    {busy === "generate_pr_draft" ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Sparkles className="h-3.5 w-3.5" />}
                    <span>Üret</span>
                  </button>
                </div>
              </div>
              <div className="max-h-80 overflow-y-auto divide-y divide-[#F2F4F7]">
                {data.prDrafts.map((pr) => (
                  <div key={pr.id} className="py-3 text-xs space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="rounded bg-[#F4EBFF] px-2 py-0.5 text-[10px] font-bold text-[#6941C6]">
                        {pr.platform} • {pr.anchorCategory}
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          navigator.clipboard.writeText(`<h1>${pr.title}</h1>\n${pr.contentHtml}`);
                          setToast({ type: "ok", msg: "Tanıtım yazısı HTML olarak kopyalandı." });
                        }}
                        className="inline-flex cursor-pointer items-center gap-1 text-[11px] font-semibold text-[#6941C6] hover:underline"
                      >
                        <Copy className="h-3 w-3" />
                        <span>HTML Kopyala</span>
                      </button>
                    </div>
                    <p className="font-bold text-[#101828]">{pr.title}</p>
                    <p className="text-[11px] text-[#667085]">
                      Çapa: <strong>{pr.anchorText}</strong> → {pr.targetUrl}
                    </p>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* Link Fırsatı Bulucu */}
          <div className="rounded-2xl border border-[#EAECF0] bg-white p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="max-w-3xl">
                <h2 className="text-sm font-bold text-[#101828]">Link Fırsatı Bulucu (Rakip Backlink Farkı)</h2>
                <p className="text-xs text-[#667085]">
                  Rakiplerinize dofollow link veren ama size vermeyen blog/medya/dizin sitelerini bulur, iletişim e-postasını
                  keşfeder ve kişisel bir tanıtım e-postası <b>taslağı</b> hazırlar. E-postayı siz gönderirsiniz; sistem hiçbir yere
                  otomatik yorum, profil veya sosyal link atmaz. Haftalık vardiyada kendiliğinden çalışır.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <select
                  value={oppFilter}
                  onChange={(e) => setOppFilter(e.target.value as "ACTIVE" | "ALL")}
                  className="rounded-lg border border-[#D0D5DD] px-2 py-1.5 text-xs"
                >
                  <option value="ACTIVE">Açık fırsatlar</option>
                  <option value="ALL">Tümü</option>
                </select>
                <button
                  type="button"
                  disabled={busy !== null}
                  onClick={() => runAction("scan_link_opps", {}, "Rakip backlink taraması tamamlandı.")}
                  className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-[#6941C6] px-3.5 py-1.5 text-xs font-semibold text-white disabled:opacity-60"
                >
                  {busy === "scan_link_opps" ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Radar className="h-3.5 w-3.5" />}
                  <span>Şimdi Tara</span>
                </button>
              </div>
            </div>

            {data.linkOpps?.lastRun && (
              <div
                className={`rounded-lg border px-3 py-2 text-[11px] ${
                  data.linkOpps.lastRun.ok && !data.linkOpps.lastRun.error
                    ? "border-emerald-200 bg-emerald-50 text-emerald-800"
                    : "border-amber-200 bg-amber-50 text-amber-800"
                }`}
              >
                Son tarama: {new Date(data.linkOpps.lastRun.at).toLocaleString("tr-TR")} —{" "}
                {data.linkOpps.lastRun.ok
                  ? `${data.linkOpps.lastRun.competitorsScanned.length} rakip tarandı, ${data.linkOpps.lastRun.newFound} yeni fırsat, ${data.linkOpps.lastRun.drafted} taslak.`
                  : "BAŞARISIZ."}
                {data.linkOpps.lastRun.error ? ` Uyarı: ${data.linkOpps.lastRun.error}` : ""}
                {Object.keys(data.linkOpps.lastRun.skipped || {}).length > 0 && (
                  <span className="block text-[10px] opacity-80">
                    Elenenler:{" "}
                    {Object.entries(data.linkOpps.lastRun.skipped)
                      .map(([k, v]) => `${k.replace(/_/g, " ")}: ${v}`)
                      .join(", ")}
                  </span>
                )}
              </div>
            )}

            {(() => {
              const items = (data.linkOpps?.items || []).filter((o) =>
                oppFilter === "ALL" ? true : !["LINK_WON", "REJECTED", "IGNORED"].includes(o.status)
              );
              if (items.length === 0) {
                return (
                  <p className="text-xs text-[#667085]">
                    Henüz fırsat yok. &quot;Şimdi Tara&quot; ile başlayın (DataForSEO Backlinks erişimi ve kredi gerekir; hata varsa yukarıda görünür).
                  </p>
                );
              }
              return (
                <div className="divide-y divide-[#F2F4F7] text-xs">
                  {items.slice(0, 60).map((o) => {
                    const open = oppOpen === o.domain;
                    return (
                      <div key={o.domain} className="py-3 space-y-2">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="min-w-0">
                            <p className="font-semibold text-[#101828]">
                              {o.domain}{" "}
                              <span className="ml-1 rounded-full bg-[#F4EBFF] px-2 py-0.5 text-[10px] font-bold text-[#6941C6]">
                                Skor {o.score}
                              </span>{" "}
                              <span className="text-[10px] font-normal text-[#667085]">
                                {o.kind === "DIRECTORY" ? "Dizin" : "Blog/Medya"}
                                {o.country ? ` · ${o.country}` : ""} · {o.linkedCompetitors.length} rakibe link veriyor
                              </span>
                            </p>
                            <p className="truncate text-[11px] text-[#667085]">
                              {o.sampleTitles[0] || o.sampleUrls[0]} — rakipler: {o.linkedCompetitors.join(", ")}
                            </p>
                          </div>
                          <div className="flex items-center gap-2">
                            <select
                              value={o.status}
                              disabled={busy !== null}
                              onChange={(e) => {
                                const status = e.target.value;
                                let wonUrl: string | undefined;
                                if (status === "LINK_WON") {
                                  const u = window.prompt("Linkin yayınlandığı sayfa URL'si (Backlink Bekçisi'ne eklenir):", o.wonUrl || "");
                                  if (u && /^https?:\/\//i.test(u.trim())) wonUrl = u.trim();
                                }
                                runAction("update_link_opp", { domain: o.domain, status, wonUrl }, "Fırsat durumu güncellendi.");
                              }}
                              className="rounded-lg border border-[#D0D5DD] px-2 py-1 text-[11px]"
                            >
                              {Object.entries(LINK_OPP_STATUS_LABELS).map(([k, v]) => (
                                <option key={k} value={k}>
                                  {v}
                                </option>
                              ))}
                            </select>
                            <button
                              type="button"
                              onClick={() => setOppOpen(open ? null : o.domain)}
                              className="cursor-pointer rounded-lg border border-[#D0D5DD] px-2.5 py-1 text-[11px] font-semibold text-[#344054]"
                            >
                              {open ? "Kapat" : "Detay & Taslak"}
                            </button>
                          </div>
                        </div>

                        {open && (
                          <div className="space-y-2 rounded-xl bg-[#F9FAFB] p-3">
                            <p className="text-[11px] text-[#475467]">
                              <b>İletişim:</b>{" "}
                              {o.contactEmails.length > 0 ? o.contactEmails.join(", ") : "E-posta bulunamadı — sitenin iletişim sayfasına elle bakın."}
                            </p>
                            <p className="text-[11px] text-[#475467]">
                              <b>Rakibin link aldığı sayfa:</b>{" "}
                              {o.sampleUrls.map((u) => (
                                <a key={u} href={u} target="_blank" rel="noreferrer" className="mr-2 inline-flex items-center gap-0.5 text-[#6941C6] underline">
                                  {u.replace(/^https?:\/\//, "").slice(0, 60)}
                                  <ExternalLink className="h-3 w-3" />
                                </a>
                              ))}
                            </p>
                            {o.pitch ? (
                              <div className="space-y-1.5">
                                <p className="text-[11px] font-semibold text-[#101828]">Konu: {o.pitch.subject}</p>
                                <pre className="whitespace-pre-wrap rounded-lg border border-[#EAECF0] bg-white p-2.5 font-sans text-[11px] leading-relaxed text-[#344054]">
                                  {o.pitch.body}
                                </pre>
                                <p className="text-[10px] text-[#667085]">
                                  Önerilen sayfa: {o.pitch.targetUrl}
                                  {o.pitch.angle ? ` · Not: ${o.pitch.angle}` : ""}
                                </p>
                                <p className="text-[10px] text-amber-700">
                                  Göndermeden önce imzadaki [Ad Soyad] alanını doldurun ve metni gözden geçirin.
                                </p>
                                <div className="flex flex-wrap gap-2">
                                  <button
                                    type="button"
                                    onClick={() => {
                                      navigator.clipboard?.writeText(`Konu: ${o.pitch!.subject}\n\n${o.pitch!.body}`);
                                      setToast({ type: "ok", msg: "Taslak panoya kopyalandı." });
                                    }}
                                    className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-[#D0D5DD] px-2.5 py-1 text-[11px] font-semibold text-[#344054]"
                                  >
                                    <Copy className="h-3 w-3" />
                                    <span>Kopyala</span>
                                  </button>
                                  {o.contactEmails[0] && (
                                    <a
                                      href={`mailto:${o.contactEmails[0]}?subject=${encodeURIComponent(o.pitch.subject)}&body=${encodeURIComponent(o.pitch.body)}`}
                                      className="inline-flex items-center gap-1 rounded-lg bg-[#6941C6] px-2.5 py-1 text-[11px] font-semibold text-white"
                                    >
                                      <span>E-posta uygulamasında aç</span>
                                    </a>
                                  )}
                                </div>
                              </div>
                            ) : (
                              <p className="text-[11px] text-[#667085]">Bu fırsat için henüz taslak yok.</p>
                            )}
                            <div className="flex flex-wrap gap-2">
                              <button
                                type="button"
                                disabled={busy !== null}
                                onClick={() => runAction("draft_link_opp_pitch", { domain: o.domain }, "İletişim aranıp yeni taslak hazırlandı.")}
                                className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-[#D0D5DD] px-2.5 py-1 text-[11px] font-semibold text-[#344054] disabled:opacity-60"
                              >
                                {busy === "draft_link_opp_pitch" ? <Loader2 className="h-3 w-3 animate-spin" /> : <Sparkles className="h-3 w-3" />}
                                <span>{o.pitch ? "Taslağı Yenile" : "Taslak Hazırla"}</span>
                              </button>
                              <button
                                type="button"
                                disabled={busy !== null}
                                onClick={() => {
                                  const v = window.prompt("İletişim e-postası (virgülle ayırın):", o.contactEmails.join(", "));
                                  if (v !== null)
                                    runAction(
                                      "update_link_opp",
                                      { domain: o.domain, contactEmails: v.split(",").map((s) => s.trim()).filter(Boolean) },
                                      "İletişim e-postası kaydedildi."
                                    );
                                }}
                                className="cursor-pointer rounded-lg border border-[#D0D5DD] px-2.5 py-1 text-[11px] font-semibold text-[#344054]"
                              >
                                E-postayı Düzenle
                              </button>
                              <button
                                type="button"
                                disabled={busy !== null}
                                onClick={() => {
                                  const v = window.prompt("Not:", o.note || "");
                                  if (v !== null) runAction("update_link_opp", { domain: o.domain, note: v }, "Not kaydedildi.");
                                }}
                                className="cursor-pointer rounded-lg border border-[#D0D5DD] px-2.5 py-1 text-[11px] font-semibold text-[#344054]"
                              >
                                Not Ekle
                              </button>
                            </div>
                            {o.note && <p className="text-[11px] text-[#475467]">Not: {o.note}</p>}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              );
            })()}
          </div>

          {/* Backlink Bekçisi */}
          <div className="rounded-2xl border border-[#EAECF0] bg-white p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-sm font-bold text-[#101828]">Backlink Bekçisi (Silinme &amp; Nofollow Denetimi)</h2>
                <p className="text-xs text-[#667085]">
                  Dış sitelerde yayınlanan tanıtım yazılarınızı ekleyin; sistem her hafta linkin silinip silinmediğini kontrol eder.
                </p>
              </div>
              <button
                type="button"
                disabled={busy !== null}
                onClick={() => runAction("check_backlinks", {}, "Tüm dış backlinklerin canlılık kontrolü tamamlandı.")}
                className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-[#D0D5DD] px-3 py-1.5 text-xs font-semibold text-[#344054]"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                <span>Tümünü Şimdi Kontrol Et</span>
              </button>
            </div>
            <div className="flex flex-wrap gap-2">
              <input
                value={blSourceUrl}
                onChange={(e) => setBlSourceUrl(e.target.value)}
                placeholder="Yayınlanan dış yazı URL (https://...)"
                className="flex-1 min-w-[240px] rounded-lg border border-[#D0D5DD] px-3 py-1.5 text-xs"
              />
              <input
                value={blTargetUrl}
                onChange={(e) => setBlTargetUrl(e.target.value)}
                placeholder="Hedef OnayTR URL"
                className="w-64 rounded-lg border border-[#D0D5DD] px-3 py-1.5 text-xs"
              />
              <input
                value={blPlatform}
                onChange={(e) => setBlPlatform(e.target.value)}
                placeholder="Platform (R10/WhitePress)"
                className="w-36 rounded-lg border border-[#D0D5DD] px-3 py-1.5 text-xs"
              />
              <button
                type="button"
                disabled={busy !== null || !blSourceUrl.startsWith("http")}
                onClick={async () => {
                  await runAction(
                    "add_backlink_monitor",
                    { sourceUrl: blSourceUrl, targetUrl: blTargetUrl, platform: blPlatform },
                    "Dış link Backlink Bekçisine eklendi ve kontrol edildi."
                  );
                  setBlSourceUrl("");
                }}
                className="inline-flex cursor-pointer items-center gap-1 rounded-lg bg-[#6941C6] px-3.5 py-1.5 text-xs font-semibold text-white"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>Takibe Al</span>
              </button>
            </div>
            <div className="divide-y divide-[#F2F4F7] text-xs">
              {data.backlinks.map((bl) => (
                <div key={bl.id} className="py-2.5 flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="font-semibold text-[#101828]">{bl.sourceUrl}</p>
                    <p className="text-[11px] text-[#667085]">
                      {bl.platform} → {bl.targetUrl} (HTTP {bl.httpStatus || "-"})
                    </p>
                  </div>
                  <span
                    className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold ${
                      bl.status === "ALIVE"
                        ? "bg-emerald-50 text-emerald-700"
                        : "bg-rose-50 text-rose-700"
                    }`}
                  >
                    {bl.status === "ALIVE" ? "AKTİF & DOFOLLOW ✓" : bl.status}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* ==================== TAB 6: AI YÖNETİŞİM, PGVECTOR, 33 MODEL & AYARLAR ==================== */}
      {tab === "GOVERNANCE" && cfgForm && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          {/* Sol: 33 Model Watchdog + pgvector + Kurallar */}
          <div className="lg:col-span-7 space-y-6">
            <div className="rounded-2xl border border-[#EAECF0] bg-white p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-sm font-bold text-[#101828]">
                  LiteLLM 4 Sağlayıcı &amp; pgvector 768-dim Sağlık Ekranı
                </h2>
                <div className="flex gap-2">
                  <button
                    type="button"
                    disabled={busy !== null}
                    onClick={() => runAction("ping_watchdog", {}, "5 uzman rol canlı ping testi tamamlandı.")}
                    className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-[#D0D5DD] px-3 py-1.5 text-xs font-semibold text-[#344054]"
                  >
                    {busy === "ping_watchdog" ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Activity className="h-3.5 w-3.5" />}
                    <span>Canlı Ping Testi</span>
                  </button>
                  <button
                    type="button"
                    disabled={busy !== null}
                    onClick={() => runAction("reindex_pgvector", {}, "768-boyutlu pgvector içerik indeksleri güncellendi.")}
                    className="inline-flex cursor-pointer items-center gap-1 rounded-lg bg-[#6941C6] px-3 py-1.5 text-xs font-semibold text-white"
                  >
                    {busy === "reindex_pgvector" ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Database className="h-3.5 w-3.5" />}
                    <span>Tek Tık pgvector Re-Index</span>
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 text-xs">
                {Object.entries(data.watchdog?.providerBreakdown || {}).map(([prov, count]) => (
                  <div key={prov} className="rounded-xl border border-[#EAECF0] bg-[#F9FAFB] p-3">
                    <p className="uppercase text-[10px] font-bold text-[#667085]">{prov}</p>
                    <p className="text-lg font-extrabold text-[#101828]">{count} model</p>
                  </div>
                ))}
              </div>

              {/* Canlı LiteLLM Kota, Harcama, Devre Kesici & DataForSEO Bakiye */}
              {data.quota && (
                <div className="rounded-xl border border-[#EAECF0] bg-[#FCFCFD] p-4 space-y-3 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="font-bold text-[#101828]">
                      Canlı Kota, Harcama &amp; Devre Kesici Durumu
                    </p>
                    {data.quota.litellm?.keyAlias && (
                      <span className="rounded bg-[#F4EBFF] px-2 py-0.5 font-mono text-[10px] font-semibold text-[#6941C6]">
                        {data.quota.litellm.keyAlias}
                      </span>
                    )}
                  </div>
                  <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                    <div className="rounded-lg border border-[#EAECF0] bg-white p-2.5">
                      <p className="text-[10px] font-semibold text-[#667085]">LiteLLM Harcama</p>
                      <p className="text-sm font-extrabold text-[#101828] tabular-nums">
                        ${(data.quota.litellm?.spendUsd ?? 0).toFixed(3)}
                      </p>
                    </div>
                    <div className="rounded-lg border border-[#EAECF0] bg-white p-2.5">
                      <p className="text-[10px] font-semibold text-[#667085]">LiteLLM Bütçe / Kalan</p>
                      <p className="text-sm font-extrabold text-emerald-700 tabular-nums">
                        {data.quota.litellm?.maxBudgetUsd != null
                          ? `$${(data.quota.litellm.remainingBudgetUsd ?? 0).toFixed(2)} / $${data.quota.litellm.maxBudgetUsd}`
                          : "Limitsiz"}
                      </p>
                    </div>
                    <div className="rounded-lg border border-[#EAECF0] bg-white p-2.5">
                      <p className="text-[10px] font-semibold text-[#667085]">RPM / TPM Limiti</p>
                      <p className="text-sm font-extrabold text-[#344054] tabular-nums">
                        {data.quota.litellm?.rpmLimit || "∞"} / {data.quota.litellm?.tpmLimit || "∞"}
                      </p>
                    </div>
                    <div className="rounded-lg border border-[#EAECF0] bg-white p-2.5">
                      <p className="text-[10px] font-semibold text-[#667085]">DataForSEO Bakiye</p>
                      <p className="text-sm font-extrabold text-[#6941C6] tabular-nums">
                        {data.quota.dataForSeoBalanceUsd != null
                          ? `$${data.quota.dataForSeoBalanceUsd.toFixed(4)}`
                          : "—"}
                      </p>
                    </div>
                  </div>

                  {data.quota.litellm && data.quota.litellm.circuitBreaker.length > 0 && (
                    <div className="rounded-lg border border-amber-200 bg-amber-50 p-2.5 space-y-1">
                      <p className="text-[11px] font-bold text-amber-800">
                        Devre Kesici Soğutmasında (429/503 — otomatik atlanan modeller):
                      </p>
                      <div className="flex flex-wrap gap-1.5">
                        {data.quota.litellm.circuitBreaker.map((cb) => (
                          <span
                            key={cb.alias}
                            className="rounded bg-white px-2 py-0.5 font-mono text-[10px] font-semibold text-amber-900 border border-amber-200"
                          >
                            {cb.alias} ({Math.ceil(cb.remainingSec / 60)} dk)
                          </span>
                        ))}
                      </div>
                    </div>
                  )}

                  {data.quota.litellm && data.quota.litellm.modelSpend.length > 0 && (
                    <div className="space-y-1">
                      <p className="text-[10px] font-bold uppercase text-[#667085]">
                        Model Bazlı Harcama (LiteLLM)
                      </p>
                      <div className="flex flex-wrap gap-1.5">
                        {data.quota.litellm.modelSpend.map((ms) => (
                          <span
                            key={ms.model}
                            className="rounded border border-[#EAECF0] bg-white px-2 py-0.5 font-mono text-[10px] text-[#344054]"
                          >
                            {ms.model}: ${ms.spendUsd.toFixed(4)}
                          </span>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}

              <div className="divide-y divide-[#F2F4F7] text-xs">
                {(data.watchdog?.roleChecks || []).map((rc) => (
                  <div key={rc.role} className="py-2 flex items-center justify-between">
                    <div>
                      <p className="font-semibold text-[#101828]">{rc.label}</p>
                      <p className="font-mono text-[10px] text-[#667085]">{rc.modelUsed}</p>
                    </div>
                    <span className={`inline-flex items-center gap-1 font-bold ${rc.ok ? "text-emerald-600" : "text-amber-600"}`}>
                      {rc.ok ? <CheckCircle2 className="h-3.5 w-3.5" /> : <AlertTriangle className="h-3.5 w-3.5" />}
                      <span>{rc.ok ? `${rc.latencyMs || "<100"} ms` : "Yedek/Offline"}</span>
                    </span>
                  </div>
                ))}
              </div>
            </div>

            {/* 3 Seviyeli Kural Editörü + Sesli Kural Girişi (whisper-tr) */}
            <div className="rounded-2xl border border-[#EAECF0] bg-white p-5 space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="flex items-center gap-1.5 text-sm font-bold text-[#101828]">
                  <ShieldCheck className="h-4 w-4 text-[#6941C6]" />
                  <span>3 Seviyeli SEO Anayasa &amp; Kural Editörü</span>
                </h2>
                <button
                  type="button"
                  onClick={toggleVoiceRuleDictation}
                  className={`inline-flex cursor-pointer items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold ${
                    recording
                      ? "bg-rose-600 text-white animate-pulse"
                      : "border border-[#D0D5DD] bg-[#F9FAFB] text-[#344054]"
                  }`}
                >
                  {recording ? <MicOff className="h-3.5 w-3.5" /> : <Mic className="h-3.5 w-3.5 text-[#6941C6]" />}
                  <span>{recording ? "Kaydı Durdur" : "Sesli Kural Söyle (whisper-tr)"}</span>
                </button>
              </div>

              <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                <input
                  value={ruleTitle}
                  onChange={(e) => setRuleTitle(e.target.value)}
                  placeholder="Kural başlığı"
                  className="sm:col-span-2 rounded-lg border border-[#D0D5DD] px-3 py-1.5 text-xs"
                />
                <select
                  value={ruleType}
                  onChange={(e) => setRuleType(e.target.value as typeof ruleType)}
                  className="rounded-lg border border-[#D0D5DD] px-3 py-1.5 text-xs font-semibold"
                >
                  <option value="DO">DO (Zorunlu Yap)</option>
                  <option value="DONT">DONT (Kesin Yasak)</option>
                  <option value="THRESHOLD">THRESHOLD (Eşik)</option>
                  <option value="EXCLUSION">EXCLUSION (Hariç Tut)</option>
                </select>
                <textarea
                  value={ruleContent}
                  onChange={(e) => setRuleContent(e.target.value)}
                  rows={2}
                  placeholder="33 modelin tamamına otomatik enjekte edilecek kural açıklaması..."
                  className="sm:col-span-3 rounded-lg border border-[#D0D5DD] px-3 py-2 text-xs"
                />
                <button
                  type="button"
                  disabled={busy !== null || !ruleTitle.trim() || !ruleContent.trim()}
                  onClick={async () => {
                    await runAction(
                      "add_rule",
                      { title: ruleTitle, content: ruleContent, ruleType, scope: "GLOBAL", scopeKey: "all" },
                      "Yeni kural tüm modellere enjekte edilmek üzere kaydedildi."
                    );
                    setRuleTitle("");
                    setRuleContent("");
                  }}
                  className="inline-flex cursor-pointer items-center justify-center gap-1 rounded-lg bg-[#6941C6] px-3 py-1.5 text-xs font-semibold text-white"
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>Kural Ekle</span>
                </button>
              </div>

              <div className="max-h-72 overflow-y-auto divide-y divide-[#F2F4F7] text-xs">
                {data.rules.map((r) => (
                  <div key={r.id} className="py-2.5 flex items-start justify-between gap-2">
                    <div>
                      <span className="rounded bg-[#F2F4F7] px-1.5 py-0.5 text-[10px] font-bold text-[#344054]">
                        {r.ruleType}
                      </span>
                      <span className="ml-1.5 font-bold text-[#101828]">{r.title}</span>
                      <p className="mt-0.5 text-[11px] text-[#475467]">{r.content}</p>
                    </div>
                    {r.source !== "CONSTITUTION" && (
                      <button
                        type="button"
                        onClick={() => runAction("delete_rule", { id: r.id }, "Kural silindi.")}
                        className="text-rose-500 hover:text-rose-700 p-1"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* Sağ: Otopilot & Veri Kaynağı Ayarları */}
          <div className="lg:col-span-5 rounded-2xl border border-[#EAECF0] bg-white p-5 space-y-4">
            <h2 className="text-sm font-bold text-[#101828]">Otopilot Limitleri &amp; API Bağlantıları</h2>
            <div className="space-y-3 text-xs">
              <div>
                <label className="font-semibold text-[#344054]">Çalışma Modu</label>
                <select
                  value={cfgForm.mode}
                  onChange={(e) =>
                    setCfgForm({ ...cfgForm, mode: e.target.value as DashboardPayload["config"]["mode"] })
                  }
                  className="mt-1 w-full rounded-lg border border-[#D0D5DD] px-3 py-2 font-semibold"
                >
                  <option value="FULL_AUTO">FULL_AUTO (Tam Otonom Yayın &amp; Onarım)</option>
                  <option value="SEMI_AUTO">SEMI_AUTO (Yalnızca İzleme &amp; Taslak)</option>
                  <option value="PAUSED">PAUSED (Duraklatıldı)</option>
                </select>
              </div>
              <div className="grid grid-cols-3 gap-2">
                <div>
                  <label className="text-[11px] font-semibold text-[#475467]">Günlük Rehber</label>
                  <input
                    type="number"
                    min={0}
                    max={5}
                    value={cfgForm.maxBlogsPerDay}
                    onChange={(e) => setCfgForm({ ...cfgForm, maxBlogsPerDay: Number(e.target.value) })}
                    className="mt-1 w-full rounded-lg border border-[#D0D5DD] px-2.5 py-1.5"
                  />
                </div>
                <div>
                  <label className="text-[11px] font-semibold text-[#475467]">Günlük Meta Fix</label>
                  <input
                    type="number"
                    min={0}
                    max={20}
                    value={cfgForm.maxMetaFixesPerDay}
                    onChange={(e) => setCfgForm({ ...cfgForm, maxMetaFixesPerDay: Number(e.target.value) })}
                    className="mt-1 w-full rounded-lg border border-[#D0D5DD] px-2.5 py-1.5"
                  />
                </div>
                <div>
                  <label className="text-[11px] font-semibold text-[#475467]">Günlük SSR Onarım</label>
                  <input
                    type="number"
                    min={0}
                    max={50}
                    value={cfgForm.maxAuditRepairsPerDay}
                    onChange={(e) => setCfgForm({ ...cfgForm, maxAuditRepairsPerDay: Number(e.target.value) })}
                    className="mt-1 w-full rounded-lg border border-[#D0D5DD] px-2.5 py-1.5"
                  />
                </div>
              </div>
              <div>
                <label className="font-semibold text-[#344054]">Google Search Console Site URL</label>
                <input
                  value={cfgForm.gscSiteUrl}
                  onChange={(e) => setCfgForm({ ...cfgForm, gscSiteUrl: e.target.value })}
                  placeholder="sc-domain:onaytr.com"
                  className="mt-1 w-full rounded-lg border border-[#D0D5DD] px-3 py-1.5"
                />
              </div>
              <div>
                <label className="font-semibold text-[#344054]">GSC Service Account JSON</label>
                <textarea
                  rows={2}
                  value={cfgForm.gscServiceAccountJson}
                  onChange={(e) => setCfgForm({ ...cfgForm, gscServiceAccountJson: e.target.value })}
                  placeholder='{"client_email":"...","private_key":"..."}'
                  className="mt-1 w-full rounded-lg border border-[#D0D5DD] px-3 py-1.5 font-mono text-[11px]"
                />
              </div>
              <div>
                <label className="font-semibold text-[#344054]">SerpBear URL &amp; API Key</label>
                <div className="mt-1 grid grid-cols-2 gap-2">
                  <input
                    value={cfgForm.serpbearUrl}
                    onChange={(e) => setCfgForm({ ...cfgForm, serpbearUrl: e.target.value })}
                    placeholder="http://serpbear:3000"
                    className="rounded-lg border border-[#D0D5DD] px-2.5 py-1.5"
                  />
                  <input
                    type="password"
                    value={cfgForm.serpbearApiKey}
                    onChange={(e) => setCfgForm({ ...cfgForm, serpbearApiKey: e.target.value })}
                    placeholder="API Key"
                    className="rounded-lg border border-[#D0D5DD] px-2.5 py-1.5"
                  />
                </div>
              </div>
              <div>
                <label className="font-semibold text-[#344054]">DataForSEO Login &amp; Password</label>
                <div className="mt-1 grid grid-cols-2 gap-2">
                  <input
                    value={cfgForm.dataForSeoLogin}
                    onChange={(e) => setCfgForm({ ...cfgForm, dataForSeoLogin: e.target.value })}
                    placeholder="login@mail.com"
                    className="rounded-lg border border-[#D0D5DD] px-2.5 py-1.5"
                  />
                  <input
                    type="password"
                    value={cfgForm.dataForSeoPassword}
                    onChange={(e) => setCfgForm({ ...cfgForm, dataForSeoPassword: e.target.value })}
                    placeholder="Password"
                    className="rounded-lg border border-[#D0D5DD] px-2.5 py-1.5"
                  />
                </div>
              </div>
              <div>
                <label className="font-semibold text-[#344054]">Aylık Otomatik Rapor E-Posta Adresi</label>
                <input
                  value={cfgForm.monthlyReportEmail}
                  onChange={(e) => setCfgForm({ ...cfgForm, monthlyReportEmail: e.target.value })}
                  placeholder="rapor@onaytr.com"
                  className="mt-1 w-full rounded-lg border border-[#D0D5DD] px-3 py-1.5"
                />
              </div>

              <button
                type="button"
                disabled={busy !== null}
                onClick={() =>
                  runAction(
                    "save_config",
                    { config: cfgForm, reviewReward: reviewForm },
                    "SEO Otopilot ve API bağlantı ayarları kaydedildi."
                  )
                }
                className="w-full cursor-pointer inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#6941C6] px-4 py-2.5 text-xs font-semibold text-white hover:bg-[#53389E]"
              >
                <Save className="h-4 w-4" />
                <span>Tüm SEO &amp; Otopilot Ayarlarını Kaydet</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
