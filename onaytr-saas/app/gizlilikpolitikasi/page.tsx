import type { Metadata } from "next";
import PrivacyClient from "./PrivacyClient";

export const metadata: Metadata = {
  title: "Gizlilik ve Çerez Politikası",
  description:
    "Sanal numara ve SMS onay işlemlerinizde uçtan uca veri güvenliği, geçici SMS silme politikamız ve çerez kullanım esasları.",
  alternates: { canonical: "/gizlilikpolitikasi" },
};

export default function GizlilikPolitikasiPage() {
  return <PrivacyClient />;
}
