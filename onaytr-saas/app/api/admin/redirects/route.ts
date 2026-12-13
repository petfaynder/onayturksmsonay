import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/auth";
import prisma from "@/lib/db";
import { createAuditLog } from "@/lib/audit";
import { invalidateServerCache } from "@/lib/seo-utils";

export async function POST(req: NextRequest) {
  const session = await auth();
  if (!session?.user?.email) return NextResponse.json({ error: "Yetkisiz" }, { status: 403 });
  const admin = await prisma.user.findUnique({ where: { email: session.user.email }, select: { id: true, email: true, role: true } });
  if (!admin || admin.role !== "ADMIN") return NextResponse.json({ error: "Yetkisiz" }, { status: 403 });

  try {
    const body = await req.json();
    const fromPath = String(body.fromPath || "").trim();
    const toPath = String(body.toPath || "").trim();
    const statusCode = Number(body.statusCode) === 302 ? 302 : 301;

    if (!fromPath.startsWith("/") || !toPath.startsWith("/") || fromPath === toPath) {
      return NextResponse.json({ error: "Geçerli ve birbirinden farklı kaynak/hedef URL girin (/eski -> /yeni)." }, { status: 400 });
    }

    const created = await prisma.urlRedirect.upsert({
      where: { fromPath },
      create: { fromPath, toPath, statusCode, isActive: true },
      update: { toPath, statusCode, isActive: true },
    });

    await prisma.notFoundLog.updateMany({ where: { path: fromPath }, data: { resolved: true } }).catch(() => {});
    await createAuditLog({
      adminId: admin.id,
      adminEmail: admin.email,
      action: "URL_REDIRECT_UPSERT",
      details: `${fromPath} -> ${toPath} (${statusCode})`,
    });

    invalidateServerCache("seo:url-redirects-map");
    return NextResponse.json({ ok: true, redirect: created });
  } catch (err) {
    return NextResponse.json({ error: err instanceof Error ? err.message : "Yönlendirme eklenemedi." }, { status: 500 });
  }
}
