import { NextResponse } from "next/server";
import { getSiteBaseUrl } from "@/lib/seo-utils";

export const dynamic = "force-dynamic";

export async function GET() {
  const baseUrl = (await getSiteBaseUrl()).replace(/\/$/, "");
  const now = new Date().toISOString();
  const segments = ["static.xml", "services.xml", "collections.xml", "blogs.xml"];

  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${segments
  .map(
    (seg) => `  <sitemap>
    <loc>${baseUrl}/sitemaps/${seg}</loc>
    <lastmod>${now}</lastmod>
  </sitemap>`
  )
  .join("\n")}
</sitemapindex>`;

  return new NextResponse(xml, {
    status: 200,
    headers: {
      "Content-Type": "application/xml; charset=utf-8",
      "Cache-Control": "public, s-maxage=1800, stale-while-revalidate=3600",
    },
  });
}
