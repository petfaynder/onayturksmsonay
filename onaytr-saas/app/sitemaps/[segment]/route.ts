import { NextRequest, NextResponse } from "next/server";
import prisma from "@/lib/db";
import { buildServiceSeoSlug, getSiteBaseUrl } from "@/lib/seo-utils";
import { ensureInitialBlogsSeeded } from "@/lib/blog-service";

export const dynamic = "force-dynamic";

function escapeXml(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function buildUrlset(
  entries: Array<{ loc: string; lastmod?: string; changefreq?: string; priority?: string }>
): string {
  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${entries
  .map(
    (e) => `  <url>
    <loc>${escapeXml(e.loc)}</loc>${e.lastmod ? `\n    <lastmod>${e.lastmod}</lastmod>` : ""}${
      e.changefreq ? `\n    <changefreq>${e.changefreq}</changefreq>` : ""
    }${e.priority ? `\n    <priority>${e.priority}</priority>` : ""}
  </url>`
  )
  .join("\n")}
</urlset>`;
}

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ segment: string }> }
) {
  const { segment } = await context.params;
  const baseUrl = (await getSiteBaseUrl()).replace(/\/$/, "");
  const today = new Date().toISOString();

  if (segment === "static.xml") {
    const staticPages = [
      { path: "/", priority: "1.0", changefreq: "daily" },
      { path: "/services", priority: "0.9", changefreq: "daily" },
      { path: "/koleksiyon", priority: "0.85", changefreq: "weekly" },
      { path: "/numara-kiralama", priority: "0.9", changefreq: "daily" },
      { path: "/blog", priority: "0.9", changefreq: "daily" },
      { path: "/api-docs", priority: "0.8", changefreq: "weekly" },
      { path: "/help", priority: "0.7", changefreq: "weekly" },
      { path: "/hakkimizda", priority: "0.6", changefreq: "monthly" },
      { path: "/iletisim", priority: "0.6", changefreq: "monthly" },
      { path: "/kvkk", priority: "0.4", changefreq: "yearly" },
      { path: "/gizlilikpolitikasi", priority: "0.4", changefreq: "yearly" },
      { path: "/kullanimkosullari", priority: "0.4", changefreq: "yearly" },
      { path: "/iade-politikasi", priority: "0.4", changefreq: "yearly" },
    ];
    const xml = buildUrlset(
      staticPages.map((p) => ({
        loc: `${baseUrl}${p.path}`,
        lastmod: today,
        changefreq: p.changefreq,
        priority: p.priority,
      }))
    );
    return new NextResponse(xml, {
      headers: { "Content-Type": "application/xml; charset=utf-8" },
    });
  }

  if (segment === "services.xml") {
    const services = await prisma.service
      .findMany({
        where: { isActive: true },
        orderBy: [{ sortOrder: "asc" }],
        take: 3000,
        select: { providerCode: true, slug: true, updatedAt: true, seoDescription: true },
      })
      .catch(() => []);

    const seen = new Set<string>();
    const entries: Array<{ loc: string; lastmod: string; changefreq: string; priority: string }> = [];
    for (const s of services) {
      const slug = buildServiceSeoSlug(s.providerCode, s.slug);
      if (!slug || seen.has(slug)) continue;
      seen.add(slug);
      entries.push({
        loc: `${baseUrl}/${slug}`,
        lastmod: s.updatedAt.toISOString(),
        changefreq: "weekly",
        priority: s.seoDescription ? "0.85" : "0.75",
      });
    }
    return new NextResponse(buildUrlset(entries), {
      headers: { "Content-Type": "application/xml; charset=utf-8" },
    });
  }

  if (segment === "collections.xml") {
    const cols = await prisma.seoCollectionPage
      .findMany({
        where: { isActive: true },
        orderBy: { updatedAt: "desc" },
        select: { slug: true, updatedAt: true },
      })
      .catch(() => []);
    const entries = cols.map((c) => ({
      loc: `${baseUrl}/koleksiyon/${c.slug}`,
      lastmod: c.updatedAt.toISOString(),
      changefreq: "weekly",
      priority: "0.8",
    }));
    return new NextResponse(buildUrlset(entries), {
      headers: { "Content-Type": "application/xml; charset=utf-8" },
    });
  }

  if (segment === "blogs.xml") {
    await ensureInitialBlogsSeeded().catch(() => {});
    const blogs = await prisma.blogPost
      .findMany({
        where: { status: "PUBLISHED" },
        orderBy: { publishedAt: "desc" },
        select: { slug: true, updatedAt: true, isPillarPage: true },
      })
      .catch(() => []);
    const entries = blogs.map((b) => ({
      loc: `${baseUrl}/blog/${b.slug}`,
      lastmod: b.updatedAt.toISOString(),
      changefreq: "weekly",
      priority: b.isPillarPage ? "0.85" : "0.75",
    }));
    return new NextResponse(buildUrlset(entries), {
      headers: { "Content-Type": "application/xml; charset=utf-8" },
    });
  }

  return new NextResponse("Not Found", { status: 404 });
}
