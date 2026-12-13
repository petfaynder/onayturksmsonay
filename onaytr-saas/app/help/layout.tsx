import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Yardım Merkezi & Sıkça Sorulan Sorular",
  description:
    "Sanal numara alma, SMS kodu bekleme süresi, otomatik bakiye iadesi, numara kiralama ve ödeme yöntemleri hakkında sıkça sorulan sorular.",
  alternates: { canonical: "/help" },
};

export default function HelpLayout({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}
