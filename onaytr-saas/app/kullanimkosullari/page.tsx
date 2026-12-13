import type { Metadata } from "next";
import TermsClient from "./TermsClient";

export const metadata: Metadata = {
  title: "Kullanım Koşulları ve Üyelik Sözleşmesi",
  description:
    "Sanal numara tahsisi, numara kiralama, API otomasyon kuralları ve platform kullanım koşulları sözleşmesi.",
  alternates: { canonical: "/kullanimkosullari" },
};

export default function KullanimKosullariPage() {
  return <TermsClient />;
}
