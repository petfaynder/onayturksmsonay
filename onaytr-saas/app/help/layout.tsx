import type { Metadata } from "next";
import { getBrandName, getSiteBaseUrl } from "@/lib/seo-utils";

export async function generateMetadata(): Promise<Metadata> {
  const [brandName, baseUrl] = await Promise.all([getBrandName(), getSiteBaseUrl()]);
  const title = `Sıkça Sorulan Sorular & Yardım Merkezi | ${brandName}`;
  const description = `${brandName} sanal numara alma, SMS onay, bakiye iade garantisi, kiralık numara ve ödeme yöntemleri hakkında merak edilen tüm soruların yanıtları.`;

  return {
    title: { absolute: title },
    description,
    alternates: { canonical: "/help" },
    openGraph: {
      type: "website",
      url: `${baseUrl.replace(/\/$/, "")}/help`,
      title,
      description,
      siteName: brandName,
    },
  };
}

export default async function HelpLayout({ children }: { children: React.ReactNode }) {
  const [brandName, baseUrl] = await Promise.all([getBrandName(), getSiteBaseUrl()]);
  const cleanBase = baseUrl.replace(/\/$/, "");

  const jsonLd = {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "BreadcrumbList",
        itemListElement: [
          { "@type": "ListItem", position: 1, name: "Ana Sayfa", item: `${cleanBase}/` },
          { "@type": "ListItem", position: 2, name: "Yardım & SSS", item: `${cleanBase}/help` },
        ],
      },
      {
        "@type": "FAQPage",
        mainEntity: [
          {
            "@type": "Question",
            name: "Sanal numara (SMS onay) sistemi nasıl çalışır?",
            acceptedAnswer: {
              "@type": "Answer",
              text: `${brandName} panelinden istediğiniz uygulamayı ve ülkeyi seçip Numara Al butonuna bastığınızda size özel bir numara tahsis edilir; gelen SMS doğrulama kodunu saniyeler içinde ekranınızdan görebilirsiniz.`,
            },
          },
          {
            "@type": "Question",
            name: "SMS kodu gelmezse ücret iade edilir mi?",
            acceptedAnswer: {
              "@type": "Answer",
              text: "Evet. Doğrulama kodu ulaşmayan siparişleri 3. dakikadan itibaren tek tıkla iptal edebilir veya süre sonunda sistemin otomatik iptal etmesini bekleyebilirsiniz; ödediğiniz tutar kesintisiz olarak bakiyenize iade edilir.",
            },
          },
          {
            "@type": "Question",
            name: "Geliştiriciler için REST API desteğiniz var mı?",
            acceptedAnswer: {
              "@type": "Answer",
              text: "Evet. Geliştirici panelinden API anahtarınızı oluşturarak bakiye sorgulama, numara tahsisi, SMS kontrolü ve webhook bildirimlerini kendi yazılımınıza entegre edebilirsiniz.",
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
