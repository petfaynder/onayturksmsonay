import type { MetadataRoute } from "next";
import { getSiteBaseUrl } from "@/lib/seo-utils";

export const dynamic = "force-dynamic";

export default async function robots(): Promise<MetadataRoute.Robots> {
  const baseUrl = (await getSiteBaseUrl()).replace(/\/$/, "");
  const disallowPrivate = [
    "/admin/",
    "/admin",
    "/api/",
    "/dashboard",
    "/dashboard/",
    "/balance",
    "/numbers",
    "/profile",
    "/developer",
    "/support",
    "/rent",
    "/auth/",
    "/proxy-satin-al",
  ];

  return {
    rules: [
      {
        userAgent: [
          "*",
          "Googlebot",
          "Bingbot",
          "OAI-SearchBot",
          "ChatGPT-User",
          "GPTBot",
          "ClaudeBot",
          "PerplexityBot",
          "Google-Extended",
          "Applebot-Extended",
        ],
        allow: "/",
        disallow: disallowPrivate,
      },
      {
        userAgent: ["Bytespider", "PetalBot", "MJ12bot", "DotBot", "BLEXBot"],
        disallow: "/",
      },
    ],
    sitemap: `${baseUrl}/sitemap.xml`,
    host: baseUrl,
  };
}
