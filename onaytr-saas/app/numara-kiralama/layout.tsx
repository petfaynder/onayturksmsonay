import type { Metadata } from "next";
import { getBrandName, getSiteBaseUrl } from "@/lib/seo-utils";

export async function generateMetadata(): Promise<Metadata> {
  const [brandName, baseUrl] = await Promise.all([getBrandName(), getSiteBaseUrl()]);
  const title = `Sanal Numara Kiralama (Saatlik, Günlük, Aylık Hat) | ${brandName}`;
  const description =
    "WhatsApp Business, Telegram, Google ve kurumsal hesaplar için süre boyunca sınırsız SMS doğrulama kodu alabileceğiniz özel sanal numara kiralama hizmeti.";

  return {
    title: { absolute: title },
    description,
    alternates: { canonical: "/numara-kiralama" },
    openGraph: {
      type: "website",
      url: `${baseUrl.replace(/\/$/, "")}/numara-kiralama`,
      title,
      description,
      siteName: brandName,
    },
  };
}

export default async function RentMarketingLayout({ children }: { children: React.ReactNode }) {
  const [brandName, baseUrl] = await Promise.all([getBrandName(), getSiteBaseUrl()]);
  const cleanBase = baseUrl.replace(/\/$/, "");

  const jsonLd = {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "BreadcrumbList",
        itemListElement: [
          { "@type": "ListItem", position: 1, name: "Ana Sayfa", item: `${cleanBase}/` },
          { "@type": "ListItem", position: 2, name: "Sanal Numara Kiralama", item: `${cleanBase}/numara-kiralama` },
        ],
      },
      {
        "@type": "Service",
        name: "Süreli Sanal Numara Kiralama Hizmeti",
        serviceType: "Virtual Phone Number Rental",
        provider: { "@type": "Organization", name: brandName, url: cleanBase },
        areaServed: "Worldwide",
        description:
          "4 saatten 1 aya kadar süre boyunca sınırsız doğrulama SMS'i alabilen özel tahsisli kiralık sanal telefon numaraları.",
      },
      {
        "@type": "FAQPage",
        mainEntity: [
          {
            "@type": "Question",
            name: "Numara kiralama ile tek kullanımlık numaranın farkı nedir?",
            acceptedAnswer: {
              "@type": "Answer",
              text: "Tek kullanımlık numaralar yalnızca tek bir doğrulama kodu için geçerlidir. Numara kiralama hizmetinde ise kiraladığınız süre boyunca aynı numaraya sınırsız sayıda SMS doğrulama kodu alabilirsiniz.",
            },
          },
          {
            "@type": "Question",
            name: "Hangi servisler için numara kiralayabilirim?",
            acceptedAnswer: {
              "@type": "Answer",
              text: "WhatsApp, Telegram, Google, Instagram, Discord ve 200'den fazla global platform için günlük, haftalık veya aylık özel hat kiralayabilirsiniz.",
            },
          },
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
