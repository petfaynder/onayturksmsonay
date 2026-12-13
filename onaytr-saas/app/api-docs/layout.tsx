import type { Metadata } from "next";
import { getBrandName, getSiteBaseUrl } from "@/lib/seo-utils";

export async function generateMetadata(): Promise<Metadata> {
  const [brandName, baseUrl] = await Promise.all([getBrandName(), getSiteBaseUrl()]);
  const title = `Geliştirici & Bayi SMS Onay REST API Dokümantasyonu | ${brandName}`;
  const description = `${brandName} JSON REST API ve gerçek zamanlı Webhook altyapısı ile kendi yazılımlarınıza, QA test otomasyonlarınıza ve bayi panellerinize anlık sanal numara entegre edin.`;

  return {
    title: { absolute: title },
    description,
    alternates: { canonical: "/api-docs" },
    openGraph: {
      type: "article",
      url: `${baseUrl.replace(/\/$/, "")}/api-docs`,
      title,
      description,
      siteName: brandName,
    },
  };
}

export default async function ApiDocsLayout({ children }: { children: React.ReactNode }) {
  const baseUrl = (await getSiteBaseUrl()).replace(/\/$/, "");
  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: [
      { "@type": "ListItem", position: 1, name: "Ana Sayfa", item: `${baseUrl}/` },
      { "@type": "ListItem", position: 2, name: "REST API Dokümantasyonu", item: `${baseUrl}/api-docs` },
    ],
  };

  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }} />
      {children}
    </>
  );
}
