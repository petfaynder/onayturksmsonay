import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/auth";
import prisma from "@/lib/db";
import { createAuditLog } from "@/lib/audit";
import { invalidateServerCache, slugifyTr } from "@/lib/seo-utils";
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

export async function GET(
  _request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const admin = await requireAdmin();
  if (!admin) return NextResponse.json({ error: "Yetkisiz erişim." }, { status: 403 });

  const { id } = await context.params;
  const post = await prisma.blogPost.findUnique({ where: { id } });
  if (!post) return NextResponse.json({ error: "Yazı bulunamadı." }, { status: 404 });
  return NextResponse.json({ ok: true, post });
}

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const admin = await requireAdmin();
  if (!admin) return NextResponse.json({ error: "Yetkisiz erişim." }, { status: 403 });

  const { id } = await context.params;
  try {
    const body = await request.json();
    const existing = await prisma.blogPost.findUnique({ where: { id } });
    if (!existing) return NextResponse.json({ error: "Yazı bulunamadı." }, { status: 404 });

    const data: Record<string, unknown> = {};

    if (typeof body.status === "string" && ["PUBLISHED", "DRAFT", "IN_REVIEW", "ARCHIVED"].includes(body.status)) {
      data.status = body.status;
      data.publishedAt = body.status === "PUBLISHED" ? existing.publishedAt || new Date() : null;
    }

    if (typeof body.title === "string" && body.title.trim()) {
      data.title = body.title.trim().slice(0, 215);
    }
    if (typeof body.slug === "string" && body.slug.trim()) {
      const cleanSlug = slugifyTr(body.slug.trim()).slice(0, 175);
      if (cleanSlug && cleanSlug !== existing.slug) {
        const collision = await prisma.blogPost.findUnique({ where: { slug: cleanSlug } });
        if (!collision || collision.id === id) {
          data.slug = cleanSlug;
        }
      }
    }
    if (typeof body.blogCategoryId === "string" && body.blogCategoryId.trim()) {
      data.blogCategoryId = body.blogCategoryId.trim();
    }
    if (body.coverImageUrl !== undefined) {
      data.coverImageUrl = typeof body.coverImageUrl === "string" && body.coverImageUrl.trim() ? body.coverImageUrl.trim() : null;
    }
    if (typeof body.focusKeyword === "string") {
      data.focusKeyword = body.focusKeyword.trim().slice(0, 118) || null;
    }
    if (typeof body.metaTitle === "string") {
      data.metaTitle = body.metaTitle.trim().slice(0, 185) || null;
    }
    if (typeof body.metaDescription === "string") {
      data.metaDescription = body.metaDescription.trim().slice(0, 310) || null;
    }
    if (typeof body.excerpt === "string" && body.excerpt.trim()) {
      data.excerpt = body.excerpt.trim().slice(0, 600);
    }
    if (typeof body.contentHtml === "string" && body.contentHtml.trim()) {
      const cleanHtml = body.contentHtml
        .replace(/<h1(\b[^>]*)>/gi, "<h2$1>")
        .replace(/<\/h1>/gi, "</h2>");
      data.contentHtml = cleanHtml;
      const wc = cleanHtml.replace(/<[^>]+>/g, " ").trim().split(/\s+/).filter(Boolean).length;
      data.readingTimeMins = Math.max(3, Math.round(wc / 200));
    }
    if (typeof body.embeddedServices === "string") {
      const codes = body.embeddedServices
        .split(",")
        .map((s: string) => s.trim().toLowerCase())
        .filter(Boolean);
      data.embeddedServicesJson = codes;
      if (codes[0]) data.relatedServiceCode = codes[0];
    }
    if (typeof body.isPillarPage === "boolean") {
      data.isPillarPage = body.isPillarPage;
    }

    const post = await prisma.blogPost.update({
      where: { id },
      data,
    });

    await createAuditLog({
      adminId: admin.id,
      adminEmail: admin.email,
      action: "BLOG_POST_UPDATED",
      details: `${post.slug} (${post.status})`,
    });
    invalidateServerCache("seo:");
    if (post.status === "PUBLISHED") {
      submitUrlsToIndexNow([`/blog/${post.slug}`, "/blog"]).catch(() => {});
    }
    return NextResponse.json({ ok: true, post });
  } catch {
    return NextResponse.json({ error: "Blog yazısı güncellenemedi." }, { status: 400 });
  }
}

export async function DELETE(
  _request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const admin = await requireAdmin();
  if (!admin) return NextResponse.json({ error: "Yetkisiz erişim." }, { status: 403 });

  const { id } = await context.params;
  try {
    const deleted = await prisma.blogPost.delete({ where: { id } });
    await createAuditLog({
      adminId: admin.id,
      adminEmail: admin.email,
      action: "BLOG_POST_DELETED",
      details: `Silindi: ${deleted.slug}`,
    });
    invalidateServerCache("seo:");
    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json({ error: "Blog yazısı silinemedi." }, { status: 400 });
  }
}
