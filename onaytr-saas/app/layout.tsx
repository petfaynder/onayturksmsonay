export const dynamic = "force-dynamic";

import type { Metadata } from "next";
import "./globals.css";
import "flag-icons/css/flag-icons.min.css";
import { SessionProvider } from "next-auth/react";
import MeshBackground from "@/components/MeshBackground";
import { ToastProvider } from "@/components/ToastProvider";
import { ThemeProvider } from "@/components/ThemeProvider";
import { LanguageProvider } from "@/components/LanguageProvider";
import AppLayoutWrapper from "@/components/AppLayoutWrapper";
import { getSystemSetting } from "@/lib/settings";
import { getSiteBaseUrl } from "@/lib/seo-utils";
import { headers } from "next/headers";
import { auth } from "@/auth";
import prisma from "@/lib/db";
import MaintenanceScreen from "@/components/MaintenanceScreen";

export async function generateMetadata(): Promise<Metadata> {
  const [siteName, baseUrl, gSiteVerification, robots, headersList] = await Promise.all([
    getSystemSetting("SITE_NAME", "OnayTR"),
    getSiteBaseUrl(),
    getSystemSetting("GOOGLE_VERIFICATION_ID", ""),
    getSystemSetting("SEO_ROBOTS", "index, follow"),
    headers(),
  ]);

  const defaultTitle = `${siteName} - Sanal Numara & Anlık SMS Onay Platformu`;
  const title = await getSystemSetting("SEO_META_TITLE", defaultTitle);
  const description = await getSystemSetting(
    "SEO_META_DESCRIPTION",
    "WhatsApp, Telegram, Google, ChatGPT ve 1.500+ platform için 150+ ülke sanal numara ve anlık SMS onay hizmeti. Kod gelmezse otomatik bakiye iadesi."
  );
  const keywords = await getSystemSetting(
    "SEO_META_KEYWORDS",
    "sms onay, sanal numara, numara onay, mobil onay, whatsapp sanal numara, telegram sanal numara"
  );

  const rawPath = (headersList.get("x-url") || "/").split("?")[0] || "/";
  const cleanBase = baseUrl.replace(/\/$/, "");
  let metadataBase: URL | undefined;
  try {
    metadataBase = new URL(cleanBase);
  } catch {
    metadataBase = undefined;
  }

  return {
    metadataBase,
    title: {
      default: title,
      template: `%s | ${siteName}`,
    },
    description,
    keywords,
    robots,
    alternates: {
      canonical: rawPath,
    },
    openGraph: {
      type: "website",
      locale: "tr_TR",
      url: `${cleanBase}${rawPath}`,
      siteName,
      title,
      description,
    },
    twitter: {
      card: "summary_large_image",
      title,
      description,
    },
    verification: gSiteVerification
      ? {
          google: gSiteVerification,
        }
      : undefined,
  };
}

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const [
    siteName,
    baseUrl,
    gaId,
    customHeaderScript,
    customFooterScript,
    defaultLangSetting,
    trActiveSetting,
    enActiveSetting,
    azActiveSetting,
    headersList,
    isMaintenanceActiveSetting,
    session,
  ] = await Promise.all([
    getSystemSetting("SITE_NAME", "OnayTR"),
    getSiteBaseUrl(),
    getSystemSetting("GOOGLE_ANALYTICS_ID", ""),
    getSystemSetting("CUSTOM_HEADER_SCRIPT", ""),
    getSystemSetting("CUSTOM_FOOTER_SCRIPT", ""),
    getSystemSetting("DEFAULT_LANGUAGE", "tr"),
    getSystemSetting("SUPPORTED_LANG_TR", "true"),
    getSystemSetting("SUPPORTED_LANG_EN", "true"),
    getSystemSetting("SUPPORTED_LANG_AZ", "true"),
    headers(),
    getSystemSetting("MAINTENANCE_MODE_ACTIVE", "false"),
    auth(),
  ]);

  const defaultLang =
    defaultLangSetting === "tr" || defaultLangSetting === "en" || defaultLangSetting === "az"
      ? defaultLangSetting
      : "tr";

  const supportedLangs = {
    tr: trActiveSetting !== "false",
    en: enActiveSetting !== "false",
    az: azActiveSetting !== "false",
  };

  const pathname = headersList.get("x-url") || "";
  const isMaintenanceActive = isMaintenanceActiveSetting === "true";
  const isBypassPath =
    pathname.startsWith("/admin") || pathname.startsWith("/auth") || pathname.startsWith("/api");

  const dbUser = session?.user?.email
    ? await prisma.user.findUnique({
        where: { email: session.user.email },
        select: { role: true },
      })
    : null;
  const isAdmin = dbUser?.role === "ADMIN";
  const isMaintenanceTriggered = isMaintenanceActive && !isAdmin && !isBypassPath;

  const cleanBase = baseUrl.replace(/\/$/, "");
  const globalJsonLd = {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "Organization",
        "@id": `${cleanBase}/#organization`,
        name: siteName,
        url: cleanBase,
        description:
          "150+ ülke operatörü ve 1.500+ dijital platform için KVKK uyumlu sanal numara, numara kiralama ve anlık SMS doğrulama altyapısı.",
      },
      {
        "@type": "WebSite",
        "@id": `${cleanBase}/#website`,
        url: cleanBase,
        name: siteName,
        publisher: { "@id": `${cleanBase}/#organization` },
        inLanguage: "tr-TR",
        potentialAction: {
          "@type": "SearchAction",
          target: `${cleanBase}/blog?q={search_term_string}`,
          "query-input": "required name=search_term_string",
        },
      },
    ],
  };

  return (
    <html lang="tr" suppressHydrationWarning>
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link
          rel="stylesheet"
          href="https://fonts.googleapis.com/css2?family=Outfit:wght@600;700;800;900&family=Plus+Jakarta+Sans:wght@400;500;600;700;800&family=JetBrains+Mono:wght@400;500;600;700&display=swap"
        />
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(globalJsonLd) }}
        />
        {gaId && (
          <>
            <script async src={`https://www.googletagmanager.com/gtag/js?id=${gaId}`} />
            <script
              dangerouslySetInnerHTML={{
                __html: `
                  window.dataLayer = window.dataLayer || [];
                  function gtag(){dataLayer.push(arguments);}
                  gtag('js', new Date());
                  gtag('config', '${gaId}');
                `,
              }}
            />
          </>
        )}
        {customHeaderScript && <script dangerouslySetInnerHTML={{ __html: customHeaderScript }} />}
      </head>
      <body className="antialiased min-h-screen relative font-sans text-slate-800">
        {isMaintenanceTriggered ? (
          <MaintenanceScreen
            message={await getSystemSetting(
              "MAINTENANCE_MODE_MESSAGE",
              "Sistemimiz güncelleme ve iyileştirme çalışmaları nedeniyle geçici olarak hizmet dışıdır. En kısa sürede tekrar çevrimiçi olacağız."
            )}
          />
        ) : (
          <SessionProvider session={session} refetchOnWindowFocus={false}>
            <ThemeProvider>
              <LanguageProvider defaultLang={defaultLang} supportedLangs={supportedLangs}>
                <ToastProvider>
                  <MeshBackground />
                  <AppLayoutWrapper>{children}</AppLayoutWrapper>
                </ToastProvider>
              </LanguageProvider>
            </ThemeProvider>
          </SessionProvider>
        )}

        {customFooterScript && <script dangerouslySetInnerHTML={{ __html: customFooterScript }} />}
      </body>
    </html>
  );
}
