"use client";

import { useState, useEffect, useMemo } from "react";
import Link from "next/link";
import { useLanguage } from "@/components/LanguageProvider";
import { useSession } from "next-auth/react";
import { getCountryFlagCode } from "@/lib/utils/icons";
import {
  ShieldCheck,
  Cpu,
  Smartphone,
  ArrowRight,
  Loader2,
  Award,
  ChevronRight,
  BookOpen,
} from "lucide-react";

const countryNamesMap: Record<string, Record<string, string>> = {
  tr: {
    usa: "Amerika Birleşik Devletleri",
    canada: "Kanada",
    russia: "Rusya",
    kazakhstan: "Kazakistan",
    egypt: "Mısır",
    southafrica: "Güney Afrika",
    greece: "Yunanistan",
    netherlands: "Hollanda",
    belgium: "Belçika",
    france: "Fransa",
    spain: "İspanya",
    hungary: "Macaristan",
    italy: "İtalya",
    romania: "Romanya",
    switzerland: "İsviçre",
    austria: "Avusturya",
    england: "İngiltere",
    unitedkingdom: "Birleşik Krallık",
    denmark: "Danimarka",
    sweden: "İsveç",
    norway: "Norveç",
    poland: "Polonya",
    germany: "Almanya",
    turkey: "Türkiye",
    india: "Hindistan",
    azerbaijan: "Azerbaycan",
    georgia: "Gürcistan",
    kyrgyzstan: "Kırgızistan",
    uzbekistan: "Özbekistan",
  },
  en: {
    usa: "United States",
    canada: "Canada",
    russia: "Russia",
    kazakhstan: "Kazakhstan",
    egypt: "Egypt",
    southafrica: "South Africa",
    greece: "Greece",
    netherlands: "Netherlands",
    belgium: "Belgium",
    france: "France",
    spain: "Spain",
    hungary: "Hungary",
    italy: "Italy",
    romania: "Romania",
    switzerland: "Switzerland",
    austria: "Austria",
    england: "England",
    unitedkingdom: "United Kingdom",
    denmark: "Denmark",
    sweden: "Sweden",
    norway: "Norway",
    poland: "Poland",
    germany: "Germany",
    turkey: "Turkey",
    india: "India",
    azerbaijan: "Azerbaijan",
    georgia: "Georgia",
    kyrgyzstan: "Kyrgyzstan",
    uzbekistan: "Uzbekistan",
  },
  az: {
    usa: "Amerika Birləşmiş Ştatları",
    canada: "Kanada",
    russia: "Rusiya",
    kazakhstan: "Qazaxıstan",
    egypt: "Misir",
    southafrica: "Cənubi Afrika",
    greece: "Yunanıstan",
    netherlands: "Niderland",
    belgium: "Belçika",
    france: "Fransa",
    spain: "İspaniya",
    hungary: "Macarıstan",
    italy: "İtaliya",
    romania: "Rumıniya",
    switzerland: "İsveçrə",
    austria: "Avstriya",
    england: "İngiltərə",
    unitedkingdom: "Birləşmiş Krallıq",
    denmark: "Danimarka",
    sweden: "İsveç",
    norway: "Norveç",
    poland: "Polşa",
    germany: "Almaniya",
    turkey: "Türkiyə",
    india: "Hindistan",
    azerbaijan: "Azərbaycan",
    georgia: "Gürcüstan",
    kyrgyzstan: "Qırğızıstan",
    uzbekistan: "Özbəkistan",
  },
};

const VISUAL_THEMES: Record<string, { iconColor: string; iconBg: string }> = {
  whatsapp: { iconColor: "text-emerald-500", iconBg: "bg-emerald-500/10" },
  telegram: { iconColor: "text-blue-500", iconBg: "bg-blue-500/10" },
  instagram: { iconColor: "text-pink-500", iconBg: "bg-pink-500/10" },
  facebook: { iconColor: "text-blue-600", iconBg: "bg-blue-600/10" },
  twitter: { iconColor: "text-slate-800 dark:text-white", iconBg: "bg-slate-800/10 dark:bg-white/10" },
  tiktok: { iconColor: "text-rose-500", iconBg: "bg-rose-500/10" },
  discord: { iconColor: "text-indigo-500", iconBg: "bg-indigo-500/10" },
  openai: { iconColor: "text-emerald-600", iconBg: "bg-emerald-600/10" },
  google: { iconColor: "text-red-500", iconBg: "bg-red-500/10" },
  tinder: { iconColor: "text-rose-600", iconBg: "bg-rose-600/10" },
  claudeai: { iconColor: "text-amber-600", iconBg: "bg-amber-600/10" },
};

export interface ServiceSeoClientProps {
  serviceCode: string;
  serviceName: string;
  brandName: string;
  seoDescriptionHtml: string | null;
  faqs: Array<{ q: string; a: string }>;
  relatedBlogs: Array<{ slug: string; title: string; excerpt: string; readingTimeMins: number }>;
  siblingServices: Array<{ slug: string; name: string }>;
}

export default function ServiceSeoClient({
  serviceCode,
  serviceName,
  brandName,
  seoDescriptionHtml,
  faqs,
  relatedBlogs,
  siblingServices,
}: ServiceSeoClientProps) {
  const { language } = useLanguage();
  const { data: session } = useSession();

  const [pricingData, setPricingData] = useState<any>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [openFaq, setOpenFaq] = useState<number | null>(0);

  const theme = VISUAL_THEMES[serviceCode] || {
    iconColor: "text-[#4648d4]",
    iconBg: "bg-[#4648d4]/10",
  };

  useEffect(() => {
    let mounted = true;
    async function loadPrices() {
      try {
        const res = await fetch("/api/pricing", { cache: "no-store" });
        if (res.ok && mounted) {
          const data = await res.json();
          setPricingData(data);
        }
      } catch (err) {
        console.error("Pricing fetch error:", err);
      } finally {
        if (mounted) setIsLoading(false);
      }
    }
    loadPrices();
    return () => {
      mounted = false;
    };
  }, [serviceCode]);

  const getCountryName = (code: string) => {
    const list = countryNamesMap[language] || countryNamesMap["tr"];
    return list[code] || code.charAt(0).toUpperCase() + code.slice(1);
  };

  const serviceRows = useMemo(() => {
    if (!pricingData || !pricingData.detailedPricing) return [];
    const rows: { country: string; price: number; stock: number }[] = [];
    const detailed = pricingData.detailedPricing;

    Object.entries(detailed).forEach(([countryCode, services]: [string, any]) => {
      Object.entries(services).forEach(([serviceNameCode, data]: [string, any]) => {
        if (serviceNameCode.toLowerCase() === serviceCode.toLowerCase()) {
          rows.push({
            country: countryCode,
            price: data.minPrice,
            stock: data.totalCount,
          });
        }
      });
    });

    return rows.sort((a, b) => a.price - b.price);
  }, [pricingData, serviceCode]);

  return (
    <div className="min-h-screen bg-[#F8F9FF] dark:bg-[#0D1117] pt-28 pb-16 text-left relative overflow-hidden">
      <div className="absolute top-[-10%] left-[-10%] w-[50%] h-[50%] bg-[#4648d4]/5 dark:bg-[#4648d4]/2 rounded-full blur-[120px] -z-10"></div>
      <div className="absolute bottom-[-10%] right-[-10%] w-[50%] h-[50%] bg-[#712ae2]/5 dark:bg-[#712ae2]/2 rounded-full blur-[120px] -z-10"></div>
      <div className="absolute inset-0 micro-grid opacity-75 -z-20"></div>

      <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 space-y-16">
        {/* BREADCRUMB */}
        <nav aria-label="Breadcrumb" className="flex items-center gap-2 text-xs font-bold text-slate-400 pt-2">
          <Link href="/" className="hover:text-[#4648d4] transition-colors">
            Ana Sayfa
          </Link>
          <span>/</span>
          <Link href="/services" className="hover:text-[#4648d4] transition-colors">
            Servisler
          </Link>
          <span>/</span>
          <span className="text-slate-700 dark:text-slate-200">{serviceName} SMS Onay</span>
        </nav>

        {/* HERO SECTION */}
        <div className="grid md:grid-cols-12 gap-8 items-center">
          <div className="md:col-span-7 space-y-6">
            <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-[#4648d4]/10 dark:bg-[#4648d4]/20 border border-[#4648d4]/20">
              <Award className="h-4 w-4 text-[#4648d4]" />
              <span className="text-[10px] font-black text-[#4648d4] uppercase tracking-wider">
                {language === "tr" ? `${brandName} Anlık SMS Doğrulama` : "Instant SMS Verification"}
              </span>
            </div>

            <h1 className="text-4xl md:text-5xl font-black text-slate-800 dark:text-white display-font leading-tight">
              {serviceName}{" "}
              <span className="bg-gradient-to-r from-[#4648d4] to-[#712ae2] bg-clip-text text-transparent">
                Sanal Numara Alma
              </span>{" "}
              &amp; SMS Onay
            </h1>

            <p className="text-slate-500 dark:text-slate-400 font-semibold text-sm leading-relaxed max-w-xl">
              {language === "tr"
                ? `Kişisel telefon numaranızı paylaşmadan anında ${serviceName} SMS doğrulaması yapın. 150+ ülke operatörüne bağlı fiziksel SIM hatlarıyla saniyeler içinde doğrulama kodunuzu alın; kod ulaşmazsa bakiyeniz kesintisiz iade edilir.`
                : `Perform ${serviceName} SMS verification instantly without sharing your personal phone number. Receive codes within seconds on physical SIM lines with automatic refund guarantee.`}
            </p>

            <div className="flex flex-wrap gap-4">
              <Link
                href={session ? `/dashboard?app=${encodeURIComponent(serviceCode)}` : `/auth/register`}
                className="bg-gradient-to-r from-[#4648d4] to-[#712ae2] hover:from-[#3b3db8] hover:to-[#5e22be] text-white font-bold px-8 py-3.5 rounded-xl shadow-lg shadow-[#4648d4]/20 hover:shadow-xl hover:-translate-y-0.5 transition-all text-sm flex items-center gap-2"
              >
                {language === "tr" ? "Hemen Numara Al" : "Get Number Now"}
                <ArrowRight className="h-4 w-4" />
              </Link>
              <a
                href="#pricing"
                className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300 font-bold px-8 py-3.5 rounded-xl text-sm transition-all hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                {language === "tr" ? "Ülke & Fiyatları İncele" : "View Pricing"}
              </a>
            </div>
          </div>

          <div className="md:col-span-5 flex justify-center">
            <div
              className={`h-40 w-40 md:h-52 md:w-52 rounded-4xl ${theme.iconBg} flex items-center justify-center border border-[#4648d4]/10 shadow-2xl relative`}
            >
              <Smartphone className={`h-20 w-20 md:h-28 md:w-28 ${theme.iconColor}`} />
              <div className="absolute -bottom-2 -right-2 bg-gradient-to-br from-[#4648d4] to-[#712ae2] text-white text-[10px] font-black uppercase tracking-wider px-3 py-1.5 rounded-xl shadow-lg">
                Fiziksel SIM
              </div>
            </div>
          </div>
        </div>

        {/* PRICING TABLE SECTION */}
        <div id="pricing" className="space-y-6">
          <div className="text-left">
            <h2 className="text-2xl font-black text-slate-800 dark:text-white display-font">
              {serviceName} {language === "tr" ? "Sanal Numara Fiyat Listesi" : "Virtual Number Pricing"}
            </h2>
            <p className="text-slate-400 text-xs font-semibold mt-1">
              {language === "tr"
                ? "Aktif ülkelerdeki güncel stok miktarları ve tek kullanımlık SMS onay fiyatları."
                : "Live stocks and minimum pricing across active countries."}
            </p>
          </div>

          {isLoading ? (
            <div className="glass-premium rounded-3xl p-6 space-y-3 animate-pulse">
              <div className="h-10 bg-slate-200/70 dark:bg-slate-800 rounded-xl w-full" />
              {Array.from({ length: 6 }).map((_, idx) => (
                <div key={idx} className="h-14 bg-slate-100/80 dark:bg-slate-800/50 rounded-xl w-full" />
              ))}
            </div>
          ) : (
            <div className="glass-premium rounded-3xl shadow-xl overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="bg-slate-50/50 dark:bg-slate-800/10 border-b border-slate-100 dark:border-slate-800 text-slate-600 dark:text-slate-400 text-xs font-black uppercase tracking-widest">
                      <th className="p-5">{language === "tr" ? "Ülke Lokasyonu" : "Country"}</th>
                      <th className="p-5">{language === "tr" ? "Stok Durumu" : "Stock Status"}</th>
                      <th className="p-5">{language === "tr" ? "Onay Ücreti" : "SMS Price"}</th>
                      <th className="p-5 text-center">{language === "tr" ? "İşlem" : "Action"}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800/50">
                    {serviceRows.slice(0, 30).map((row, idx) => (
                      <tr key={idx} className="hover:bg-slate-50/40 dark:hover:bg-slate-800/20 transition-colors">
                        <td className="p-5 text-sm font-bold text-slate-800 dark:text-white flex items-center gap-2">
                          <span className={`fi fi-${getCountryFlagCode(row.country)} rounded-sm shrink-0`} />
                          <span>{getCountryName(row.country)}</span>
                        </td>
                        <td className="p-5 text-xs font-bold">
                          <div className="flex items-center gap-2">
                            <span
                              className={`h-2 w-2 rounded-full ${
                                row.stock > 100
                                  ? "bg-emerald-500 shadow-sm animate-pulse"
                                  : row.stock > 10
                                    ? "bg-amber-500"
                                    : "bg-rose-500"
                              }`}
                            />
                            <span className="text-slate-700 dark:text-slate-300">
                              {row.stock} {language === "tr" ? "aktif hat" : "active SIMs"}
                            </span>
                          </div>
                        </td>
                        <td className="p-5 text-sm font-black text-[#4648d4]">{row.price.toFixed(2)} ₺</td>
                        <td className="p-5 text-center">
                          <Link
                            href={
                              session
                                ? `/dashboard?app=${encodeURIComponent(serviceCode)}&country=${encodeURIComponent(row.country)}`
                                : `/auth/login?callbackUrl=${encodeURIComponent(`/dashboard?app=${serviceCode}&country=${row.country}`)}`
                            }
                            className="inline-flex items-center gap-1.5 px-4 py-2 bg-gradient-to-r from-[#4648d4] to-[#712ae2] hover:from-[#3b3db8] hover:to-[#5e22be] text-white rounded-xl text-xs font-bold transition-all shadow-sm"
                          >
                            {language === "tr" ? "Numara Satın Al" : "Order SIM"}
                            <ChevronRight className="h-3.5 w-3.5" />
                          </Link>
                        </td>
                      </tr>
                    ))}

                    {serviceRows.length === 0 && (
                      <tr>
                        <td colSpan={4} className="p-12 text-center text-slate-500 font-bold text-sm">
                          {language === "tr"
                            ? `Tüm canlı ülke stoklarını görmek ve anında ${serviceName} numarası tahsis etmek için kullanıcı panelini açabilirsiniz.`
                            : "Sign in to your dashboard to view live country availability."}
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>

        {/* STEP BY STEP GUIDE */}
        <div className="space-y-6">
          <div className="text-left">
            <h2 className="text-2xl font-black text-slate-800 dark:text-white display-font">
              {language === "tr"
                ? `${serviceName} Mobil Onay Kodu Nasıl Alınır?`
                : `How to Get ${serviceName} Verification Code`}
            </h2>
            <p className="text-slate-400 text-xs font-semibold mt-1">
              Sadece 4 adımda kişisel numaranızı gizleyerek doğrulama işlemini tamamlayın.
            </p>
          </div>

          <div className="grid md:grid-cols-4 gap-6">
            {[
              {
                num: "01",
                title: "Hesap Oluşturun",
                desc: `${brandName} sistemine e-posta adresinizle saniyeler içinde ücretsiz kayıt olun.`,
              },
              {
                num: "02",
                title: "Bakiye Yükleyin",
                desc: "3D Secure kart, havale veya kripto ile anında otomatik bakiye yükleyin.",
              },
              {
                num: "03",
                title: "Ülke & Hat Seçin",
                desc: `${serviceName} servisini ve dilediğiniz ülke operatörünü seçip numarayı kopyalayın.`,
              },
              {
                num: "04",
                title: "SMS Kodunu Girin",
                desc: "Panelinize anlık düşen doğrulama kodunu uygulamaya girerek hesabınızı aktif edin.",
              },
            ].map((st, i) => (
              <div key={st.num} className="glass-premium p-6 rounded-2xl space-y-3 relative overflow-hidden">
                <span className="text-3xl font-black text-[#4648d4]/20 display-font absolute top-2 right-4">
                  {st.num}
                </span>
                <div className="h-10 w-10 bg-[#4648d4]/10 text-[#4648d4] rounded-xl flex items-center justify-center font-bold">
                  {i + 1}
                </div>
                <h3 className="text-sm font-black text-slate-800 dark:text-white display-font">{st.title}</h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 font-semibold leading-relaxed">{st.desc}</p>
              </div>
            ))}
          </div>
        </div>

        {/* FEATURES & GUARANTEE */}
        <div className="grid md:grid-cols-2 gap-8">
          <div className="glass-premium p-8 rounded-3xl space-y-4">
            <div className="h-12 w-12 rounded-2xl bg-[#4648d4]/10 text-[#4648d4] flex items-center justify-center">
              <Cpu className="h-6 w-6" />
            </div>
            <h3 className="text-lg font-black text-slate-800 dark:text-white display-font">
              Fiziksel Şebeke Operatörü Kalitesi
            </h3>
            <p className="text-slate-500 dark:text-slate-400 text-xs font-semibold leading-relaxed">
              {brandName} numara havuzunda spama düşmüş açık VoIP hatları yerine global GSM operatörlerinin temiz SIM blokları kullanılır. Bu sayede {serviceName} güvenlik filtrelerine takılmadan yüksek teslimat hızıyla doğrulama kodunuzu alırsınız.
            </p>
          </div>

          <div className="glass-premium p-8 rounded-3xl space-y-4">
            <div className="h-12 w-12 rounded-2xl bg-emerald-100/50 text-emerald-600 dark:bg-emerald-950/20 dark:text-emerald-400 flex items-center justify-center">
              <ShieldCheck className="h-6 w-6" />
            </div>
            <h3 className="text-lg font-black text-slate-800 dark:text-white display-font">
              Kod Gelmezse Otomatik Bakiye İadesi
            </h3>
            <p className="text-slate-500 dark:text-slate-400 text-xs font-semibold leading-relaxed">
              Numarayı tahsis ettikten sonra {serviceName} doğrulama mesajı ulaşmazsa 3. dakikadan itibaren siparişi tek tıkla iptal edebilir veya süre sonunda otomatik iade alabilirsiniz. SMS ulaşmayan hiçbir işlem için ücret ödemezsiniz.
            </p>
          </div>
        </div>

        {/* RICH SEO GUIDE SECTION (AI Autopilot Enriched or Structured Default) */}
        <div className="glass-premium p-8 md:p-12 rounded-3xl space-y-6 shadow-sm">
          {seoDescriptionHtml ? (
            <div
              className="prose dark:prose-invert max-w-none text-slate-600 dark:text-slate-300 text-sm leading-relaxed
              [&_h2]:text-xl [&_h2]:md:text-2xl [&_h2]:font-black [&_h2]:text-slate-900 [&_h2]:dark:text-white [&_h2]:mt-6 [&_h2]:mb-3 [&_h2]:display-font
              [&_h3]:text-base [&_h3]:font-black [&_h3]:text-slate-800 [&_h3]:dark:text-white [&_h3]:mt-4 [&_h3]:mb-2
              [&_p]:mb-4 [&_ul]:list-disc [&_ul]:pl-5 [&_ul]:space-y-1.5 [&_ul]:mb-4
              [&_table]:w-full [&_table]:border-collapse [&_table]:my-6 [&_th]:bg-slate-100 [&_th]:dark:bg-slate-800 [&_th]:p-3 [&_th]:text-left [&_th]:text-xs [&_th]:font-black [&_td]:p-3 [&_td]:border-t [&_td]:border-slate-200 [&_td]:dark:border-slate-800 [&_td]:text-xs"
              dangerouslySetInnerHTML={{ __html: seoDescriptionHtml }}
            />
          ) : (
            <>
              <div className="text-left border-b border-slate-100 dark:border-slate-800 pb-6">
                <h2 className="text-2xl font-black text-slate-800 dark:text-white display-font">
                  {serviceName} Sanal Numara ve SMS Onay Rehberi
                </h2>
              </div>
              <div className="grid md:grid-cols-2 gap-8 text-sm leading-relaxed text-slate-500 dark:text-slate-400 font-medium">
                <div className="space-y-4">
                  <h3 className="text-base font-black text-slate-800 dark:text-white display-font">
                    Kişisel Numaranızı Koruyarak {serviceName} Hesabı Açın
                  </h3>
                  <p>
                    Dijital platformlarda hesap güvenliği ve kişisel veri gizliliği her geçen gün daha kritik hale geliyor. {brandName} üzerinden alacağınız {serviceName} sanal numarası sayesinde kendi şahsi SIM kartınızı reklam ağlarına veya veri sızıntısı risklerine açmadan doğrulama yapabilirsiniz.
                  </p>
                  <p>
                    Özellikle İngiltere (+44), Hollanda (+31), Almanya (+49) ve ABD (+1) gibi yüksek itibarlı ülke kodlarını seçerek {serviceName} aktivasyon kodunuzu saniyeler içinde canlı panel ekranınızda görüntüleyebilirsiniz.
                  </p>
                </div>
                <div className="space-y-4">
                  <h3 className="text-base font-black text-slate-800 dark:text-white display-font">
                    Tek Kullanımlık Aktivasyon veya Süreli Kiralama
                  </h3>
                  <p>
                    Yalnızca ilk kayıt aşamasında tek bir OTP doğrulama mesajına ihtiyacınız varsa yukarıdaki fiyat tablosundan tek kullanımlık numara alabilirsiniz. Aynı numaraya günler veya haftalar boyunca birden fazla kez SMS almanız gerekiyorsa{" "}
                    <Link href="/numara-kiralama" className="text-[#4648d4] font-bold underline">
                      sanal numara kiralama
                    </Link>{" "}
                    sayfamızı ziyaret edebilirsiniz.
                  </p>
                  <p>
                    Yazılım ekipleri ve QA test otomasyonları için tüm {serviceName} doğrulama süreçleri{" "}
                    <Link href="/api-docs" className="text-[#4648d4] font-bold underline">
                      REST API v1
                    </Link>{" "}
                    üzerinden tam otomatik olarak da yönetilebilir.
                  </p>
                </div>
              </div>
            </>
          )}
        </div>

        {/* SERVICE SPECIFIC FAQS */}
        <div className="space-y-6">
          <div className="text-left">
            <h2 className="text-2xl font-black text-slate-800 dark:text-white display-font">
              {serviceName} SMS Onay Sıkça Sorulan Sorular
            </h2>
            <p className="text-slate-400 text-xs font-semibold mt-1">
              Kullanıcılarımızın {serviceName} sanal numara doğrulaması hakkında en sık sorduğu sorular.
            </p>
          </div>

          <div className="space-y-4">
            {faqs.map((faq, idx) => {
              const isOpen = openFaq === idx;
              return (
                <div key={idx} className="glass-premium overflow-hidden rounded-2xl shadow-sm transition-all">
                  <button
                    onClick={() => setOpenFaq(isOpen ? null : idx)}
                    className="w-full p-5 flex items-center justify-between text-left font-bold text-slate-800 dark:text-slate-200 text-[15px]"
                  >
                    <span>{faq.q}</span>
                    <ChevronRight
                      className={`h-4 w-4 text-[#4648d4] shrink-0 transition-transform ${isOpen ? "rotate-90" : ""}`}
                    />
                  </button>
                  {isOpen && (
                    <div className="px-5 pb-5 pt-2 text-slate-500 dark:text-slate-400 text-sm leading-relaxed font-semibold border-t border-slate-100/50 dark:border-slate-800/50">
                      {faq.a}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>

        {/* RELATED BLOG GUIDES & SIBLING SERVICES (INTERNAL LINK EQUITY) */}
        {(relatedBlogs.length > 0 || siblingServices.length > 0) && (
          <div className="grid md:grid-cols-12 gap-8 pt-4">
            {relatedBlogs.length > 0 && (
              <div className="md:col-span-7 space-y-4">
                <h3 className="text-lg font-black text-slate-800 dark:text-white display-font flex items-center gap-2">
                  <BookOpen className="w-5 h-5 text-[#4648d4]" />
                  <span>İlgili Uzman Rehberler</span>
                </h3>
                <div className="space-y-3">
                  {relatedBlogs.map((b) => (
                    <Link
                      key={b.slug}
                      href={`/blog/${b.slug}`}
                      className="block p-5 rounded-2xl bg-white dark:bg-slate-900/60 border border-slate-200/70 dark:border-slate-800 hover:border-[#4648d4] transition-all group"
                    >
                      <div className="text-sm font-black text-slate-800 dark:text-white group-hover:text-[#4648d4] transition-colors">
                        {b.title}
                      </div>
                      <p className="text-xs text-slate-500 mt-1 line-clamp-2">{b.excerpt}</p>
                    </Link>
                  ))}
                </div>
              </div>
            )}

            {siblingServices.length > 0 && (
              <div className={relatedBlogs.length > 0 ? "md:col-span-5 space-y-4" : "md:col-span-12 space-y-4"}>
                <h3 className="text-lg font-black text-slate-800 dark:text-white display-font">
                  Diğer Popüler SMS Onay Servisleri
                </h3>
                <div className="flex flex-wrap gap-2.5">
                  {siblingServices.map((s) => (
                    <Link
                      key={s.slug}
                      href={`/${s.slug}`}
                      className="px-4 py-2.5 rounded-xl bg-white dark:bg-slate-900/60 border border-slate-200/70 dark:border-slate-800 hover:border-[#4648d4] hover:text-[#4648d4] text-xs font-bold text-slate-700 dark:text-slate-300 transition-all"
                    >
                      {s.name} SMS Onay
                    </Link>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
