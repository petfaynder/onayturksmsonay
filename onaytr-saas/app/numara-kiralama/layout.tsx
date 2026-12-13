import type { Metadata } from "next";
import { getSiteBaseUrl } from "@/lib/seo-utils";

export const metadata: Metadata = {
  title: "Süreli Sanal Numara Kiralama — Saatlik, Günlük, Haftalık & Aylık Hat",
  description:
    "İngiltere (+44), Hollanda (+31), Almanya (+49) ve 50+ ülkeden size özel sanal numara kiralayın. Kiralama süresince sınırsız doğrulama SMS'i alın.",
  alternates: { canonical: "/numara-kiralama" },
};

export default async function NumaraKiralamaLayout({ children }: { children: React.ReactNode }) {
  const baseUrl = (await getSiteBaseUrl()).replace(/\/$/, "");
  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: [
      { "@type": "ListItem", position: 1, name: "Ana Sayfa", item: `${baseUrl}/` },
      { "@type": "ListItem", position: 2, name: "Sanal Numara Kiralama", item: `${baseUrl}/numara-kiralama` },
    ],
  };

  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }} />
      {children}
    </>
  );
}
