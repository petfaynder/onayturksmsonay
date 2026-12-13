import dns from "dns/promises";
import net from "net";

const BLOCKED_HOSTNAMES = new Set([
  "localhost",
  "127.0.0.1",
  "0.0.0.0",
  "::1",
  "metadata.google.internal",
  "botas-litellm",
  "litellm",
  "botas-postgres-pgvector",
  "postgres-pgvector",
  "botas-redis",
  "botas-searxng",
]);

export function isPrivateOrReservedIp(ip: string): boolean {
  if (!ip) return true;
  const clean = ip.replace(/^::ffff:/i, "");
  if (net.isIPv4(clean)) {
    const parts = clean.split(".").map(Number);
    const [a, b] = parts;
    if (a === 10) return true;
    if (a === 127) return true;
    if (a === 0) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
    if (a >= 224) return true;
    return false;
  }
  if (net.isIPv6(clean)) {
    const lower = clean.toLowerCase();
    if (lower === "::1" || lower === "::") return true;
    if (lower.startsWith("fc") || lower.startsWith("fd")) return true;
    if (lower.startsWith("fe8") || lower.startsWith("fe9") || lower.startsWith("fea") || lower.startsWith("feb")) return true;
    return false;
  }
  return true;
}

export async function validateSafeExternalWebhookUrl(rawUrl: string): Promise<{ ok: boolean; error?: string }> {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
      return { ok: false, error: "Webhook URL yalnızca http:// veya https:// protokolü kullanabilir." };
    }
    const hostname = parsed.hostname.toLowerCase();
    if (
      BLOCKED_HOSTNAMES.has(hostname) ||
      hostname.endsWith(".local") ||
      hostname.endsWith(".internal") ||
      hostname.includes("onaytrk") ||
      hostname.includes("dokploy")
    ) {
      return { ok: false, error: "İç ağ veya yerel sunucu adresleri webhook olarak kullanılamaz." };
    }
    if (net.isIP(hostname)) {
      if (isPrivateOrReservedIp(hostname)) {
        return { ok: false, error: "Özel veya yerel IP adresleri webhook olarak kullanılamaz." };
      }
      return { ok: true };
    }
    const records = await dns.lookup(hostname, { all: true });
    if (!records.length || records.some((r) => isPrivateOrReservedIp(r.address))) {
      return { ok: false, error: "Webhook alan adı iç ağ IP adresine çözümlendiği için reddedildi." };
    }
    return { ok: true };
  } catch {
    return { ok: false, error: "Geçersiz veya çözümlenemeyen Webhook URL." };
  }
}
