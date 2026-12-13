import { ImageResponse } from "next/og";

export const alt = "OnayTR - Sanal Numara & Anlık SMS Onay Platformu";
export const size = {
  width: 1200,
  height: 630,
};
export const contentType = "image/png";

export default function OpenGraphImage() {
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          padding: "64px 72px",
          background: "linear-gradient(135deg, #0B1C30 0%, #152244 52%, #2B1E66 100%)",
          color: "#ffffff",
          fontFamily: "sans-serif",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
          <div style={{ display: "flex", alignItems: "center", gap: "16px" }}>
            <div
              style={{
                width: "56px",
                height: "56px",
                borderRadius: "16px",
                background: "linear-gradient(135deg, #4648d4, #712ae2)",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                fontSize: "30px",
                fontWeight: 900,
                color: "#ffffff",
              }}
            >
              O
            </div>
            <span style={{ fontSize: "34px", fontWeight: 900, letterSpacing: "-0.02em" }}>OnayTR</span>
          </div>
          <div
            style={{
              display: "flex",
              alignItems: "center",
              padding: "10px 20px",
              borderRadius: "999px",
              background: "rgba(16, 185, 129, 0.18)",
              border: "1px solid rgba(52, 211, 153, 0.4)",
              color: "#6EE7B7",
              fontSize: "18px",
              fontWeight: 700,
            }}
          >
            150+ Ülke • Anlık Kod • Otomatik İade Garantisi
          </div>
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: "18px", maxWidth: "960px" }}>
          <div
            style={{
              fontSize: "62px",
              fontWeight: 900,
              lineHeight: 1.12,
              letterSpacing: "-0.03em",
            }}
          >
            Sanal Numara &amp; Anlık SMS Onay Platformu
          </div>
          <div
            style={{
              fontSize: "26px",
              lineHeight: 1.45,
              color: "#CBD5E1",
              fontWeight: 500,
            }}
          >
            WhatsApp, Telegram, Google, ChatGPT, Claude ve 1.500+ dijital platform için saniyeler içinde tek kullanımlık ve kiralık fiziksel SIM doğrulama altyapısı.
          </div>
        </div>

        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            borderTop: "1px solid rgba(255,255,255,0.14)",
            paddingTop: "24px",
            fontSize: "20px",
            color: "#94A3B8",
          }}
        >
          <span>KVKK Uyumlu Kişisel Veri Gizliliği</span>
          <span style={{ color: "#A5B4FC", fontWeight: 700 }}>7/24 Tam Otomatik Teslimat &amp; REST API</span>
        </div>
      </div>
    ),
    {
      ...size,
    }
  );
}
