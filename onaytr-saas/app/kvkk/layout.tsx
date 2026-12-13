import type { Metadata } from "next";
import { getBrandName, getSiteBaseUrl } from "@/lib/seo-utils";

export async function generateMetadata(): Promise<Metadata> {
  const [brandName, baseUrl] = await Promise.all([getBrandName(), getSiteBaseUrl()]);
  const title = `KVKK Aydınlatma Metni & Veri Güvenliği | ${brandName}`;
  const description = `${brandName} 6698 sayılı Kişisel Verilerin Korunması Kanunu (KVKK) kapsamında veri işleme, saklama ve kullanıcı hakları aydınlatma metni.`;

  return {
    title: { absolute: title },
    description,
    alternates: { canonical: "/kvkk" },
    openGraph: {
      type: "website",
      url: `${baseUrl.replace(/\/$/, "")}/kvkk`,
      title,
      description,
      siteName: brandName,
    },
  };
}

export default async function KvkkLayout({ children }: { children: React.ReactNode }) {
  const baseUrl = (await getSiteBaseUrl()).replace(/\/$/, "");
  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: [
      { "@type": "ListItem", position: 1, name: "Ana Sayfa", item: `${baseUrl}/` },
      { "@type": "ListItem", position: 2, name: "KVKK Aydınlatma Metni", item: `${baseUrl}/kvkk` },
    ],
  };

  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }} />
      {children}
    </>
  );
}
