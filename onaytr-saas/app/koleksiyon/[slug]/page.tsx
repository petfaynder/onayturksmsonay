import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowRight, Award, ChevronRight, Smartphone } from "lucide-react";
import prisma from "@/lib/db";
import { buildServiceSeoSlug, formatServiceDisplayName, getBrandName, getSiteBaseUrl } from "@/lib/seo-utils";

export const dynamic = "force-dynamic";

interface PageProps {
  params: Promise<{ slug: string }>;
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { slug } = await params;
  const col = await prisma.seoCollectionPage.findUnique({ where: { slug } }).catch(() => null);
  if (!col || !col.isActive) return { title: "Koleksiyon Bulunamadı" };

  const [brandName, baseUrl] = await Promise.all([getBrandName(), getSiteBaseUrl()]);
  const title = col.metaTitle || `${col.title} | ${brandName}`;
  const description =
    col.metaDescription ||
    col.heroSubtitle ||
    `${col.title}: 150+ ülke sanal numara seçeneği, anlık SMS doğrulama kodu ve iade garantisi.`;

  return {
    title: { absolute: title },
    description,
    alternates: { canonical: `/koleksiyon/${col.slug}` },
    openGraph: {
      type: "website",
      url: `${baseUrl.replace(/\/$/, "")}/koleksiyon/${col.slug}`,
      title,
      description,
      siteName: brandName,
    },
  };
}

export default async function SeoCollectionDetailPage({ params }: PageProps) {
  const { slug } = await params;
  const col = await prisma.seoCollectionPage.findUnique({ where: { slug } }).catch(() => null);
  if (!col || !col.isActive) notFound();

  const rules = (col.filterRulesJson || {}) as { codes?: string[]; keywords?: string[] };
  const codes = (rules.codes || []).map((c) => c.toLowerCase()).filter((c) => c.length >= 2);
  const kws = (rules.keywords || []).filter((k) => k.length >= 4);

  const [rawServices, brandName, baseUrl] = await Promise.all([
    prisma.service
      .findMany({
        where: {
          isActive: true,
          ...(codes.length > 0 || kws.length > 0
            ? {
                OR: [
                  ...(codes.length > 0 ? [{ providerCode: { in: codes } }] : []),
                  ...kws.flatMap((k) => [{ name: { contains: k } }, { providerCode: { contains: k } }]),
                ],
              }
            : {}),
        },
        orderBy: { sortOrder: "asc" },
        take: 48,
      })
      .catch(() => []),
    getBrandName(),
    getSiteBaseUrl(),
  ]);

  const codeSet = new Set(codes);
  const services = [...rawServices]
    .sort((a, b) => {
      const aExact = codeSet.has(a.providerCode.toLowerCase()) ? 0 : 1;
      const bExact = codeSet.has(b.providerCode.toLowerCase()) ? 0 : 1;
      if (aExact !== bExact) return aExact - bExact;
      return a.sortOrder - b.sortOrder;
    })
    .slice(0, 24);

  const faqs = Array.isArray(col.faqJson)
    ? (col.faqJson as Array<{ q: string; a: string }>).filter((f) => f?.q && f?.a)
    : [];
  const cleanBase = baseUrl.replace(/\/$/, "");

  const jsonLd = {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "BreadcrumbList",
        itemListElement: [
          { "@type": "ListItem", position: 1, name: "Ana Sayfa", item: `${cleanBase}/` },
          { "@type": "ListItem", position: 2, name: "Servisler", item: `${cleanBase}/services` },
          { "@type": "ListItem", position: 3, name: col.title, item: `${cleanBase}/koleksiyon/${col.slug}` },
        ],
      },
      {
        "@type": "CollectionPage",
        name: col.title,
        url: `${cleanBase}/koleksiyon/${col.slug}`,
        description: col.metaDescription || col.heroSubtitle || col.title,
      },
      ...(faqs.length > 0
        ? [
            {
              "@type": "FAQPage",
              mainEntity: faqs.map((f) => ({
                "@type": "Question",
                name: f.q,
                acceptedAnswer: { "@type": "Answer", text: f.a },
              })),
            },
          ]
        : []),
    ],
  };

  return (
    <div className="min-h-screen bg-[#F8F9FF] dark:bg-[#0D1117] pt-28 pb-20 text-left">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }} />

      <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 space-y-14">
        <nav className="flex items-center gap-2 text-xs font-bold text-slate-400">
          <Link href="/" className="hover:text-[#4648d4]">Ana Sayfa</Link>
          <span>/</span>
          <Link href="/services" className="hover:text-[#4648d4]">Servisler</Link>
          <span>/</span>
          <span className="text-slate-700 dark:text-slate-200">{col.title}</span>
        </nav>

        <div className="space-y-5 max-w-3xl">
          <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-[#4648d4]/10 border border-[#4648d4]/20">
            <Award className="w-4 h-4 text-[#4648d4]" />
            <span className="text-[10px] font-black uppercase tracking-wider text-[#4648d4]">
              {col.badgeText || `${brandName} Özel Servis Koleksiyonu`}
            </span>
          </div>
          <h1 className="text-3xl sm:text-5xl font-black text-slate-900 dark:text-white display-font leading-tight">
            {col.title}
          </h1>
          {col.heroSubtitle && (
            <p className="text-base text-slate-600 dark:text-slate-400 font-medium leading-relaxed">
              {col.heroSubtitle}
            </p>
          )}
        </div>

        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-5">
          {services.map((svc) => {
            const seoSlug = buildServiceSeoSlug(svc.providerCode, svc.slug);
            return (
              <Link
                key={svc.id}
                href={`/${seoSlug}`}
                className="p-6 rounded-2xl bg-white dark:bg-slate-900/70 border border-slate-200/70 dark:border-slate-800 hover:border-[#4648d4] shadow-sm hover:shadow-lg transition-all flex items-center justify-between group"
              >
                <div className="flex items-center gap-3.5">
                  <div className="w-11 h-11 rounded-xl bg-[#4648d4]/10 text-[#4648d4] flex items-center justify-center">
                    <Smartphone className="w-5 h-5" />
                  </div>
                  <div>
                    <div className="text-sm font-black text-slate-900 dark:text-white group-hover:text-[#4648d4]">
                      {formatServiceDisplayName(svc.name, svc.providerCode)}
                    </div>
                    <div className="text-[11px] font-semibold text-slate-500">Anlık SMS Onay • 150+ Ülke</div>
                  </div>
                </div>
                <ArrowRight className="w-4 h-4 text-slate-400 group-hover:text-[#4648d4] group-hover:translate-x-1 transition-all" />
              </Link>
            );
          })}
        </div>

        {col.seoGuideHtml && (
          <div className="glass-premium p-8 md:p-12 rounded-3xl">
            <div
              className="prose dark:prose-invert max-w-none text-slate-700 dark:text-slate-300 text-sm leading-relaxed
              [&_h2]:text-2xl [&_h2]:font-black [&_h2]:text-slate-900 [&_h2]:dark:text-white [&_h2]:mt-6 [&_h2]:mb-3 [&_h2]:display-font
              [&_p]:mb-4 [&_table]:w-full [&_table]:border-collapse [&_table]:my-6 [&_th]:bg-slate-100 [&_th]:dark:bg-slate-800 [&_th]:p-3 [&_th]:text-left [&_th]:text-xs [&_td]:p-3 [&_td]:border-t [&_td]:border-slate-200 [&_td]:dark:border-slate-800 [&_td]:text-xs"
              dangerouslySetInnerHTML={{ __html: col.seoGuideHtml }}
            />
          </div>
        )}

        {faqs.length > 0 && (
          <div className="space-y-4">
            <h2 className="text-2xl font-black text-slate-900 dark:text-white display-font">
              Sıkça Sorulan Sorular
            </h2>
            <div className="grid md:grid-cols-2 gap-4">
              {faqs.map((f, i) => (
                <div key={i} className="glass-premium p-6 rounded-2xl space-y-2">
                  <div className="text-sm font-black text-slate-900 dark:text-white flex items-start gap-2">
                    <ChevronRight className="w-4 h-4 text-[#4648d4] shrink-0 mt-0.5" />
                    <span>{f.q}</span>
                  </div>
                  <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed pl-6">{f.a}</p>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
