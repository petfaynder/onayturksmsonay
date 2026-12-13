import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Geliştirici & Bayi SMS Onay REST API Dokümantasyonu (v1)",
  description:
    "Yazılım QA test otomasyonları ve bayiler için REST API ile otomatik sanal numara tahsisi, anlık SMS kodu sorgulama, iptal ve bakiye uç noktaları.",
  alternates: { canonical: "/api-docs" },
};

export default function ApiDocsLayout({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}
