import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight, Award, Layers, Sparkles } from "lucide-react";
import prisma from "@/lib/db";
import { getBrandName, getSiteBaseUrl } from "@/lib/seo-utils";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const [brandName, baseUrl] = await Promise.all([getBrandName(), getSiteBaseUrl()]);
  const title = `Sanal Numara & SMS Onay Koleksiyonları | ${brandName}`;
  const description =
    "Sosyal medya, yapay zeka (ChatGPT, Claude), mesajlaşma (WhatsApp, Telegram) ve global e-ticaret platformları için özel sanal numara ve anlık SMS onay koleksiyonları.";

  return {
    title: { absolute: title },
    description,
    alternates: { canonical: "/koleksiyon" },
    openGraph: {
      type: "website",
      url: `${baseUrl.replace(/\/$/, "")}/koleksiyon`,
      title,
      description,
      siteName: brandName,
    },
  };
}

export default async function CollectionsHubPage() {
  const [collections, brandName, baseUrl] = await Promise.all([
    prisma.seoCollectionPage
      .findMany({
        where: { isActive: true },
        orderBy: { updatedAt: "desc" },
      })
      .catch(() => []),
    getBrandName(),
    getSiteBaseUrl(),
  ]);

  const cleanBase = baseUrl.replace(/\/$/, "");

  const jsonLd = {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "BreadcrumbList",
        itemListElement: [
          { "@type": "ListItem", position: 1, name: "Ana Sayfa", item: `${cleanBase}/` },
          { "@type": "ListItem", position: 2, name: "Servisler", item: `${cleanBase}/services` },
          { "@type": "ListItem", position: 3, name: "Koleksiyonlar", item: `${cleanBase}/koleksiyon` },
        ],
      },
      {
        "@type": "CollectionPage",
        name: `${brandName} Sanal Numara & SMS Onay Koleksiyonları`,
        url: `${cleanBase}/koleksiyon`,
        description:
          "Kategori bazlı gruplandırılmış dijital platform SMS doğrulama ve tek kullanımlık sanal numara koleksiyonları.",
      },
      ...(collections.length > 0
        ? [
            {
              "@type": "ItemList",
              itemListElement: collections.map((c, idx) => ({
                "@type": "ListItem",
                position: idx + 1,
                name: c.title,
                url: `${cleanBase}/koleksiyon/${c.slug}`,
              })),
            },
          ]
        : []),
    ],
  };

  return (
    <div className="min-h-screen bg-[#F8F9FF] dark:bg-[#0D1117] pt-28 pb-20 text-left">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }} />

      <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 space-y-12">
        <nav className="flex items-center gap-2 text-xs font-bold text-slate-400">
          <Link href="/" className="hover:text-[#4648d4]">
            Ana Sayfa
          </Link>
          <span>/</span>
          <Link href="/services" className="hover:text-[#4648d4]">
            Servisler
          </Link>
          <span>/</span>
          <span className="text-slate-700 dark:text-slate-200">Koleksiyonlar</span>
        </nav>

        <div className="space-y-4 max-w-3xl">
          <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-[#4648d4]/10 border border-[#4648d4]/20">
            <Layers className="w-4 h-4 text-[#4648d4]" />
            <span className="text-[10px] font-black uppercase tracking-wider text-[#4648d4]">
              {brandName} Özel Servis Seçkileri
            </span>
          </div>
          <h1 className="text-3xl sm:text-5xl font-black text-slate-900 dark:text-white display-font leading-tight">
            Sanal Numara &amp; SMS Onay Koleksiyonları
          </h1>
          <p className="text-base text-slate-600 dark:text-slate-400 font-medium leading-relaxed">
            Kullanım amacınıza göre kategorize edilmiş sosyal medya, yapay zeka, mesajlaşma ve global e-ticaret doğrulama paketlerini ülke başarı karşılaştırmalarıyla inceleyin.
          </p>
        </div>

        {collections.length === 0 ? (
          <div className="glass-premium p-10 rounded-3xl text-center space-y-4">
            <Sparkles className="w-8 h-8 text-[#4648d4] mx-auto" />
            <h2 className="text-lg font-black text-slate-900 dark:text-white">
              Tüm Aktif Servisleri Katalogdan İnceleyin
            </h2>
            <p className="text-sm text-slate-500 max-w-lg mx-auto">
              1.500&apos;den fazla uygulama ve 150+ ülke operatörü için anlık stok ve başlangıç fiyatlarına servis kataloğumuzdan ulaşabilirsiniz.
            </p>
            <Link
              href="/services"
              className="inline-flex items-center gap-2 px-6 py-3 rounded-xl bg-gradient-to-r from-[#4648d4] to-[#712ae2] text-white text-xs font-bold shadow-lg"
            >
              <span>Servis Kataloğuna Git</span>
              <ArrowRight className="w-4 h-4" />
            </Link>
          </div>
        ) : (
          <div className="grid sm:grid-cols-2 gap-6">
            {collections.map((col) => (
              <Link
                key={col.id}
                href={`/koleksiyon/${col.slug}`}
                className="p-7 rounded-3xl bg-white dark:bg-slate-900/75 border border-slate-200/80 dark:border-slate-800 hover:border-[#4648d4] shadow-sm hover:shadow-xl transition-all flex flex-col justify-between gap-5 group"
              >
                <div className="space-y-3">
                  <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[#4648d4]/10 text-[#4648d4] text-[10px] font-black uppercase tracking-wider">
                    <Award className="w-3.5 h-3.5" />
                    <span>{col.badgeText || "Özel Seçki"}</span>
                  </div>
                  <h2 className="text-xl font-black text-slate-900 dark:text-white group-hover:text-[#4648d4] transition-colors display-font">
                    {col.title}
                  </h2>
                  <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed line-clamp-3">
                    {col.heroSubtitle || col.metaDescription || `${col.title} rehberi ve uyumlu ülke operatörleri.`}
                  </p>
                </div>
                <div className="flex items-center justify-between pt-3 border-t border-slate-100 dark:border-slate-800 text-xs font-bold text-[#4648d4]">
                  <span>Koleksiyonu &amp; Servisleri İncele</span>
                  <ArrowRight className="w-4 h-4 group-hover:translate-x-1 transition-transform" />
                </div>
              </Link>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
