import type { Metadata } from "next";
import { getSiteBaseUrl } from "@/lib/seo-utils";

export const metadata: Metadata = {
  title: "Tüm SMS Onay Servisleri & Sanal Numara Fiyat Listesi",
  description:
    "WhatsApp, Telegram, Google, Instagram, ChatGPT, Claude ve 1.500+ servis için 150+ ülkede anlık sanal numara stok ve fiyat listesini karşılaştırın.",
  alternates: { canonical: "/services" },
};

export default async function ServicesLayout({ children }: { children: React.ReactNode }) {
  const baseUrl = (await getSiteBaseUrl()).replace(/\/$/, "");
  const jsonLd = {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "BreadcrumbList",
        itemListElement: [
          { "@type": "ListItem", position: 1, name: "Ana Sayfa", item: `${baseUrl}/` },
          { "@type": "ListItem", position: 2, name: "Servisler & Fiyatlar", item: `${baseUrl}/services` },
        ],
      },
      {
        "@type": "ItemList",
        name: "Popüler Sanal Numara & SMS Onay Servisleri",
        itemListElement: [
          { "@type": "ListItem", position: 1, name: "WhatsApp Sanal Numara Alma", url: `${baseUrl}/whatsapp-numara-alma` },
          { "@type": "ListItem", position: 2, name: "Telegram Sanal Numara Alma", url: `${baseUrl}/telegram-numara-alma` },
          { "@type": "ListItem", position: 3, name: "Google & Gmail SMS Onay", url: `${baseUrl}/google-numara-alma` },
          { "@type": "ListItem", position: 4, name: "ChatGPT & OpenAI SMS Onay", url: `${baseUrl}/openai-numara-alma` },
          { "@type": "ListItem", position: 5, name: "Claude AI SMS Onay", url: `${baseUrl}/claude-sms-onay` },
          { "@type": "ListItem", position: 6, name: "Instagram Sanal Numara Alma", url: `${baseUrl}/instagram-numara-alma` },
        ],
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
