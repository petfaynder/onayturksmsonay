import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/auth";
import prisma from "@/lib/db";
import { getBrandName } from "@/lib/seo-utils";
import { extractJsonFromAiText, runAmuraAI } from "@/lib/ai/amura-ai-engine";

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
    const body = await request.json();
    const keyword = String(body.focusKeyword || "").trim();
    const categoryName = String(body.categoryName || "SMS Onay Rehberleri").trim();
    if (keyword.length < 3) {
      return NextResponse.json({ error: "Lütfen bir odak anahtar kelime girin." }, { status: 400 });
    }

    const brandName = await getBrandName();
    const aiRes = await runAmuraAI({
      playbookKey: "shoppable_guide_blog",
      clusterName: categoryName,
      expectJson: true,
      temperature: 0.45,
      maxTokens: 4200,
      userPrompt: `Marka: ${brandName}
Odak Anahtar Kelime: "${keyword}"
Kategori: "${categoryName}"

${brandName} SMS onay ve sanal numara rehber standartlarında (ilk 60 kelimede net uzman yanıtı TL;DR, en az 1 HTML <table> ülke/operatör karşılaştırma tablosu, 4-5 adet H2 başlığı, uygun bir yerde [service:whatsapp] veya ilgili servis kartı etiketi ve 4 adet SSS) özgün 900+ kelimelik rehber makale taslağı oluştur. Proxy veya toptan sağlayıcı (5sim/herosms) adı ASLA kullanma. HTML niteliklerinde tek tırnak kullan.

SADECE şu JSON formatında yanıt ver:
{
  "title": "...",
  "excerpt": "...",
  "contentHtml": "<p><strong>Kısa Uzman Yanıtı:</strong> ...</p><h2>...</h2><table>...</table>",
  "faqJson": [{"q": "...", "a": "..."}]
}`,
    });

    if (!aiRes.ok) {
      return NextResponse.json(
        { error: aiRes.error || "LiteLLM yapay zeka bağlantısı sağlanamadı." },
        { status: 400 }
      );
    }

    const draft = extractJsonFromAiText<{
      title: string;
      excerpt: string;
      contentHtml: string;
      faqJson?: Array<{ q: string; a: string }>;
    }>(aiRes.text);

    if (!draft || !draft.title || !draft.contentHtml) {
      throw new Error("Yapay zeka taslağı geçerli JSON formatında ayrıştırılamadı.");
    }

    return NextResponse.json({
      ok: true,
      modelUsed: aiRes.modelUsed,
      draft,
    });
  } catch (error) {
    console.error("[AI_BLOG_DRAFT_ERROR]", error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Taslak üretilemedi." },
      { status: 500 }
    );
  }
}
