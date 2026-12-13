import type { Metadata } from "next";
import { notFound, permanentRedirect, redirect } from "next/navigation";
import prisma from "@/lib/db";
import {
  buildServiceSeoSlug,
  formatServiceDisplayName,
  getBrandName,
  getSiteBaseUrl,
  LEGACY_SERVICE_SLUG_TO_CODE,
  parseServiceCodeFromSlug,
} from "@/lib/seo-utils";
import { ensureInitialBlogsSeeded } from "@/lib/blog-service";
import ServiceSeoClient from "./ServiceSeoClient";

export const dynamic = "force-dynamic";

interface PageProps {
  params: Promise<{ serviceSlug: string }>;
}

const DISPLAY_NAMES: Record<string, string> = {
  whatsapp: "WhatsApp",
  telegram: "Telegram",
  google: "Google & Gmail",
  instagram: "Instagram",
  facebook: "Facebook",
  twitter: "Twitter (X)",
  discord: "Discord",
  openai: "ChatGPT & OpenAI",
  tiktok: "TikTok",
  tinder: "Tinder",
  claudeai: "Claude AI",
};

async function resolveServiceForSlug(rawSlug: string) {
  const cleanSlug = decodeURIComponent(rawSlug).trim().toLowerCase();

  // 1. Check explicit 301 redirect table first
  const redir = await prisma.urlRedirect
    .findUnique({ where: { fromPath: `/${cleanSlug}` } })
    .catch(() => null);
  if (redir && redir.isActive && redir.toPath && redir.toPath !== `/${cleanSlug}`) {
    return { redirect: redir };
  }

  // 2. Try exact slug match on Service
  let service = await prisma.service
    .findFirst({ where: { slug: cleanSlug, isActive: true } })
    .catch(() => null);

  // 3. Try legacy map or parsed providerCode
  if (!service) {
    const code = LEGACY_SERVICE_SLUG_TO_CODE[cleanSlug] || parseServiceCodeFromSlug(cleanSlug);
    if (code) {
      service = await prisma.service
        .findFirst({
          where: {
            isActive: true,
            OR: [
              { providerCode: code },
              ...(code === "claudeai" ? [{ providerCode: "claude" }, { name: { contains: "Claude" } }] : []),
            ],
          },
        })
        .catch(() => null);
    }
  }

  // 4. Fallback for the 11 well-known flagship slugs even if DB isn't seeded locally yet
  if (!service && LEGACY_SERVICE_SLUG_TO_CODE[cleanSlug]) {
    const fallbackCode = LEGACY_SERVICE_SLUG_TO_CODE[cleanSlug];
    return {
      service: {
        id: fallbackCode,
        providerCode: fallbackCode,
        name: DISPLAY_NAMES[fallbackCode] || fallbackCode,
        slug: cleanSlug,
        metaTitle: null,
        metaDescription: null,
        seoDescription: null,
        faqJson: null,
      },
      canonicalSlug: cleanSlug,
    };
  }

  if (!service) return null;

  const canonicalSlug = buildServiceSeoSlug(service.providerCode, service.slug);
  return { service, canonicalSlug };
}

function buildDefaultFaqs(serviceName: string) {
  return [
    {
      q: `${serviceName} sanal numara alma işlemi ne kadar sürer?`,
      a: `Ülke seçiminden ${serviceName} doğrulama kodunun ekranınıza düşmesine kadar geçen süre ortalama 5 ile 20 saniye arasındadır.`,
    },
    {
      q: `${serviceName} doğrulama kodu gelmezse bakiyem iade edilir mi?`,
      a: `Evet. SMS kodu ulaşmayan siparişleri 3. dakikadan itibaren tek tıkla iptal edebilir veya süre sonunda sistemin otomatik iptal etmesini bekleyebilirsiniz; ücret kesintisiz olarak bakiyenize iade edilir.`,
    },
    {
      q: `${serviceName} için hangi ülke kodları daha yüksek onay oranına sahiptir?`,
      a: `İngiltere (+44), Hollanda (+31), Almanya (+49) ve Polonya (+48) fiziksel operatör hatları ${serviceName} doğrulamasında en hızlı SMS teslimat oranına sahip ülkeler arasındadır.`,
    },
    {
      q: `Alınan ${serviceName} numarası tek kullanımlık mı yoksa kalıcı mı?`,
      a: `Standart servis sayfasından alınan numaralar tek kullanımlık aktivasyon içindir. Aynı numaraya günler veya haftalar boyunca tekrar SMS almanız gerekiyorsa Numara Kiralama sayfasını kullanabilirsiniz.`,
    },
  ];
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { serviceSlug } = await params;
  const resolved = await resolveServiceForSlug(serviceSlug);
  if (!resolved || "redirect" in resolved) {
    return { title: "Sayfa Bulunamadı" };
  }

  const [brandName, baseUrl] = await Promise.all([getBrandName(), getSiteBaseUrl()]);
  const { service, canonicalSlug } = resolved;
  const displayName = formatServiceDisplayName(service.name, service.providerCode);

  const title =
    service.metaTitle || `${displayName} Sanal Numara Alma & Anlık SMS Onay | ${brandName}`;
  const description =
    service.metaDescription ||
    `Kişisel telefon numaranızı paylaşmadan ${displayName} SMS onay kodu alın. 150+ ülke fiziksel SIM seçeneği, saniyeler içinde teslimat ve kod gelmezse otomatik bakiye iadesi.`;
  const cleanBase = baseUrl.replace(/\/$/, "");

  return {
    title: { absolute: title },
    description,
    alternates: {
      canonical: `/${canonicalSlug}`,
    },
    openGraph: {
      type: "website",
      url: `${cleanBase}/${canonicalSlug}`,
      title,
      description,
      siteName: brandName,
    },
    twitter: {
      card: "summary_large_image",
      title,
      description,
    },
  };
}

export default async function ServiceSeoPage({ params }: PageProps) {
  const { serviceSlug } = await params;
  const resolved = await resolveServiceForSlug(serviceSlug);

  if (!resolved) {
    notFound();
  }

  if ("redirect" in resolved && resolved.redirect) {
    if (resolved.redirect.statusCode === 301 || resolved.redirect.statusCode === 308) {
      permanentRedirect(resolved.redirect.toPath);
    }
    redirect(resolved.redirect.toPath);
  }

  const { service, canonicalSlug } = resolved;
  if (decodeURIComponent(serviceSlug).toLowerCase() !== canonicalSlug.toLowerCase()) {
    permanentRedirect(`/${canonicalSlug}`);
  }

  await ensureInitialBlogsSeeded().catch(() => {});

  const [brandName, baseUrl, relatedBlogs, topServices] = await Promise.all([
    getBrandName(),
    getSiteBaseUrl(),
    prisma.blogPost
      .findMany({
        where: {
          status: "PUBLISHED",
          OR: [
            { relatedServiceCode: service.providerCode },
            { title: { contains: service.name } },
          ],
        },
        orderBy: [{ isPillarPage: "desc" }, { publishedAt: "desc" }],
        take: 3,
        select: { slug: true, title: true, excerpt: true, readingTimeMins: true },
      })
      .catch(() => []),
    prisma.service
      .findMany({
        where: { isActive: true, providerCode: { not: service.providerCode } },
        orderBy: { sortOrder: "asc" },
        take: 8,
        select: { providerCode: true, name: true, slug: true },
      })
      .catch(() => []),
  ]);

  const displayName = formatServiceDisplayName(service.name, service.providerCode);
  const customFaqs = Array.isArray(service.faqJson)
    ? (service.faqJson as Array<{ q: string; a: string }>).filter((f) => f?.q && f?.a)
    : [];
  const faqs = customFaqs.length >= 2 ? customFaqs : buildDefaultFaqs(displayName);
  const cleanBase = baseUrl.replace(/\/$/, "");

  const siblingServices = topServices.map((s) => ({
    slug: buildServiceSeoSlug(s.providerCode, s.slug),
    name: formatServiceDisplayName(s.name, s.providerCode),
  }));

  const jsonLd = {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "BreadcrumbList",
        itemListElement: [
          { "@type": "ListItem", position: 1, name: "Ana Sayfa", item: `${cleanBase}/` },
          { "@type": "ListItem", position: 2, name: "Servisler", item: `${cleanBase}/services` },
          {
            "@type": "ListItem",
            position: 3,
            name: `${displayName} Sanal Numara & SMS Onay`,
            item: `${cleanBase}/${canonicalSlug}`,
          },
        ],
      },
      {
        "@type": "Service",
        name: `${displayName} Sanal Numara & SMS Onay Hizmeti`,
        serviceType: "SMS Verification & Virtual Phone Number",
        provider: {
          "@type": "Organization",
          name: brandName,
          url: cleanBase,
        },
        areaServed: "Worldwide",
        description:
          service.metaDescription ||
          `${displayName} hesabı için 150+ ülke operatöründen anlık SMS doğrulama ve sanal numara tahsis hizmeti.`,
        offers: {
          "@type": "AggregateOffer",
          priceCurrency: "TRY",
          lowPrice: "4.50",
          highPrice: "180.00",
          availability: "https://schema.org/InStock",
        },
      },
      {
        "@type": "FAQPage",
        mainEntity: faqs.map((f) => ({
          "@type": "Question",
          name: f.q,
          acceptedAnswer: {
            "@type": "Answer",
            text: f.a,
          },
        })),
      },
    ],
  };

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
      />
      <ServiceSeoClient
        serviceCode={service.providerCode}
        serviceName={displayName}
        brandName={brandName}
        seoDescriptionHtml={service.seoDescription}
        faqs={faqs}
        relatedBlogs={relatedBlogs}
        siblingServices={siblingServices}
      />
    </>
  );
}
