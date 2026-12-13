import type { Metadata } from "next";
import RefundClient from "./RefundClient";

export const metadata: Metadata = {
  title: "İade Politikası & SMS Kod Gelmeme Bakiye Güvencesi",
  description:
    "SMS doğrulama kodu ulaşmayan siparişlerde kesintisiz otomatik bakiye iade garantisi ve mesafeli hizmet şartları.",
  alternates: { canonical: "/iade-politikasi" },
};

export default function IadePolitikasiPage() {
  return <RefundClient />;
}
