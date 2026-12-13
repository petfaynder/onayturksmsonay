/**
 * KATMAN A — DOKUNULMAZ KIRMIZI ÇİZGİLER ("ANAYASA")
 * Konsey dahil hiçbir modelin aşamayacağı deterministik PayTR / Sanal POS Güvenliği,
 * KVKK / BTK / Türk Ceza Kanunu (Yasadışı Kullanım) ve Toptan Sağlayıcı Sızıntı kontrol kapısı.
 */

export interface ComplianceViolation {
  code: "ILLEGAL_GAMBLING_FRAUD" | "PAYMENT_GATEWAY_RISK" | "PROVIDER_LEAK" | "AI_SECRET_LEAK";
  severity: "CRITICAL" | "WARNING";
  matched: string;
  advice: string;
}

export interface ComplianceReport {
  passed: boolean;
  violations: ComplianceViolation[];
}

export function wb(source: string): RegExp {
  return new RegExp(`(?<![\\p{L}\\p{N}])(?:${source})(?![\\p{L}\\p{N}])`, "giu");
}

const ILLEGAL_USAGE_PATTERNS: Array<{ re: RegExp; advice: string }> = [
  {
    re: wb(String.raw`yasa\s*dışı\s+bahis|kaçak\s+bahis|kumar\s+sitesi\s+onay|illegal\s+bahis|casino\s+hesap\s+açma|1win\s+bahis|1xbet\s+üyelik`),
    advice: "BTK / PayTR Kırmızı Çizgisi: Yasadışı bahis veya kumar siteleri için SMS onay kullanımından bahsedilemez.",
  },
  {
    re: wb(String.raw`başkasının\s+adına\s+hat|açık\s+hat|patlak\s+hat|kimliksiz\s+fiziksel\s+sim|dolandırıcılık|sahte\s+kimlik|banka\s+doğrulama\s+atlatma|e-?devlet\s+onay`),
    advice: "Yasal Kırmızı Çizgi: Başkasının adına açık hat, banka/e-Devlet doğrulama atlatma veya dolandırıcılık çağrışımı kesinlikle yasaktır.",
  },
];

const PAYMENT_RISK_PATTERNS: Array<{ re: RegExp; advice: string }> = [
  {
    re: wb(String.raw`hack|hesap\s+çalma|hesap\s+patlatma|spam\s+saldırı\p{L}*|ddos|brute\s*force|proxy\s+satın\s+al`),
    advice: "Sanal POS & Marka Güvenliği: Hack/saldırı terimleri veya kaldırılan proxy satışı ifadeleri kullanılamaz; gizlilik, KVKK ve dijital güvenlik vurgusu yapın.",
  },
];

const PROVIDER_LEAK_PATTERNS: Array<{ re: RegExp; advice: string }> = [
  {
    re: wb(String.raw`5sim\.net|hero-sms\.com|herosms|sms-activate\.org|toptan\s+sms\s+sağlayıcı`),
    advice: "Tedarikçi gizlilik sızıntısı: 5sim, HeroSMS veya arka plan sağlayıcı adları müşteri metninde yer alamaz.",
  },
];

const CLIENT_SECRET_PATTERNS: Array<{ re: RegExp; advice: string }> = [
  {
    re: wb(String.raw`botas-litellm|botas_ai|onaytr_ai|pgvector|dataforseo|serpbear|r10\.net|whitepress|collaborator\.pro`),
    advice: "Ticari sır sızıntısı: Müşteri raporunda arka plan otomasyon aracı adı geçemez.",
  },
];

export function checkAmuraSeoCompliance(
  text: string,
  options?: { checkClientSecrets?: boolean }
): ComplianceReport {
  const violations: ComplianceViolation[] = [];
  const plain = text.replace(/<[^>]+>/g, " ");

  for (const p of ILLEGAL_USAGE_PATTERNS) {
    const matches = plain.match(p.re);
    if (matches) {
      for (const m of [...new Set(matches)]) {
        violations.push({
          code: "ILLEGAL_GAMBLING_FRAUD",
          severity: "CRITICAL",
          matched: m,
          advice: p.advice,
        });
      }
    }
  }

  for (const p of PAYMENT_RISK_PATTERNS) {
    const matches = plain.match(p.re);
    if (matches) {
      for (const m of [...new Set(matches)]) {
        violations.push({
          code: "PAYMENT_GATEWAY_RISK",
          severity: "CRITICAL",
          matched: m,
          advice: p.advice,
        });
      }
    }
  }

  for (const p of PROVIDER_LEAK_PATTERNS) {
    const matches = plain.match(p.re);
    if (matches) {
      for (const m of [...new Set(matches)]) {
        violations.push({
          code: "PROVIDER_LEAK",
          severity: "CRITICAL",
          matched: m,
          advice: p.advice,
        });
      }
    }
  }

  if (options?.checkClientSecrets) {
    for (const p of CLIENT_SECRET_PATTERNS) {
      const matches = plain.match(p.re);
      if (matches) {
        for (const m of [...new Set(matches)]) {
          violations.push({
            code: "AI_SECRET_LEAK",
            severity: "CRITICAL",
            matched: m,
            advice: p.advice,
          });
        }
      }
    }
  }

  return {
    passed: violations.filter((v) => v.severity === "CRITICAL").length === 0,
    violations,
  };
}

export function sanitizeClientReportSecrets(text: string): string {
  return text
    .replace(/\b(botas-litellm|litellm|botas_ai|onaytr_ai|pgvector)\b/gi, "yapay zeka analiz altyapımız")
    .replace(/\b(dataforseo|serpbear)\b/gi, "arama motoru veri sistemimiz")
    .replace(/\b(r10\.net|r10|whitepress|collaborator\.pro)\b/gi, "seçkin dış dijital yayın ağı")
    .replace(/\b(5sim|herosms|hero-sms)\b/gi, "global GSM operatör ağımız");
}

export function computeTextBigramSimilarity(a: string, b: string): number {
  const clean = (s: string) =>
    s
      .replace(/<[^>]+>/g, " ")
      .toLocaleLowerCase("tr-TR")
      .replace(/[^a-zçğıöşü0-9\s]/g, " ")
      .split(/\s+/)
      .filter((w) => w.length > 2);

  const wordsA = clean(a);
  const wordsB = clean(b);
  if (wordsA.length < 4 || wordsB.length < 4) return 0;

  const setA = new Set<string>();
  const setB = new Set<string>();
  for (let i = 0; i < wordsA.length - 1; i++) setA.add(`${wordsA[i]} ${wordsA[i + 1]}`);
  for (let i = 0; i < wordsB.length - 1; i++) setB.add(`${wordsB[i]} ${wordsB[i + 1]}`);

  let inter = 0;
  for (const bg of setA) {
    if (setB.has(bg)) inter++;
  }
  const union = setA.size + setB.size - inter;
  return union === 0 ? 0 : Math.round((inter / union) * 10000) / 100;
}
