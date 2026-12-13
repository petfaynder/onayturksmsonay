import type { Metadata } from "next";
import ContactClient from "./ContactClient";

export const metadata: Metadata = {
  title: "İletişim & 7/24 Teknik Destek",
  description:
    "Sanal numara, SMS onay, bakiye yükleme ve kurumsal API entegrasyon sorularınız için 7/24 destek ekibimizle iletişime geçin.",
  alternates: { canonical: "/iletisim" },
};

export default function IletisimPage() {
  return <ContactClient />;
}
