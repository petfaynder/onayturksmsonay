import type { Metadata } from "next";
import { cookies } from "next/headers";
import Link from "next/link";
import {
  Calendar,
  Clock,
  ChevronLeft,
  ChevronRight,
  BookOpen,
  Search,
  ArrowUpRight,
  ShieldCheck,
  Sparkles,
  TrendingUp,
} from "lucide-react";
import { getNativeBlogCategories, getNativeBlogPosts } from "@/lib/blog-service";
import { getBrandName, getSiteBaseUrl } from "@/lib/seo-utils";
import { getSystemSetting } from "@/lib/settings";
import { translations } from "@/lib/translations";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const [brandName, baseUrl] = await Promise.all([getBrandName(), getSiteBaseUrl()]);
  const title = `SMS Onay, Sanal Numara & Dijital Gizlilik Rehberleri | ${brandName}`;
  const description =
    "WhatsApp, Telegram, ChatGPT, Claude AI ve sosyal medya hesapları için sanal numara kullanımı, ülke seçimi, kod gelmeme çözümleri ve KVKK dijital gizlilik rehberleri.";

  return {
    title: { absolute: title },
    description,
    alternates: { canonical: "/blog" },
    openGraph: {
      type: "website",
      url: `${baseUrl.replace(/\/$/, "")}/blog`,
      title,
      description,
      siteName: brandName,
    },
  };
}

export default async function BlogPage(props: {
  searchParams: Promise<{ page?: string; category?: string; q?: string }>;
}) {
  const searchParams = await props.searchParams;
  const currentPage = parseInt(searchParams.page || "1", 10) || 1;
  const currentCategorySlug = searchParams.category || "";
  const searchQuery = searchParams.q || "";

  const cookieStore = await cookies();
  const preferredLanguage = cookieStore.get("preferred_language")?.value;
  const lang =
    preferredLanguage === "tr" || preferredLanguage === "en" || preferredLanguage === "az"
      ? preferredLanguage
      : "tr";

  const t = (key: keyof (typeof translations)["tr"]): string => {
    return (translations[lang] as any)[key] || (translations["tr"] as any)[key] || key;
  };

  const [{ posts, totalPages }, categories, brandName, baseUrl, blogDescription] = await Promise.all([
    getNativeBlogPosts({
      page: currentPage,
      limit: 7,
      categorySlug: currentCategorySlug,
      q: searchQuery,
    }),
    getNativeBlogCategories(),
    getBrandName(),
    getSiteBaseUrl(),
    getSystemSetting("BLOG_DESCRIPTION", t("blog_desc_default")),
  ]);

  const featuredPost =
    currentPage === 1 && !currentCategorySlug && !searchQuery && posts.length > 0 ? posts[0] : null;
  const gridPosts = featuredPost ? posts.slice(1) : posts;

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

  const getCategoryTheme = (slug: string) => {
    if (slug.includes("rehber")) {
      return { bg: "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/20", dot: "bg-emerald-500" };
    }
    if (slug.includes("gizlilik") || slug.includes("security")) {
      return { bg: "bg-rose-500/10 text-rose-600 dark:text-rose-400 border-rose-500/20", dot: "bg-rose-500" };
    }
    if (slug.includes("api")) {
      return { bg: "bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 border-indigo-500/20", dot: "bg-indigo-500" };
    }
    return { bg: "bg-amber-500/10 text-amber-600 dark:text-amber-400 border-amber-500/20", dot: "bg-amber-500" };
  };

  const cleanBase = baseUrl.replace(/\/$/, "");
  const jsonLd = {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "BreadcrumbList",
        itemListElement: [
          { "@type": "ListItem", position: 1, name: "Ana Sayfa", item: `${cleanBase}/` },
          { "@type": "ListItem", position: 2, name: "Blog & Rehberler", item: `${cleanBase}/blog` },
        ],
      },
      {
        "@type": "Blog",
        name: `${brandName} Bilgi Merkezi & SMS Onay Rehberleri`,
        url: `${cleanBase}/blog`,
        description: blogDescription,
      },
    ],
  };

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-[#070b13] relative overflow-hidden transition-colors duration-300">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }} />

      <div className="absolute top-[-20%] left-[-10%] w-[600px] h-[600px] bg-gradient-to-br from-indigo-600/10 to-transparent blur-[120px] rounded-full pointer-events-none" />
      <div className="absolute top-[20%] right-[-10%] w-[500px] h-[500px] bg-gradient-to-br from-pink-600/10 to-transparent blur-[120px] rounded-full pointer-events-none" />

      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-32 pb-24 relative z-10 text-left">
        {/* EDITORIAL HERO HEADER */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-12 items-center mb-16">
          <div className="lg:col-span-8 space-y-6">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-indigo-500/10 dark:bg-indigo-400/10 text-indigo-600 dark:text-indigo-400 border border-indigo-500/20 text-xs font-black uppercase tracking-wider">
              <Sparkles className="w-3.5 h-3.5" />
              <span>{brandName} BİLGİ MERKEZİ</span>
            </div>

            <h1 className="text-4xl sm:text-5xl md:text-6xl font-black tracking-tight text-slate-900 dark:text-white display-font leading-[1.08]">
              Dijital Gizlilik &amp; <br />
              <span className="bg-gradient-to-r from-indigo-500 via-purple-500 to-pink-500 bg-clip-text text-transparent">
                SMS Doğrulama Rehberleri
              </span>
            </h1>

            <p className="text-base sm:text-lg text-slate-600 dark:text-slate-400 leading-relaxed font-medium max-w-2xl">
              {blogDescription}
            </p>

            <form action="/blog" method="GET" className="max-w-md relative group">
              <input
                type="text"
                name="q"
                defaultValue={searchQuery}
                placeholder="Rehberlerde ara... (Örn: WhatsApp, Claude, Kiralama)"
                className="w-full pl-12 pr-10 py-3.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800/80 focus:border-indigo-500 focus:ring-4 focus:ring-indigo-500/10 rounded-2xl text-slate-800 dark:text-slate-200 outline-none shadow-sm text-sm font-semibold transition-all"
              />
              <Search className="w-5 h-5 text-slate-400 absolute left-4 top-1/2 -translate-y-1/2" />
              {currentCategorySlug && <input type="hidden" name="category" value={currentCategorySlug} />}
            </form>
          </div>

          <div className="lg:col-span-4 bg-white/60 dark:bg-slate-900/40 border border-slate-200/60 dark:border-slate-800/60 backdrop-blur-md rounded-3xl p-6 shadow-xl space-y-6">
            <div className="flex items-center justify-between border-b border-slate-200/50 dark:border-slate-800/50 pb-4">
              <div className="flex items-center gap-2">
                <TrendingUp className="w-4 h-4 text-pink-500" />
                <span className="text-xs font-black uppercase text-slate-400 tracking-wider">Canlı Sistem Özeti</span>
              </div>
              <span className="h-2 w-2 rounded-full bg-emerald-500 animate-ping" />
            </div>

            <div className="space-y-4">
              <div className="flex justify-between items-center text-xs">
                <span className="font-bold text-slate-500">Ortalama SMS Teslimatı</span>
                <span className="font-extrabold text-emerald-600 bg-emerald-500/10 px-2.5 py-0.5 rounded-lg border border-emerald-500/20">
                  3 – 12 saniye
                </span>
              </div>
              <div className="flex justify-between items-center text-xs">
                <span className="font-bold text-slate-500">Aktif Operatör Ağı</span>
                <span className="font-extrabold text-indigo-600 bg-indigo-500/10 px-2.5 py-0.5 rounded-lg border border-indigo-500/20">
                  150+ Ülke
                </span>
              </div>
              <div className="flex justify-between items-center text-xs">
                <span className="font-bold text-slate-500">Kod Gelmeme İadesi</span>
                <span className="font-extrabold text-slate-700 dark:text-slate-300 flex items-center gap-1">
                  <ShieldCheck className="w-3.5 h-3.5 text-teal-500" /> Otomatik İade
                </span>
              </div>
            </div>

            <div className="pt-2 border-t border-slate-200/50 dark:border-slate-800/50">
              <Link
                href="/services"
                className="w-full py-3 bg-gradient-to-r from-[#4648d4] to-[#712ae2] text-white rounded-2xl text-xs font-bold shadow-lg shadow-indigo-600/15 flex items-center justify-center gap-1.5 transition-all"
              >
                <span>Servis &amp; Fiyatları İncele</span>
                <ArrowUpRight className="w-4 h-4" />
              </Link>
            </div>
          </div>
        </div>

        {/* CATEGORY BAR */}
        <div className="mb-12 overflow-x-auto pb-4 -mx-4 px-4 scrollbar-none">
          <div className="flex items-center gap-2 border-b border-slate-200/50 dark:border-slate-800/50 pb-4 min-w-max">
            <Link
              href="/blog"
              className={`px-5 py-2.5 rounded-full text-xs font-bold transition-all border ${
                !currentCategorySlug
                  ? "bg-slate-900 border-slate-900 dark:bg-white dark:border-white text-white dark:text-slate-950 shadow-md"
                  : "bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400 hover:border-slate-400"
              }`}
            >
              {t("blog_all")}
            </Link>
            {categories.map((cat) => {
              const theme = getCategoryTheme(cat.slug);
              return (
                <Link
                  key={cat.id}
                  href={`/blog?category=${cat.slug}`}
                  className={`px-5 py-2.5 rounded-full text-xs font-bold transition-all border flex items-center gap-1.5 ${
                    currentCategorySlug === cat.slug
                      ? "bg-[#4648d4] border-[#4648d4] text-white shadow-md"
                      : "bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400 hover:border-[#4648d4] hover:text-[#4648d4]"
                  }`}
                >
                  <span className={`h-1.5 w-1.5 rounded-full ${theme.dot}`} />
                  <span>{cat.name}</span>
                </Link>
              );
            })}
          </div>
        </div>

        {posts.length === 0 && (
          <div className="text-center py-24 bg-white/40 dark:bg-slate-900/10 rounded-3xl border border-slate-200/50 dark:border-slate-800/50 max-w-md mx-auto">
            <BookOpen className="w-12 h-12 text-slate-400 mx-auto mb-4" />
            <h2 className="text-lg font-bold text-slate-800 dark:text-white">{t("blog_not_found")}</h2>
            <p className="text-sm text-slate-500 mt-1">Farklı bir anahtar kelimeyle arama yapabilirsiniz.</p>
            <Link href="/blog" className="mt-6 inline-flex text-xs font-extrabold text-indigo-500 hover:underline">
              Tüm Rehberlere Dön
            </Link>
          </div>
        )}

        {/* FEATURED POST */}
        {featuredPost && (
          <div className="mb-16 relative rounded-[32px] overflow-hidden border border-slate-200/60 dark:border-slate-800/80 shadow-2xl group">
            <Link href={`/blog/${featuredPost.slug}`}>
              <div className="relative min-h-[380px] w-full flex flex-col justify-end p-8 sm:p-12 md:p-14">
                <div className="absolute inset-0 -z-20 overflow-hidden">
                  {featuredPost.coverImageUrl ? (
                    <img
                      src={featuredPost.coverImageUrl}
                      alt={featuredPost.title}
                      className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-700 brightness-[0.45]"
                    />
                  ) : (
                    <div className="w-full h-full bg-gradient-to-br from-slate-900 via-indigo-950 to-slate-950" />
                  )}
                </div>
                <div className="absolute inset-0 bg-gradient-to-t from-slate-950 via-slate-950/65 to-transparent -z-10" />

                <div className="max-w-3xl space-y-5">
                  <div className="flex flex-wrap gap-2">
                    {featuredPost.isPillarPage && (
                      <span className="px-3 py-1 bg-emerald-500/20 text-emerald-300 border border-emerald-400/30 text-[10px] font-extrabold uppercase tracking-widest rounded-lg">
                        Kapsamlı Ana Rehber
                      </span>
                    )}
                    {featuredPost.categories.map((cat) => (
                      <span
                        key={cat.id}
                        className="px-3.5 py-1 bg-white/10 backdrop-blur-md text-white border border-white/20 text-[10px] font-extrabold uppercase tracking-widest rounded-lg"
                      >
                        {cat.name}
                      </span>
                    ))}
                  </div>

                  <h2 className="text-2xl sm:text-4xl md:text-5xl font-black text-white leading-[1.12] display-font group-hover:text-indigo-300 transition-colors">
                    {featuredPost.title}
                  </h2>

                  <p className="text-slate-300 text-sm sm:text-base leading-relaxed line-clamp-3 font-medium">
                    {featuredPost.excerpt}
                  </p>

                  <div className="flex flex-wrap items-center gap-6 text-xs text-slate-300 font-bold pt-4 border-t border-white/10">
                    <span className="flex items-center gap-1.5">
                      <Calendar className="w-4 h-4 text-pink-400" />
                      {formatDate(featuredPost.publishedAt)}
                    </span>
                    <span className="flex items-center gap-1.5">
                      <Clock className="w-4 h-4 text-indigo-400" />
                      {featuredPost.readingTimeMins} {t("blog_read_time")}
                    </span>
                    <span className="ml-auto inline-flex items-center gap-1 bg-white/15 hover:bg-white/25 text-white px-4 py-2 rounded-xl text-xs font-bold transition-all">
                      <span>Rehberi Oku</span>
                      <ArrowUpRight className="w-4 h-4" />
                    </span>
                  </div>
                </div>
              </div>
            </Link>
          </div>
        )}

        {/* GRID POSTS */}
        {gridPosts.length > 0 && (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-8 mb-16">
            {gridPosts.map((post) => {
              const theme = getCategoryTheme(post.categories[0]?.slug || "");
              return (
                <article
                  key={post.id}
                  className="group flex flex-col justify-between bg-white dark:bg-slate-900/50 border border-slate-200/70 dark:border-slate-800 hover:border-indigo-500/40 transition-all rounded-[24px] overflow-hidden shadow-sm hover:shadow-xl"
                >
                  <Link href={`/blog/${post.slug}`} className="flex flex-col h-full">
                    <div className="relative aspect-[16/10] overflow-hidden bg-gradient-to-br from-slate-900 via-indigo-950 to-slate-900">
                      {post.coverImageUrl ? (
                        <img
                          src={post.coverImageUrl}
                          alt={post.title}
                          className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
                        />
                      ) : (
                        <div className="w-full h-full flex items-center justify-center text-white/15">
                          <BookOpen className="w-16 h-16" />
                        </div>
                      )}
                      {post.categories[0] && (
                        <span
                          className={`absolute top-4 left-4 px-3 py-1 rounded-lg text-[10px] font-black uppercase tracking-wider backdrop-blur-md bg-slate-950/70 text-white border border-white/15`}
                        >
                          <span className={`inline-block w-1.5 h-1.5 rounded-full mr-1.5 ${theme.dot}`} />
                          {post.categories[0].name}
                        </span>
                      )}
                    </div>

                    <div className="p-6 flex flex-col flex-1 justify-between space-y-4">
                      <div className="space-y-3">
                        <div className="flex items-center gap-3 text-[11px] font-bold text-slate-400">
                          <span>{formatDate(post.publishedAt)}</span>
                          <span>•</span>
                          <span>
                            {post.readingTimeMins} {t("blog_read_time")}
                          </span>
                        </div>
                        <h3 className="text-lg font-black text-slate-900 dark:text-white group-hover:text-[#4648d4] transition-colors leading-snug display-font line-clamp-2">
                          {post.title}
                        </h3>
                        <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed line-clamp-3 font-medium">
                          {post.excerpt}
                        </p>
                      </div>

                      <div className="pt-4 border-t border-slate-100 dark:border-slate-800/80 flex items-center justify-between text-xs font-extrabold text-[#4648d4]">
                        <span>Rehberi İncele</span>
                        <ArrowUpRight className="w-4 h-4 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 transition-transform" />
                      </div>
                    </div>
                  </Link>
                </article>
              );
            })}
          </div>
        )}

        {/* PAGINATION */}
        {totalPages > 1 && (
          <div className="flex items-center justify-center gap-3">
            {currentPage > 1 && (
              <Link
                href={`/blog?page=${currentPage - 1}${currentCategorySlug ? `&category=${currentCategorySlug}` : ""}`}
                className="px-4 py-2.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-xs font-bold flex items-center gap-1 hover:border-[#4648d4]"
              >
                <ChevronLeft className="w-4 h-4" /> Önceki
              </Link>
            )}
            <span className="text-xs font-bold text-slate-500">
              Sayfa {currentPage} / {totalPages}
            </span>
            {currentPage < totalPages && (
              <Link
                href={`/blog?page=${currentPage + 1}${currentCategorySlug ? `&category=${currentCategorySlug}` : ""}`}
                className="px-4 py-2.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-xs font-bold flex items-center gap-1 hover:border-[#4648d4]"
              >
                Sonraki <ChevronRight className="w-4 h-4" />
              </Link>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
