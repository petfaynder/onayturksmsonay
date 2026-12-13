import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/auth";
import prisma from "@/lib/db";
import { transcribeTurkishVoice } from "@/lib/ai/litellm-client";

export async function POST(request: NextRequest) {
  const session = await auth();
  if (!session?.user?.email) {
    return NextResponse.json({ error: "Yetkisiz erişim." }, { status: 403 });
  }
  const user = await prisma.user.findUnique({ where: { email: session.user.email }, select: { role: true } });
  if (user?.role !== "ADMIN") {
    return NextResponse.json({ error: "Yetkisiz erişim." }, { status: 403 });
  }

  try {
    const formData = await request.formData();
    const file = formData.get("audio");
    if (!(file instanceof Blob)) {
      return NextResponse.json({ error: "Ses dosyası bulunamadı." }, { status: 400 });
    }
    const res = await transcribeTurkishVoice(file, "rule-voice.webm");
    if (!res.ok) {
      return NextResponse.json({ error: res.error || "Ses çözümlenemedi." }, { status: 400 });
    }
    return NextResponse.json({ ok: true, text: res.text });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Ses işleme hatası." },
      { status: 500 }
    );
  }
}
