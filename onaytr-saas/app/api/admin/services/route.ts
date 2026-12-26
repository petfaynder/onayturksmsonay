import { NextResponse } from 'next/server';
import prisma from '@/lib/db';
import { auth } from '@/auth';
import { ECCEngine } from '@/lib/ecc';
import { buildServiceSeoSlug, formatServiceDisplayName, getBrandName, invalidateServerCache, slugifyTr } from '@/lib/seo-utils';
import { extractJsonFromAiText, runAmuraAI } from '@/lib/ai/amura-ai-engine';
import { submitUrlsToIndexNow } from '@/lib/indexnow';

export async function PATCH(req: Request) {
  try {
    const session = await auth();
    const dbUser = await prisma.user.findUnique({ where: { email: session?.user?.email || '' } });
    if (dbUser?.role !== 'ADMIN') return NextResponse.json({ error: 'Unauthorized' }, { status: 403 });

    const body = await req.json();
    const {
      id,
      ids,
      isActive,
      margin5sim,
      marginHerosms,
      sortOrders,
      slug,
      metaTitle,
      metaDescription,
      seoDescription,
      generateAiSeo,
    } = body;

    const parseMargin = (margin: any) => {
      if (margin === undefined) return undefined;
      if (margin === null || margin === '') return null;
      return parseFloat(margin);
    };

    if (Array.isArray(sortOrders)) {
      await prisma.$transaction(
        sortOrders.map((so: any) =>
          prisma.service.update({
            where: { id: so.id },
            data: { sortOrder: parseInt(so.sortOrder) },
          })
        )
      );
    } else if (ids === 'all') {
      await prisma.service.updateMany({
        data: {
          isActive: isActive !== undefined ? isActive : undefined,
          margin5sim: parseMargin(margin5sim),
          marginHerosms: parseMargin(marginHerosms),
        },
      });
    } else if (Array.isArray(ids)) {
      await prisma.service.updateMany({
        where: { id: { in: ids } },
        data: {
          isActive: isActive !== undefined ? isActive : undefined,
          margin5sim: parseMargin(margin5sim),
          marginHerosms: parseMargin(marginHerosms),
        },
      });
    } else if (id) {
      if (generateAiSeo) {
        const svc = await prisma.service.findUnique({ where: { id } });
        if (!svc) return NextResponse.json({ error: 'Servis bulunamadı' }, { status: 404 });
        const brandName = await getBrandName();
        const displayName = formatServiceDisplayName(svc.name, svc.providerCode);
        const seoSlug = buildServiceSeoSlug(svc.providerCode, svc.slug);

        const aiRes = await runAmuraAI({
          playbookKey: 'service_enrich',
          expectJson: true,
          maxTokens: 2400,
          temperature: 0.45,
          userPrompt: `Servis: "${displayName}" (Kod: ${svc.providerCode}, Sayfa URL: /${seoSlug})
Platform: ${brandName}
Bu servis sayfası için 260-380 kelimelik özgün Türkçe SEO rehberi (2 adet <h2>, 1 kısa HTML <table> veya <ul>, HTML niteliklerinde tek tırnak, gövdede <h1> yok) + metaTitle (48-60 kr) + metaDescription (130-156 kr) + 4 adet özgün SSS (faqJson) üret. Toptan sağlayıcı adı (5sim/herosms) veya proxy kelimesi kullanma.
JSON: {"metaTitle":"...","metaDescription":"...","seoDescription":"<h2>...</h2><p>...</p>","faqJson":[{"q":"...","a":"..."}]}`,
        });

        const parsed = extractJsonFromAiText<{
          metaTitle?: string;
          metaDescription?: string;
          seoDescription?: string;
          faqJson?: Array<{ q: string; a: string }>;
        }>(aiRes.text);

        if (!aiRes.ok || !parsed?.seoDescription) {
          return NextResponse.json({ error: aiRes.error || 'AI taslağı oluşturulamadı' }, { status: 500 });
        }

        const cleanHtml = parsed.seoDescription.replace(/<h1(\b[^>]*)>/gi, '<h2$1>').replace(/<\/h1>/gi, '</h2>').trim();
        const nextTitle = (parsed.metaTitle || `${displayName} Sanal Numara Alma & SMS Onay | ${brandName}`).slice(0, 65);
        const nextDesc = (
          parsed.metaDescription ||
          `${displayName} hesabı için anında tek kullanımlık sanal numara alın. 150+ ülke seçeneği, saniyeler içinde SMS kodu ve kod gelmezse otomatik bakiye iadesi.`
        ).slice(0, 165);

        const updated = await prisma.service.update({
          where: { id },
          data: {
            slug: svc.slug || seoSlug,
            metaTitle: nextTitle,
            metaDescription: nextDesc,
            seoDescription: cleanHtml,
            ...(Array.isArray(parsed.faqJson) && parsed.faqJson.length > 0
              ? { faqJson: parsed.faqJson as unknown as object }
              : {}),
          },
        });
        invalidateServerCache('seo:');
        submitUrlsToIndexNow([`/${updated.slug || seoSlug}`]).catch(() => {});
        return NextResponse.json({
          success: true,
          service: updated,
          modelUsed: aiRes.modelUsed,
        });
      }

      const updatePayload: Record<string, any> = {
        isActive: isActive !== undefined ? isActive : undefined,
        margin5sim: parseMargin(margin5sim),
        marginHerosms: parseMargin(marginHerosms),
      };

      if (slug !== undefined) {
        const cleanSlug = typeof slug === 'string' && slug.trim() ? slugifyTr(slug.trim()).slice(0, 155) : null;
        updatePayload.slug = cleanSlug;
      }
      if (metaTitle !== undefined) {
        updatePayload.metaTitle = typeof metaTitle === 'string' && metaTitle.trim() ? metaTitle.trim().slice(0, 185) : null;
      }
      if (metaDescription !== undefined) {
        updatePayload.metaDescription =
          typeof metaDescription === 'string' && metaDescription.trim() ? metaDescription.trim().slice(0, 310) : null;
      }
      if (seoDescription !== undefined) {
        updatePayload.seoDescription =
          typeof seoDescription === 'string' && seoDescription.trim() ? seoDescription.trim() : null;
      }

      const updated = await prisma.service.update({
        where: { id },
        data: updatePayload,
      });
      if (slug !== undefined || metaTitle !== undefined || metaDescription !== undefined || seoDescription !== undefined) {
        invalidateServerCache('seo:');
        const seoSlug = buildServiceSeoSlug(updated.providerCode, updated.slug);
        submitUrlsToIndexNow([`/${seoSlug}`]).catch(() => {});
      }
    }

    ECCEngine.invalidateAllPricingCaches();
    return NextResponse.json({ success: true });
  } catch (e: any) {
    return NextResponse.json({ error: 'Failed', details: e.message }, { status: 500 });
  }
}
