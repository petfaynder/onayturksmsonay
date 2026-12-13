import { NextRequest, NextResponse } from "next/server";
import prisma from "@/lib/db";

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as { path?: string; referrer?: string };
    const rawPath = String(body.path || "").split("?")[0].trim();
    if (!rawPath || !rawPath.startsWith("/") || rawPath.length > 240) {
      return NextResponse.json({ ok: false }, { status: 400 });
    }

    const redirect = await prisma.urlRedirect
      .findUnique({ where: { fromPath: rawPath } })
      .catch(() => null);
    if (redirect && redirect.isActive) {
      await prisma.urlRedirect
        .update({ where: { id: redirect.id }, data: { hitCount: { increment: 1 } } })
        .catch(() => {});
      return NextResponse.json({ ok: true, redirectTo: redirect.toPath, statusCode: redirect.statusCode });
    }

    const ref = body.referrer ? String(body.referrer).slice(0, 480) : null;
    const safePath = rawPath.slice(0, 190);
    await prisma.notFoundLog
      .upsert({
        where: { path: safePath },
        create: {
          path: safePath,
          lastRef: ref,
          hitCount: 1,
        },
        update: {
          hitCount: { increment: 1 },
          lastHitAt: new Date(),
          ...(ref ? { lastRef: ref } : {}),
        },
      })
      .catch(() => {});

    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json({ ok: false }, { status: 500 });
  }
}
