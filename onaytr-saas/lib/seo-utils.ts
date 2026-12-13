import { getSystemSetting } from "@/lib/settings";

export const DEFAULT_PRODUCTION_URL = "https://onaytrk-sms-onay-onayturk-t1rwl8-370765-169-58-50-200.sslip.io";

export function slugifyTr(text: string): string {
  return text
    .toLocaleLowerCase("tr-TR")
    .replace(/ç/g, "c")
    .replace(/ğ/g, "g")
    .replace(/ı/g, "i")
    .replace(/ö/g, "o")
    .replace(/ş/g, "s")
    .replace(/ü/g, "u")
    .replace(/â/g, "a")
    .replace(/î/g, "i")
    .replace(/û/g, "u")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 120);
}

export function getEnvSiteUrl(): string {
  const raw = (process.env.NEXT_PUBLIC_SITE_URL || process.env.SITE_URL || DEFAULT_PRODUCTION_URL).trim();
  if (!raw || raw.includes("localhost") || raw.includes("127.0.0.1")) {
    return process.env.NODE_ENV === "production" ? DEFAULT_PRODUCTION_URL : raw || "http://localhost:3000";
  }
  return raw.replace(/\/$/, "");
}

export async function getSiteBaseUrl(): Promise<string> {
  const envUrl = process.env.NEXT_PUBLIC_SITE_URL?.trim();
  if (envUrl && !envUrl.includes("localhost")) {
    return envUrl.replace(/\/$/, "");
  }
  const dbUrl = (await getSystemSetting("SITE_URL", "")).trim();
  if (dbUrl && !dbUrl.includes("localhost") && !dbUrl.includes("127.0.0.1")) {
    return dbUrl.replace(/\/$/, "");
  }
  return getEnvSiteUrl();
}

export async function getBrandName(): Promise<string> {
  const name = (await getSystemSetting("SITE_NAME", "OnayTR")).trim();
  return name || "OnayTR";
}

/** Legacy 11 SEO slugs + programmatic service slug builder */
export const LEGACY_SERVICE_SLUG_TO_CODE: Record<string, string> = {
  "whatsapp-numara-alma": "whatsapp",
  "telegram-numara-alma": "telegram",
  "instagram-numara-alma": "instagram",
  "facebook-numara-alma": "facebook",
  "twitter-numara-alma": "twitter",
  "tiktok-numara-alma": "tiktok",
  "discord-numara-alma": "discord",
  "openai-numara-alma": "openai",
  "google-numara-alma": "google",
  "tinder-numara-alma": "tinder",
  "claude-sms-onay": "claudeai",
};

export const CODE_TO_PREFERRED_SLUG: Record<string, string> = Object.fromEntries(
  Object.entries(LEGACY_SERVICE_SLUG_TO_CODE).map(([slug, code]) => [code, slug])
);

export function buildServiceSeoSlug(providerCode: string, customSlug?: string | null): string {
  if (customSlug && customSlug.trim().length > 2) return customSlug.trim();
  const code = providerCode.toLowerCase();
  if (CODE_TO_PREFERRED_SLUG[code]) return CODE_TO_PREFERRED_SLUG[code];
  return `${slugifyTr(code)}-sms-onay`;
}

export function parseServiceCodeFromSlug(slug: string): string | null {
  const clean = slug.trim().toLowerCase();
  if (LEGACY_SERVICE_SLUG_TO_CODE[clean]) return LEGACY_SERVICE_SLUG_TO_CODE[clean];
  if (clean.endsWith("-sms-onay")) {
    return clean.replace(/-sms-onay$/, "");
  }
  if (clean.endsWith("-numara-alma")) {
    return clean.replace(/-numara-alma$/, "");
  }
  if (clean.endsWith("-sanal-numara")) {
    return clean.replace(/-sanal-numara$/, "");
  }
  return null;
}

export function invalidateServerCache(_tag?: string): void {
  // Force-dynamic SSR compatible cache invalidation hook
}

const KNOWN_BRAND_NAMES: Record<string, string> = {
  whatsapp: "WhatsApp",
  telegram: "Telegram",
  google: "Google & Gmail",
  instagram: "Instagram",
  facebook: "Facebook",
  twitter: "Twitter (X)",
  discord: "Discord",
  openai: "ChatGPT & OpenAI",
  chatgpt: "ChatGPT",
  tiktok: "TikTok",
  tinder: "Tinder",
  claudeai: "Claude AI",
  claude: "Claude AI",
  netflix: "Netflix",
  amazon: "Amazon",
  spotify: "Spotify",
  youtube: "YouTube",
  linkedin: "LinkedIn",
  github: "GitHub",
  paypal: "PayPal",
  ebay: "eBay",
  apple: "Apple",
  microsoft: "Microsoft",
  steam: "Steam",
  uber: "Uber",
  snapchat: "Snapchat",
  viber: "Viber",
  signal: "Signal",
  wechat: "WeChat",
  line: "LINE",
  yahoo: "Yahoo",
  airbnb: "Airbnb",
  binance: "Binance",
  bybit: "Bybit",
  coinbase: "Coinbase",
  roblox: "Roblox",
  blizzard: "Blizzard",
  twitch: "Twitch",
};

export function formatServiceDisplayName(rawName?: string | null, providerCode?: string | null): string {
  const code = (providerCode || rawName || "").trim().toLowerCase();
  if (KNOWN_BRAND_NAMES[code]) return KNOWN_BRAND_NAMES[code];
  const base = (rawName || providerCode || "").trim();
  if (!base) return "Servis";
  const low = base.toLowerCase();
  if (KNOWN_BRAND_NAMES[low]) return KNOWN_BRAND_NAMES[low];
  if (base === low) {
    return base
      .split(/[\s_-]+/)
      .filter(Boolean)
      .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
      .join(" ");
  }
  return base;
}
