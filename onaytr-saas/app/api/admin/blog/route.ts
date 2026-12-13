import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/auth";
import prisma from "@/lib/db";
import { createAuditLog } from "@/lib/audit";
import { getBrandName, invalidateServerCache, slugifyTr } from "@/lib/seo-utils";
import { submitUrlsToIndexNow } from "@/lib/indexnow";

async function requireAdmin() {
  const session = await auth();
  if (!session?.user?.email) return null;
  const user = await prisma.user.findUnique({
    where: { email: session.user.email },
    select: { id: true, email: true, role: true },
  });
  return user?.role === "ADMIN" ? user : null;
}

export async function POST(request: NextRequest) {
  const admin = await requireAdmin();
  if (!admin) return NextResponse.json({ error: "Yetkisiz erişim." }, { status: 403 });

  try {
    const body = (await request.json()) as Record<string, unknown>;
    const title = String(body.title || "").trim();
    const excerpt = String(body.excerpt || "").trim();
    const contentHtml = String(body.contentHtml || "").trim();
    const blogCategoryId = String(body.blogCategoryId || "").trim();
    const coverImageUrl = typeof body.coverImageUrl === "string" ? body.coverImageUrl.trim() : "";
    const focusKeyword = typeof body.focusKeyword === "string" ? body.focusKeyword.trim() : "";
    const metaTitle = typeof body.metaTitle === "string" ? body.metaTitle.trim() : "";
    const metaDescription = typeof body.metaDescription === "string" ? body.metaDescription.trim() : "";
    const embeddedServices = typeof body.embeddedServices === "string" ? body.embeddedServices : "";
    const isPillarPage = Boolean(body.isPillarPage);
    const publishNow = body.publishNow !== false;

    if (title.length < 5 || excerpt.length < 10 || contentHtml.length < 30 || !blogCategoryId) {
      return NextResponse.json({ error: "Lütfen başlık, özet, kategori ve içeriği eksiksiz doldurun." }, { status: 400 });
    }

    const brandName = await getBrandName();
    let author = await prisma.author.findFirst();
    if (!author) {
      author = await prisma.author.create({
        data: {
          name: `${brandName} Dijital Güvenlik Editörü`,
          slug: "dijital-guvenlik-editoru",
          jobTitle: "Siber Güvenlik & Telekomünikasyon Doğrulama Uzmanı",
        },
      });
    }

    const baseSlug = slugifyTr(title).slice(0, 160) || `rehber-${Date.now()}`;
    const exists = await prisma.blogPost.findUnique({ where: { slug: baseSlug } });
    const slug = exists ? `${baseSlug}-${Date.now().toString().slice(-4)}` : baseSlug;

    const wordCount = contentHtml.replace(/<[^>]+>/g, " ").trim().split(/\s+/).length;
    const readingTimeMins = Math.max(2, Math.round(wordCount / 180));
    const serviceCodes = embeddedServices
      ? embeddedServices
          .split(",")
          .map((s) => s.trim().toLowerCase())
          .filter(Boolean)
      : [];

    let seoScore = 65;
    if (wordCount >= 600) seoScore += 10;
    if (contentHtml.includes("<h2")) seoScore += 10;
    if (contentHtml.includes("<table")) seoScore += 8;
    if (serviceCodes.length > 0 || contentHtml.includes("[service:")) seoScore += 7;

    const post = await prisma.blogPost.create({
      data: {
        title,
        slug,
        excerpt,
        contentHtml,
        blogCategoryId,
        authorId: author.id,
        coverImageUrl: coverImageUrl || null,
        focusKeyword: focusKeyword || null,
        metaTitle: metaTitle || `${title.slice(0, 52)} | ${brandName}`,
        metaDescription: metaDescription || excerpt.slice(0, 155),
        embeddedServicesJson: serviceCodes,
        relatedServiceCode: serviceCodes[0] || null,
        isPillarPage,
        readingTimeMins,
        seoScore: Math.min(100, seoScore),
        status: publishNow ? "PUBLISHED" : "DRAFT",
        publishedAt: publishNow ? new Date() : null,
      },
    });

    await createAuditLog({
      adminId: admin.id,
      adminEmail: admin.email,
      action: "BLOG_POST_CREATED",
      details: `Blog yayınlandı: /blog/${post.slug} (${post.seoScore}/100)`,
    });

    if (post.status === "PUBLISHED") {
      await submitUrlsToIndexNow([`/blog/${post.slug}`, "/blog", "/sitemap.xml"]).catch(() => {});
    }

    invalidateServerCache("seo:");
    return NextResponse.json({ ok: true, post });
  } catch (error) {
    console.error("[ADMIN_BLOG_POST_ERROR]", error);
    return NextResponse.json({ error: "Blog yazısı oluşturulamadı." }, { status: 500 });
  }
}
