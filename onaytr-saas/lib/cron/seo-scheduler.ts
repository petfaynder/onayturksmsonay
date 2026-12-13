import cron from "node-cron";
import {
  runDailySeoShift,
  runMonthlySeoShift,
  runWeeklySeoGeoShift,
} from "@/lib/seo/seo-autopilot-engine";
import { runAutonomousSeoSentinel } from "@/lib/seo/seo-autonomous-agent";
import { ensureDefaultGovernanceSeeded } from "@/lib/ai/amura-governance";
import { ensureInitialBlogsSeeded } from "@/lib/blog-service";

let started = false;

export function startAutonomousSeoCron() {
  if (started) return;
  started = true;

  // Sunucu ayağa kalktıktan 20 sn sonra governance + başlangıç blog tohumlarını doğrula
  setTimeout(async () => {
    try {
      await ensureDefaultGovernanceSeeded();
      await ensureInitialBlogsSeeded();
      console.log("[seo-cron] Governance ve başlangıç blog tohumları hazır.");
    } catch (err) {
      console.error("[seo-cron] Başlangıç tohum kontrolü hatası:", err);
    }
  }, 20_000);

  // 1) 4 saatte bir Canlı Öz-Doğrulama & Google SEO Araştırma Bekçisi
  cron.schedule("15 */4 * * *", async () => {
    try {
      console.log("[seo-cron] seo_sentinel başlatılıyor...");
      await runAutonomousSeoSentinel();
    } catch (err) {
      console.error("[seo-cron] seo_sentinel hatası:", err);
    }
  });

  // 2) Her gece 03:30 — Gece SEO Vardiyası (GSC, DataForSEO, Teknik Audit, Meta CTR, Servis Zenginleştirme, Günlük Blog)
  cron.schedule("30 3 * * *", async () => {
    try {
      console.log("[seo-cron] seo_daily gece vardiyası başlatılıyor...");
      await runDailySeoShift();
    } catch (err) {
      console.error("[seo-cron] seo_daily hatası:", err);
    }
  });

  // 3) Her Pazar 04:45 — Haftalık Büyüme, GEO & 3 Sağlayıcılı Yapay Zeka Konseyi
  cron.schedule("45 4 * * 0", async () => {
    try {
      console.log("[seo-cron] seo_weekly konsey vardiyası başlatılıyor...");
      await runWeeklySeoGeoShift();
    } catch (err) {
      console.error("[seo-cron] seo_weekly hatası:", err);
    }
  });

  // 4) Her ayın 1'i 05:30 — Aylık Büyük Kurul & Otomatik PDF / Teknik Raporlar
  cron.schedule("30 5 1 * *", async () => {
    try {
      console.log("[seo-cron] seo_monthly rapor vardiyası başlatılıyor...");
      await runMonthlySeoShift();
    } catch (err) {
      console.error("[seo-cron] seo_monthly hatası:", err);
    }
  });

  console.log("[seo-cron] Otonom SEO & GEO vardiya zamanlayıcısı aktif (Sentinel 4s, Gece 03:30, Konsey Pazar 04:45, Aylık 1'i 05:30).");
}
