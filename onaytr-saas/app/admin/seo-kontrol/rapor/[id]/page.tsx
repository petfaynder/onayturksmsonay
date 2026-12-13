import React from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import prisma from "@/lib/db";
import { getBrandName, getSiteBaseUrl } from "@/lib/seo-utils";
import { PrintReportButton } from "@/components/admin/PrintReportButton";
import { ArrowLeft, CheckCircle2, TrendingUp } from "lucide-react";

export const dynamic = "force-dynamic";

interface ReportMetrics {
  periodDays?: number;
  activeKeywordsCount?: number;
  totalClicks?: number;
  totalImpressions?: number;
  publishedGuidesCount?: number;
  technicalActionsCount?: number;
  winsKeptCount?: number;
  rolledBackCount?: number;
  siteHealthScore?: number;
  prevSiteHealthScore?: number | null;
  autoRepairedIssues?: number;
  geoMentionRatePercent?: number | string;
  aiAttributedOrders?: number;
  aiAttributedRevenueTry?: number;
  improvedKeywords?: Array<{
    keyword: string;
    from: number;
    to: number;
    delta: number;
    volume: number;
  }>;
}

export default async function AdminSeoReportViewerPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const [report, brandName, siteUrl] = await Promise.all([
    prisma.seoMonthlyReport.findUnique({ where: { id } }),
    getBrandName(),
    getSiteBaseUrl(),
  ]);
  if (!report) notFound();

  const isClient = report.formatType === "CLIENT_PDF";
  const metrics = (report.metricsJson || {}) as ReportMetrics;
  const sections = Array.isArray(report.sectionsJson)
    ? (report.sectionsJson as Array<{ heading: string; bullets: string[] }>)
    : [];
  const supplyGaps = Array.isArray(report.supplyOpportunitiesJson)
    ? (report.supplyOpportunitiesJson as Array<{ keyword: string; monthlySearchVolume: number }>)
    : [];

  return (
    <div className="mx-auto max-w-4xl space-y-6 pb-16">
      <div className="flex items-center justify-between print:hidden">
        <Link
          href="/admin/seo-kontrol"
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 hover:text-slate-900"
        >
          <ArrowLeft className="h-4 w-4" />
          <span>Otonom SEO &amp; AI Komuta Merkezine Dön</span>
        </Link>
        <PrintReportButton />
      </div>

      <article className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm print:border-0 print:shadow-none">
        <header className="bg-[#0B1C30] px-8 py-8 text-white border-b-2 border-[#4648d4]">
          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] uppercase tracking-[0.22em] text-indigo-300 font-bold">
            <span>
              {brandName} • {isClient ? "DİJİTAL BÜYÜME & GÖRÜNÜRLÜK RAPORU" : "TEKNİK SEO & AI KONSEY RAPORU"}
            </span>
            <span>{report.periodLabel}</span>
          </div>
          <h1 className="mt-3 text-2xl sm:text-3xl font-black text-white display-font">
            {report.title}
          </h1>
          <p className="mt-3 text-xs sm:text-sm leading-relaxed text-slate-300">
            {report.executiveSummary}
          </p>
        </header>

        <div className="p-8 space-y-8 text-slate-900">
          <section className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
              <p className="text-[11px] font-semibold text-slate-500">Teknik Sağlık Skoru</p>
              <p className="mt-1 text-2xl font-extrabold text-slate-900 tabular-nums">
                {metrics.siteHealthScore ?? 0}/100
              </p>
              <p className="text-[10px] text-emerald-700 font-semibold">
                {metrics.autoRepairedIssues ?? 0} kaynakta onarım
              </p>
            </div>
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
              <p className="text-[11px] font-semibold text-slate-500">Yayınlanan Rehber</p>
              <p className="mt-1 text-2xl font-extrabold text-slate-900 tabular-nums">
                {metrics.publishedGuidesCount ?? 0}
              </p>
              <p className="text-[10px] text-slate-500">Servis entegreli makale</p>
            </div>
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
              <p className="text-[11px] font-semibold text-slate-500">Aktif Hedef Kelime</p>
              <p className="mt-1 text-2xl font-extrabold text-slate-900 tabular-nums">
                {metrics.activeKeywordsCount ?? 0}
              </p>
              <p className="text-[10px] text-slate-500">
                {(metrics.totalImpressions ?? 0).toLocaleString("tr-TR")} gösterim
              </p>
            </div>
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
              <p className="text-[11px] font-semibold text-slate-500">AI Görünürlük &amp; Sipariş</p>
              <p className="mt-1 text-2xl font-extrabold text-[#4648d4] tabular-nums">
                {typeof metrics.geoMentionRatePercent === "number" ? `%${metrics.geoMentionRatePercent}` : "Aktif"}
              </p>
              <p className="text-[10px] text-slate-500">
                {metrics.aiAttributedOrders ?? 0} AI kaynaklı sipariş
              </p>
            </div>
          </section>

          {metrics.improvedKeywords && metrics.improvedKeywords.length > 0 && (
            <section className="space-y-3">
              <h2 className="flex items-center gap-2 text-base font-bold text-slate-900">
                <TrendingUp className="h-4 w-4 text-[#4648d4]" />
                <span>Dönem İçinde Yükseliş Gösteren Hedef Kelimeler</span>
              </h2>
              <table className="w-full border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-left text-[11px] text-slate-600">
                    <th className="px-3 py-2">Anahtar Kelime</th>
                    <th className="px-3 py-2">Önceki Sıra</th>
                    <th className="px-3 py-2">Güncel Sıra</th>
                    <th className="px-3 py-2">Yükseliş</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {metrics.improvedKeywords.map((k, idx) => (
                    <tr key={idx}>
                      <td className="px-3 py-2 font-semibold">{k.keyword}</td>
                      <td className="px-3 py-2 tabular-nums text-slate-500">#{k.from}</td>
                      <td className="px-3 py-2 tabular-nums font-bold">#{k.to}</td>
                      <td className="px-3 py-2 tabular-nums font-bold text-emerald-700">+{k.delta} ↑</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </section>
          )}

          {sections.map((sec, idx) => (
            <section key={idx} className="space-y-2.5 border-t border-slate-100 pt-5">
              <h2 className="text-base font-bold text-slate-900">{sec.heading}</h2>
              <ul className="space-y-1.5 text-xs leading-relaxed text-slate-700">
                {sec.bullets.map((b, j) => (
                  <li key={j} className="flex items-start gap-2">
                    <CheckCircle2 className="h-4 w-4 shrink-0 text-[#4648d4] mt-0.5" />
                    <span>{b}</span>
                  </li>
                ))}
              </ul>
            </section>
          ))}

          {supplyGaps.length > 0 && (
            <section className="rounded-xl border border-indigo-200 bg-indigo-50/50 p-5 space-y-2.5">
              <h2 className="text-sm font-bold text-slate-900">
                Kullanıcıların Yoğun Aradığı Niş Servis Fırsatları
              </h2>
              <div className="flex flex-wrap gap-2">
                {supplyGaps.map((s, idx) => (
                  <span
                    key={idx}
                    className="rounded-full border border-indigo-200 bg-white px-3 py-1 text-[11px] font-semibold text-slate-700"
                  >
                    {s.keyword} (~{s.monthlySearchVolume}/ay)
                  </span>
                ))}
              </div>
            </section>
          )}

          {!isClient && (
            <section className="rounded-xl border border-slate-200 bg-slate-50 p-4 text-xs text-slate-700 space-y-1">
              <p className="font-bold">İç Mühendislik Özeti</p>
              <p>
                Üreten Model: {report.generatedByModel || "—"} • Toplam Otonom Aksiyon:{" "}
                {metrics.technicalActionsCount ?? 0} • Kalıcı Kazanan: {metrics.winsKeptCount ?? 0} • Auto-Rollback:{" "}
                {metrics.rolledBackCount ?? 0}
              </p>
            </section>
          )}

          <footer className="border-t border-slate-200 pt-4 text-[10px] text-slate-500 flex flex-wrap items-center justify-between gap-2">
            <span>
              {brandName} • {siteUrl}
            </span>
            <span>Bu rapor sistem telemetrisi ve arama motoru ölçüm verilerinden otomatik üretilmiştir.</span>
          </footer>
        </div>
      </article>
    </div>
  );
}
