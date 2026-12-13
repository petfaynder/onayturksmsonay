import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "KVKK Aydınlatma Metni & Veri Güvenliği",
  description:
    "6698 sayılı Kişisel Verilerin Korunması Kanunu (KVKK) kapsamında veri işleme politikamız, geçici SMS silme standartlarımız ve kullanıcı hakları.",
  alternates: { canonical: "/kvkk" },
};

export default function KvkkLayout({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}
