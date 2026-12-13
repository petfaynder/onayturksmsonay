import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/auth";
import prisma from "@/lib/db";
import { createAuditLog } from "@/lib/audit";
import { invalidateServerCache } from "@/lib/seo-utils";

async function requireAdmin() {
  const session = await auth();
  if (!session?.user?.email) return null;
  const user = await prisma.user.findUnique({
    where: { email: session.user.email },
    select: { id: true, email: true, role: true },
  });
  return user?.role === "ADMIN" ? user : null;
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
    const status = body.status === "PUBLISHED" ? "PUBLISHED" : "DRAFT";
    const post = await prisma.blogPost.update({
      where: { id },
      data: {
        status,
        publishedAt: status === "PUBLISHED" ? new Date() : null,
      },
    });
    await createAuditLog({
      adminId: admin.id,
      adminEmail: admin.email,
      action: "BLOG_POST_STATUS_CHANGED",
      details: `${post.slug} -> ${post.status}`,
    });
    invalidateServerCache("seo:");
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
