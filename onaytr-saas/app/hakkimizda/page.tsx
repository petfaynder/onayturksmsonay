import type { Metadata } from "next";
import AboutClient from "./AboutClient";

export const metadata: Metadata = {
  title: "Hakkımızda — Kurumsal Sanal Numara & SMS Doğrulama Altyapısı",
  description:
    "150+ ülke operatörü ve 1.500+ dijital platform için KVKK uyumlu sanal numara, numara kiralama ve anlık SMS onay altyapımızı tanıyın.",
  alternates: { canonical: "/hakkimizda" },
};

export default function HakkimizdaPage() {
  return <AboutClient />;
}
