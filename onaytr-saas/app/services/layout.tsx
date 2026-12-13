import type { Metadata } from "next";
import prisma from "@/lib/db";
import { buildServiceSeoSlug, formatServiceDisplayName, getBrandName, getSiteBaseUrl } from "@/lib/seo-utils";

export async function generateMetadata(): Promise<Metadata> {
  const [brandName, baseUrl] = await Promise.all([getBrandName(), getSiteBaseUrl()]);
  const title = `Servisler ve Sanal Numara Fiyat Listesi (150+ Ülke) | ${brandName}`;
  const description =
    "WhatsApp, Telegram, Google, Instagram, ChatGPT ve 1.500+ uygulama için 150+ ülke sanal numara stoklarını ve güncel SMS onay başlangıç fiyatlarını anlık inceleyin.";

  return {
    title: { absolute: title },
    description,
    alternates: { canonical: "/services" },
    openGraph: {
      type: "website",
      url: `${baseUrl.replace(/\/$/, "")}/services`,
      title,
      description,
      siteName: brandName,
    },
  };
}

export default async function ServicesLayout({ children }: { children: React.ReactNode }) {
  const [baseUrl, topServices] = await Promise.all([
    getSiteBaseUrl(),
    prisma.service
      .findMany({
        where: { isActive: true },
        orderBy: { sortOrder: "asc" },
        take: 20,
        select: { providerCode: true, name: true, slug: true },
      })
      .catch(() => []),
  ]);

  const cleanBase = baseUrl.replace(/\/$/, "");
  const jsonLd = {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "BreadcrumbList",
        itemListElement: [
          { "@type": "ListItem", position: 1, name: "Ana Sayfa", item: `${cleanBase}/` },
          { "@type": "ListItem", position: 2, name: "Servisler ve Fiyat Listesi", item: `${cleanBase}/services` },
        ],
      },
      {
        "@type": "ItemList",
        name: "Popüler Sanal Numara & SMS Onay Servisleri",
        itemListElement: topServices.map((svc, idx) => ({
          "@type": "ListItem",
          position: idx + 1,
          name: `${formatServiceDisplayName(svc.name, svc.providerCode)} Sanal Numara & SMS Onay`,
          url: `${cleanBase}/${buildServiceSeoSlug(svc.providerCode, svc.slug)}`,
        })),
      },
    ],
  };

  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }} />
      {children}
    </>
  );
}
