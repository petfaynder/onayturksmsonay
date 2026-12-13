import React, { Suspense } from "react";
import Link from "next/link";
import prisma from "@/lib/db";
import { ensureInitialBlogsSeeded } from "@/lib/blog-service";
import { getBrandName } from "@/lib/seo-utils";
import {
  BlogStudioClient,
  BlogRowActions,
  RedirectCreatorForm,
} from "@/components/admin/BlogStudioClient";
import { BookOpen, ExternalLink, AlertTriangle, ArrowRightLeft } from "lucide-react";

export const dynamic = "force-dynamic";

export default async function AdminSeoBlogPage() {
  await ensureInitialBlogsSeeded().catch(() => {});

  const [brandName, posts, blogCategories, redirects, notFoundLogs, enrichedServicesCount, totalActiveServices] =
    await Promise.all([
      getBrandName(),
      prisma.blogPost.findMany({
        orderBy: { updatedAt: "desc" },
        include: { blogCategory: true },
      }),
      prisma.blogCategory.findMany({ orderBy: { name: "asc" } }),
      prisma.urlRedirect.findMany({ orderBy: { hitCount: "desc" }, take: 25 }),
      prisma.notFoundLog.findMany({
        where: { resolved: false },
        orderBy: { hitCount: "desc" },
        take: 20,
      }),
      prisma.service.count({ where: { isActive: true, seoDescription: { not: null } } }),
      prisma.service.count({ where: { isActive: true } }),
    ]);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-black tracking-tight text-slate-900 display-font">
            Blog &amp; 301 Yönlendirme Stüdyosu
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Görsel editör veya LiteLLM yapay zeka ile [service:kod] kartı gömülü SEO rehberleri yayınlayın, 301 yönlendirmeleri ve 404 kırık linkleri yönetin.
          </p>
        </div>
        <Link
          href="/admin/seo-kontrol"
          className="rounded-xl bg-slate-900 px-4 py-2.5 text-xs font-bold text-white hover:bg-slate-800"
        >
          Otonom SEO Komuta Merkezine Git →
        </Link>
      </div>

      {/* Özet Kartları */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-4">
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
          <p className="text-xs font-semibold text-slate-500">Toplam Blog Rehberi</p>
          <p className="mt-1 text-2xl font-black text-slate-900">{posts.length}</p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
          <p className="text-xs font-semibold text-slate-500">SEO Rehberli Aktif Servis</p>
          <p className="mt-1 text-2xl font-black text-emerald-700">
            {enrichedServicesCount} <span className="text-xs font-semibold text-slate-400">/ {totalActiveServices}</span>
          </p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
          <p className="text-xs font-semibold text-slate-500">Aktif 301 Yönlendirme</p>
          <p className="mt-1 text-2xl font-black text-indigo-600">{redirects.length}</p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
          <p className="text-xs font-semibold text-slate-500">XML Sitemap &amp; IndexNow</p>
          <p className="mt-1.5 text-sm font-bold text-indigo-600">
            <Link href="/sitemap.xml" target="_blank" className="hover:underline">
              /sitemap.xml Aktif ↗
            </Link>
          </p>
        </div>
      </div>

      {/* Yeni / Düzenleme Blog Yazısı Formu */}
      <Suspense fallback={<div className="rounded-2xl border border-slate-200 bg-white p-6 text-xs text-slate-500">Editör yükleniyor...</div>}>
        <BlogStudioClient categories={blogCategories.map((c) => ({ id: c.id, name: c.name }))} />
      </Suspense>

      {/* Mevcut Blog Yazıları */}
      <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm space-y-4">
        <h2 className="flex items-center gap-2 text-sm font-bold text-slate-900">
          <BookOpen className="h-4 w-4 text-indigo-600" />
          <span>
            {brandName} Rehber Yazıları ({posts.length})
          </span>
        </h2>
        <div className="divide-y divide-slate-100 text-xs">
          {posts.map((p) => (
            <div key={p.id} className="flex flex-wrap items-center justify-between gap-4 py-3.5">
              <div>
                <div className="flex items-center gap-2">
                  <p className="font-bold text-slate-900">{p.title}</p>
                  <span
                    className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                      p.status === "PUBLISHED"
                        ? "bg-emerald-100 text-emerald-700"
                        : p.status === "IN_REVIEW"
                          ? "bg-amber-100 text-amber-700"
                          : "bg-slate-200 text-slate-600"
                    }`}
                  >
                    {p.status === "PUBLISHED" ? "Yayında" : p.status === "IN_REVIEW" ? "İncelemede" : "Taslak"}
                  </span>
                </div>
                <p className="mt-0.5 text-slate-500">
                  {p.blogCategory?.name || "Genel"} • SEO Skoru:{" "}
                  <strong className="text-emerald-700">{p.seoScore}/100</strong> • Okunma: {p.viewCount}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <Link
                  href={`/blog/${p.slug}`}
                  target="_blank"
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-semibold text-indigo-700 hover:bg-indigo-50"
                >
                  <span>Görüntüle</span>
                  <ExternalLink className="h-3 w-3" />
                </Link>
                <BlogRowActions id={p.id} status={p.status} />
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* 301 Yönlendirme & 404 İzleyici */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm space-y-3 text-xs">
          <h3 className="flex items-center gap-2 text-sm font-bold text-slate-900">
            <ArrowRightLeft className="h-4 w-4 text-indigo-600" />
            <span>301 / 302 URL Yönlendirmeleri ({redirects.length})</span>
          </h3>
          {redirects.length === 0 ? (
            <p className="text-slate-500">
              Otomatik 404 iyileştirici veya manuel eklenen 301 yönlendirmeleri burada listelenir.
            </p>
          ) : (
            redirects.map((r) => (
              <div key={r.id} className="rounded-lg bg-slate-50 px-3 py-2 font-mono text-[11px] text-slate-700">
                {r.fromPath} → {r.toPath} ({r.hitCount} hit)
              </div>
            ))
          )}
          <RedirectCreatorForm />
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm space-y-3 text-xs">
          <h3 className="flex items-center gap-2 text-sm font-bold text-slate-900">
            <AlertTriangle className="h-4 w-4 text-amber-600" />
            <span>Canlı 404 Kırık URL İzleyici ({notFoundLogs.length})</span>
          </h3>
          {notFoundLogs.length === 0 ? (
            <p className="text-slate-500">Çözülmemiş 404 hatası bulunmuyor.</p>
          ) : (
            notFoundLogs.map((n) => (
              <div key={n.id} className="rounded-lg bg-amber-50 px-3 py-2 font-mono text-[11px] text-amber-900">
                {n.path} ({n.hitCount} hit)
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
