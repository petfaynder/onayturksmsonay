import type { Metadata } from "next";
import { cookies } from "next/headers";
import Link from "next/link";
import { notFound, permanentRedirect, redirect } from "next/navigation";
import {
  Calendar,
  Clock,
  ArrowLeft,
  BookOpen,
  User,
  ChevronRight,
  HelpCircle,
  ShieldCheck,
} from "lucide-react";
import prisma from "@/lib/db";
import {
  getNativeBlogPostBySlug,
  getNativeBlogPosts,
  renderBlogHtmlWithServiceCards,
} from "@/lib/blog-service";
import { buildServiceSeoSlug, getBrandName, getSiteBaseUrl } from "@/lib/seo-utils";
import { translations } from "@/lib/translations";
import ShareButtons from "./ShareButtons";
import ReadingProgressBar from "./ReadingProgressBar";

export const dynamic = "force-dynamic";

interface PageProps {
  params: Promise<{ slug: string }>;
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { slug } = await params;
  const post = await getNativeBlogPostBySlug(slug, false);
  if (!post) return { title: "Rehber Bulunamadı" };

  const [brandName, baseUrl] = await Promise.all([getBrandName(), getSiteBaseUrl()]);
  const title = post.metaTitle || `${post.title} | ${brandName}`;
  const description = post.metaDescription || post.excerpt;
  const cleanBase = baseUrl.replace(/\/$/, "");

  return {
    title: { absolute: title },
    description,
    alternates: {
      canonical: `/blog/${post.slug}`,
    },
    openGraph: {
      type: "article",
      url: `${cleanBase}/blog/${post.slug}`,
      title,
      description,
      siteName: brandName,
      publishedTime: post.publishedAt,
      modifiedTime: post.updatedAt,
      images: post.coverImageUrl ? [{ url: post.coverImageUrl, alt: post.title }] : undefined,
    },
    twitter: {
      card: "summary_large_image",
      title,
      description,
    },
  };
}

export default async function BlogPostDetailPage({ params }: PageProps) {
  const { slug } = await params;

  // Check 301 redirects for archived/moved blog posts
  const redir = await prisma.urlRedirect
    .findUnique({ where: { fromPath: `/blog/${slug}` } })
    .catch(() => null);
  if (redir && redir.isActive && redir.toPath && redir.toPath !== `/blog/${slug}`) {
    if (redir.statusCode === 301 || redir.statusCode === 308) {
      permanentRedirect(redir.toPath);
    }
    redirect(redir.toPath);
  }

  const cookieStore = await cookies();
  const preferredLanguage = cookieStore.get("preferred_language")?.value;
  const lang =
    preferredLanguage === "tr" || preferredLanguage === "en" || preferredLanguage === "az"
      ? preferredLanguage
      : "tr";

  const t = (key: keyof (typeof translations)["tr"]): string => {
    return (translations[lang] as any)[key] || (translations["tr"] as any)[key] || key;
  };

  const post = await getNativeBlogPostBySlug(slug, true);
  if (!post) notFound();

  const [renderedHtml, relatedRes, brandName, baseUrl] = await Promise.all([
    renderBlogHtmlWithServiceCards(post.contentHtml),
    getNativeBlogPosts({
      page: 1,
      limit: 4,
      categorySlug: post.categories[0]?.slug || "",
    }),
    getBrandName(),
    getSiteBaseUrl(),
  ]);

  const relatedPosts = relatedRes.posts.filter((p) => p.id !== post.id).slice(0, 3);
  const cleanBase = baseUrl.replace(/\/$/, "");

  const formatDate = (dateStr: string) => {
    try {
      return new Date(dateStr).toLocaleDateString(
        lang === "en" ? "en-US" : lang === "az" ? "az-AZ" : "tr-TR",
        { year: "numeric", month: "long", day: "numeric" }
      );
    } catch {
      return dateStr;
    }
  };

  const jsonLd = {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "BreadcrumbList",
        itemListElement: [
          { "@type": "ListItem", position: 1, name: "Ana Sayfa", item: `${cleanBase}/` },
          { "@type": "ListItem", position: 2, name: "Blog & Rehberler", item: `${cleanBase}/blog` },
          { "@type": "ListItem", position: 3, name: post.title, item: `${cleanBase}/blog/${post.slug}` },
        ],
      },
      {
        "@type": "Article",
        headline: post.title,
        description: post.metaDescription || post.excerpt,
        datePublished: post.publishedAt,
        dateModified: post.updatedAt,
        mainEntityOfPage: `${cleanBase}/blog/${post.slug}`,
        ...(post.coverImageUrl ? { image: [post.coverImageUrl] } : {}),
        author: {
          "@type": "Person",
          name: post.author.name,
          ...(post.author.jobTitle ? { jobTitle: post.author.jobTitle } : {}),
        },
        publisher: {
          "@type": "Organization",
          name: brandName,
          url: cleanBase,
        },
      },
      ...(post.faqJson.length > 0
        ? [
            {
              "@type": "FAQPage",
              mainEntity: post.faqJson.map((f) => ({
                "@type": "Question",
                name: f.q,
                acceptedAnswer: { "@type": "Answer", text: f.a },
              })),
            },
          ]
        : []),
    ],
  };

  const relatedServiceHref = post.relatedServiceCode
    ? `/${buildServiceSeoSlug(post.relatedServiceCode)}`
    : "/services";

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-[#070b13] relative overflow-hidden transition-colors duration-300">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }} />

      <div className="absolute top-[-10%] left-1/2 -translate-x-1/2 w-[700px] h-[700px] bg-gradient-to-br from-indigo-500/5 to-transparent blur-[150px] rounded-full pointer-events-none -z-10" />
      <ReadingProgressBar />

      <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 pt-32 pb-24 relative z-10 text-left">
        {/* Breadcrumb & Back */}
        <div className="mb-8 flex flex-wrap items-center justify-between gap-4">
          <Link
            href="/blog"
            className="inline-flex items-center gap-2 text-xs font-black text-[#4648d4] dark:text-indigo-400 hover:text-[#32349e] uppercase tracking-widest group"
          >
            <ArrowLeft className="w-4 h-4 group-hover:-translate-x-1.5 transition-transform" />
            <span>{t("blog_go_back")}</span>
          </Link>
          <nav className="text-xs font-bold text-slate-400 flex items-center gap-2">
            <Link href="/" className="hover:text-[#4648d4]">Ana Sayfa</Link>
            <span>/</span>
            <Link href="/blog" className="hover:text-[#4648d4]">Blog</Link>
          </nav>
        </div>

        {/* HERO TITLE */}
        <div className="space-y-6 mb-10">
          <div className="flex flex-wrap gap-2">
            {post.isPillarPage && (
              <span className="px-3.5 py-1 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20 text-[10px] font-extrabold uppercase tracking-widest rounded-lg">
                Uzman Ana Rehber
              </span>
            )}
            {post.categories.map((cat) => (
              <Link
                key={cat.id}
                href={`/blog?category=${cat.slug}`}
                className="px-3.5 py-1 bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 border border-indigo-500/20 text-[10px] font-extrabold uppercase tracking-widest rounded-lg"
              >
                {cat.name}
              </Link>
            ))}
          </div>

          <h1 className="text-3xl sm:text-4xl md:text-5xl font-black text-slate-900 dark:text-white leading-[1.12] display-font">
            {post.title}
          </h1>

          <div className="flex flex-wrap items-center gap-6 text-xs font-bold text-slate-500 dark:text-slate-400 border-y border-slate-200/60 dark:border-slate-800/60 py-5">
            <span className="flex items-center gap-2">
              <Calendar className="w-4 h-4 text-pink-500" />
              {formatDate(post.publishedAt)}
            </span>
            <span className="flex items-center gap-2">
              <Clock className="w-4 h-4 text-indigo-500" />
              {post.readingTimeMins} {t("blog_read_time")}
            </span>
            <span className="flex items-center gap-2 ml-auto text-slate-600 dark:text-slate-300">
              <User className="w-4 h-4 text-[#4648d4]" />
              <span>{post.author.name}</span>
            </span>
          </div>
        </div>

        {/* FEATURED IMAGE */}
        {post.coverImageUrl && (
          <div className="mb-12 rounded-[28px] overflow-hidden border border-slate-200/50 dark:border-slate-800/80 shadow-xl relative aspect-[21/9] min-h-[220px]">
            <img src={post.coverImageUrl} alt={post.title} className="w-full h-full object-cover" />
          </div>
        )}

        {/* ARTICLE GRID */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10">
          <div className="lg:col-span-8 space-y-10">
            <div className="bg-white/70 dark:bg-slate-900/30 border border-slate-200/60 dark:border-slate-800/60 backdrop-blur-md rounded-[28px] p-6 sm:p-10 shadow-sm">
              <div
                className="prose dark:prose-invert max-w-none text-slate-700 dark:text-slate-300 leading-relaxed font-sans text-[15.5px] sm:text-base
                [&_p]:mb-5 [&_p]:leading-relaxed
                [&_h2]:text-2xl [&_h2]:font-black [&_h2]:text-slate-900 [&_h2]:dark:text-white [&_h2]:mt-10 [&_h2]:mb-4 [&_h2]:display-font [&_h2]:border-l-4 [&_h2]:border-[#4648d4] [&_h2]:pl-3
                [&_h3]:text-xl [&_h3]:font-black [&_h3]:text-slate-900 [&_h3]:dark:text-white [&_h3]:mt-8 [&_h3]:mb-3 [&_h3]:display-font
                [&_ul]:list-disc [&_ul]:pl-6 [&_ul]:mb-6 [&_ul]:space-y-2
                [&_ol]:list-decimal [&_ol]:pl-6 [&_ol]:mb-6 [&_ol]:space-y-2
                [&_strong]:font-extrabold [&_strong]:text-slate-900 [&_strong]:dark:text-white
                [&_a:not(.onaytr-cta-btn)]:text-[#4648d4] [&_a:not(.onaytr-cta-btn)]:dark:text-indigo-400 [&_a:not(.onaytr-cta-btn)]:underline [&_a:not(.onaytr-cta-btn)]:font-bold
                [&_table]:w-full [&_table]:border-collapse [&_table]:my-6 [&_table]:rounded-xl [&_table]:overflow-hidden
                [&_th]:bg-slate-100 [&_th]:dark:bg-slate-800 [&_th]:p-3.5 [&_th]:text-left [&_th]:text-xs [&_th]:font-black [&_th]:text-slate-900 [&_th]:dark:text-white
                [&_td]:p-3.5 [&_td]:border-t [&_td]:border-slate-200/80 [&_td]:dark:border-slate-800 [&_td]:text-xs"
                dangerouslySetInnerHTML={{ __html: renderedHtml }}
              />
            </div>

            {/* FAQ BLOCK (IF PRESENT) */}
            {post.faqJson.length > 0 && (
              <div className="bg-white/70 dark:bg-slate-900/30 border border-slate-200/60 dark:border-slate-800/60 rounded-[28px] p-6 sm:p-8 space-y-5">
                <h2 className="text-xl sm:text-2xl font-black text-slate-900 dark:text-white display-font">
                  Sıkça Sorulan Sorular
                </h2>
                <div className="space-y-4">
                  {post.faqJson.map((f, idx) => (
                    <div
                      key={idx}
                      className="p-5 rounded-2xl bg-slate-50 dark:bg-slate-900/70 border border-slate-200/60 dark:border-slate-800 space-y-2"
                    >
                      <h3 className="text-sm font-black text-slate-900 dark:text-white">{f.q}</h3>
                      <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400 leading-relaxed">{f.a}</p>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* E-E-A-T AUTHOR CREDENTIALS CARD */}
            <div className="p-6 rounded-2xl bg-white dark:bg-slate-900/40 border border-slate-200/70 dark:border-slate-800 flex items-start gap-4">
              <div className="w-12 h-12 rounded-2xl bg-[#4648d4]/10 text-[#4648d4] flex items-center justify-center shrink-0">
                <ShieldCheck className="w-6 h-6" />
              </div>
              <div className="space-y-1">
                <div className="text-sm font-black text-slate-900 dark:text-white">{post.author.name}</div>
                {post.author.jobTitle && (
                  <div className="text-xs font-bold text-[#4648d4]">{post.author.jobTitle}</div>
                )}
                {post.author.credentials && (
                  <p className="text-xs text-slate-500 dark:text-slate-400">{post.author.credentials}</p>
                )}
              </div>
            </div>
          </div>

          {/* Sticky Sidebar */}
          <div className="lg:col-span-4 space-y-6 h-fit lg:sticky lg:top-28">
            <div className="bg-white dark:bg-slate-900/40 border border-slate-200 dark:border-slate-800/80 p-6 rounded-2xl shadow-sm space-y-4">
              <h4 className="text-xs font-black text-slate-400 uppercase tracking-widest">Makaleyi Paylaş</h4>
              <ShareButtons title={post.title} />
            </div>

            <div className="bg-gradient-to-br from-[#0B1C30] to-[#122e50] border border-indigo-500/20 p-6 rounded-2xl shadow-lg text-white space-y-5 relative overflow-hidden">
              <div className="space-y-2.5">
                <span className="inline-flex items-center gap-1 bg-emerald-500/20 text-emerald-300 border border-emerald-400/30 text-[9px] font-black uppercase tracking-wider px-2.5 py-0.5 rounded-full">
                  {brandName} Güvencesi
                </span>
                <h4 className="text-xl font-black display-font leading-snug">
                  Sanal Numaranızı Saniyeler İçinde Alın
                </h4>
                <p className="text-xs text-slate-300 leading-relaxed font-medium">
                  150+ ülke operatörü, fiziksel SIM kalitesi ve kod gelmezse kesintisiz otomatik bakiye iadesi.
                </p>
              </div>

              <div className="space-y-2.5 pt-3 border-t border-white/10">
                <Link
                  href={relatedServiceHref}
                  className="w-full py-3 bg-[#4648d4] hover:bg-[#3436a5] text-white text-xs font-bold rounded-xl flex items-center justify-center gap-1.5 transition-all shadow-md"
                >
                  <span>İlgili Servis Fiyatlarını Gör</span>
                  <ChevronRight className="w-4 h-4" />
                </Link>
                <Link
                  href="/dashboard"
                  className="w-full py-2.5 bg-white/10 hover:bg-white/15 text-white text-xs font-bold rounded-xl border border-white/10 flex items-center justify-center transition-all"
                >
                  Kullanıcı Paneline Git
                </Link>
              </div>
            </div>

            <div className="bg-white/60 dark:bg-slate-900/20 border border-slate-200 dark:border-slate-800/80 p-5 rounded-2xl text-xs text-slate-500 space-y-2">
              <div className="flex items-center gap-1.5 font-bold text-slate-700 dark:text-slate-300">
                <HelpCircle className="w-4 h-4 text-indigo-500 shrink-0" />
                <span>7/24 Teknik Destek</span>
              </div>
              <p className="leading-relaxed">
                Ülke seçimi, kurumsal numara kiralama veya API entegrasyonu hakkında sorularınız için destek ekibimiz yanınızda.
              </p>
              <Link href="/iletisim" className="inline-block text-[#4648d4] dark:text-indigo-400 font-extrabold hover:underline">
                İletişime Geç →
              </Link>
            </div>
          </div>
        </div>

        {/* RELATED POSTS */}
        {relatedPosts.length > 0 && (
          <div className="border-t border-slate-200/60 dark:border-slate-800/80 pt-14 mt-16 space-y-8">
            <div className="flex items-center justify-between">
              <h3 className="text-2xl font-black text-slate-900 dark:text-white display-font">
                {t("blog_related")}
              </h3>
              <Link href="/blog" className="text-xs font-black text-[#4648d4] hover:underline uppercase tracking-wider">
                Tüm Rehberler
              </Link>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
              {relatedPosts.map((rp) => (
                <Link
                  key={rp.id}
                  href={`/blog/${rp.slug}`}
                  className="group block space-y-3 bg-white dark:bg-slate-900/40 border border-slate-200/60 dark:border-slate-800 hover:border-indigo-500/30 rounded-2xl p-4 transition-all shadow-sm hover:shadow-md"
                >
                  <div className="aspect-[16/10] w-full rounded-xl overflow-hidden bg-gradient-to-br from-indigo-950 to-slate-950">
                    {rp.coverImageUrl ? (
                      <img
                        src={rp.coverImageUrl}
                        alt={rp.title}
                        className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
                      />
                    ) : (
                      <div className="w-full h-full flex items-center justify-center text-white/10">
                        <BookOpen className="w-10 h-10" />
                      </div>
                    )}
                  </div>
                  <div className="text-[10px] font-extrabold text-slate-400 uppercase tracking-wider">
                    {formatDate(rp.publishedAt)} • {rp.readingTimeMins} {t("blog_read_time")}
                  </div>
                  <h4 className="font-extrabold text-sm text-slate-900 dark:text-white group-hover:text-[#4648d4] transition-colors leading-snug line-clamp-2 display-font">
                    {rp.title}
                  </h4>
                </Link>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
