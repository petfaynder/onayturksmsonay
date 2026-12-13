import {
  callLiteLlmChat,
  callLiteLlmEmbedding,
  type AmuraAiRole,
  type LiteLlmCallResult,
} from "./litellm-client";
import { listAmuraRules, searchSeoMemories } from "./amura-pgvector";
import { AMURA_SEO_PLAYBOOKS, ensureDefaultGovernanceSeeded } from "./amura-governance";
import { checkAmuraSeoCompliance, type ComplianceReport } from "./seo-compliance";

export interface RunAmuraAiParams {
  playbookKey: keyof typeof AMURA_SEO_PLAYBOOKS | string;
  roleOverride?: AmuraAiRole;
  explicitModels?: Array<{ alias: string; provider: string }>;
  excludeProviders?: string[];
  clusterName?: string;
  userPrompt: string;
  extraSystemPrompt?: string;
  temperature?: number;
  maxTokens?: number;
  expectJson?: boolean;
  enforceCompliance?: boolean;
  checkClientSecrets?: boolean;
}

export interface RunAmuraAiResult extends LiteLlmCallResult {
  compliance: ComplianceReport;
  injectedRulesCount: number;
  injectedMemoriesCount: number;
}

/**
 * TEK KAPILI ONAYTR AI MOTORU (`runAmuraAI`)
 * 5 sağlayıcılı LiteLLM zincirinden hangi model çağrılırsa çağrılsın;
 * 3 seviyeli kurallar, GOOD/BAD kalibrasyon örnekleri ve 768-boyutlu `pgvector` kalıcı hafızası
 * sistem promptuna otomatik enjekte edilir ve çıktı Katman-A Yasal/PayTR/Sağlayıcı Gizlilik kapısından geçer.
 */
export async function runAmuraAI(params: RunAmuraAiParams): Promise<RunAmuraAiResult> {
  await ensureDefaultGovernanceSeeded();

  const playbook = AMURA_SEO_PLAYBOOKS[params.playbookKey];
  const role: AmuraAiRole = params.roleOverride || playbook?.role || "chat-model";

  const rules = await listAmuraRules(params.playbookKey).catch(() => []);

  let memoriesSummary = "";
  let injectedMemoriesCount = 0;
  try {
    const emb = await callLiteLlmEmbedding(`${params.clusterName || ""} ${params.userPrompt.slice(0, 400)}`);
    const memories = (
      await searchSeoMemories({
        queryEmbedding: emb.embedding,
        clusterName: params.clusterName,
        limit: 12,
      })
    )
      .filter((m) => ["RANK_WIN", "WILDCARD_WIN", "GOOGLE_SEO_UPDATE"].includes(m.category))
      .slice(0, 5);
    injectedMemoriesCount = memories.length;
    if (memories.length > 0) {
      memoriesSummary = [
        "=== ONAYTR KALICI SEO & GEO SAHA HAFIZASI (ÖĞRENİLMİŞ GERÇEKLER) ===",
        ...memories.map((m, i) => `${i + 1}. [${m.category} / ${m.clusterName}] ${m.summary}`),
      ].join("\n");
    }
  } catch {
    // pgvector ulaşılamazsa akışı durdurma
  }

  const doRules = rules.filter((r) => r.ruleType === "DO" || r.ruleType === "THRESHOLD");
  const dontRules = rules.filter((r) => r.ruleType === "DONT" || r.ruleType === "EXCLUSION");
  const goodExamples = rules.filter((r) => r.ruleType === "GOOD_EXAMPLE").slice(0, 3);
  const badExamples = rules.filter((r) => r.ruleType === "BAD_EXAMPLE").slice(0, 3);

  const systemParts: string[] = [
    "ÖNCELİKLİ KURAL: Doğrulanmamış istatistik, yüzde, araştırma sonucu veya sahte vaat UYDURMA. Emin olmadığın sayısal bilgiyi yazma.",
    "",
    playbook?.systemPrompt ||
      "Sen OnayTR Türkiye kurumsal sanal numara, SMS doğrulama ve geliştirici API platformu için çalışan kıdemli SEO ve GEO uzmanısın.",
    "",
    "=== ZORUNLU YAPILACAKLAR (DO & EŞİKLER) ===",
    ...doRules.map((r) => `- ${r.title}: ${r.content}`),
    "",
    "=== KESİN YASAKLAR (DONT & ANAYASA) ===",
    ...dontRules.map((r) => `- ${r.title}: ${r.content}`),
  ];

  if (goodExamples.length > 0) {
    systemParts.push(
      "",
      "=== KANITLANMIŞ BAŞARILI ÖRNEKLER (BÖYLE YAP) ===",
      ...goodExamples.map((g) => `- ${g.title}: ${g.content}`)
    );
  }
  if (badExamples.length > 0) {
    systemParts.push(
      "",
      "=== SIRA DÜŞÜREN HATALI ÖRNEKLER (BÖYLE YAPMA) ===",
      ...badExamples.map((b) => `- ${b.title}: ${b.content}`)
    );
  }
  if (memoriesSummary) {
    systemParts.push("", memoriesSummary);
  }
  if (params.extraSystemPrompt) {
    systemParts.push("", params.extraSystemPrompt);
  }

  const systemPrompt = systemParts.join("\n");

  const firstCall = await callLiteLlmChat({
    role,
    explicitModels: params.explicitModels,
    excludeProviders: params.excludeProviders,
    messages: [
      { role: "system", content: systemPrompt },
      { role: "user", content: params.userPrompt },
    ],
    temperature: params.temperature ?? 0.35,
    maxTokens: params.maxTokens ?? 2800,
    responseFormatJson: params.expectJson,
  });

  if (!firstCall.ok) {
    return {
      ...firstCall,
      compliance: { passed: true, violations: [] },
      injectedRulesCount: rules.length,
      injectedMemoriesCount,
    };
  }

  const enforce = params.enforceCompliance !== false;
  let finalCall = firstCall;
  let compliance = enforce
    ? checkAmuraSeoCompliance(firstCall.text, { checkClientSecrets: params.checkClientSecrets })
    : { passed: true, violations: [] };

  for (let attempt = 0; enforce && !compliance.passed && attempt < 2; attempt++) {
    const violationNotes = compliance.violations
      .map((v) => `- "${v.matched}" -> ${v.advice}`)
      .join("\n");
    const retry = await callLiteLlmChat({
      role,
      explicitModels: params.explicitModels,
      excludeProviders: params.excludeProviders,
      messages: [
        { role: "system", content: systemPrompt },
        { role: "user", content: params.userPrompt },
        { role: "assistant", content: finalCall.text },
        {
          role: "user",
          content: `UYARI: Yukarıdaki çıktıda Katman-A Anayasa ihlalleri bulundu:\n${violationNotes}\nLütfen bu ifadeleri tamamen temizleyip aynı formatta eksiksiz yeniden üret.`,
        },
      ],
      temperature: 0.2,
      maxTokens: params.maxTokens ?? 2800,
      responseFormatJson: params.expectJson,
    });
    if (!retry.ok) break;
    finalCall = retry;
    compliance = checkAmuraSeoCompliance(retry.text, {
      checkClientSecrets: params.checkClientSecrets,
    });
  }

  if (enforce && !compliance.passed) {
    return {
      ...finalCall,
      ok: false,
      text: "",
      error: `Uyumluluk ihlali giderilemedi: ${compliance.violations
        .slice(0, 3)
        .map((v) => v.matched)
        .join(", ")}`,
      compliance,
      injectedRulesCount: rules.length,
      injectedMemoriesCount,
    };
  }

  return {
    ...finalCall,
    compliance,
    injectedRulesCount: rules.length,
    injectedMemoriesCount,
  };
}

export function extractJsonFromAiText<T>(raw: string): T | null {
  const cleaned = raw
    .trim()
    .replace(/^```json\s*/i, "")
    .replace(/^```\s*/i, "")
    .replace(/```\s*$/i, "")
    .trim();

  const tryParse = (s: string): T | null => {
    try {
      return JSON.parse(s) as T;
    } catch {
      try {
        const sanitized = s.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, " ");
        return JSON.parse(sanitized) as T;
      } catch {
        return null;
      }
    }
  };

  const direct = tryParse(cleaned);
  if (direct) return direct;

  const startObj = cleaned.indexOf("{");
  const endObj = cleaned.lastIndexOf("}");
  if (startObj >= 0 && endObj > startObj) {
    const sub = tryParse(cleaned.slice(startObj, endObj + 1));
    if (sub) return sub;
  }

  const startArr = cleaned.indexOf("[");
  const endArr = cleaned.lastIndexOf("]");
  if (startArr >= 0 && endArr > startArr) {
    const sub = tryParse(cleaned.slice(startArr, endArr + 1));
    if (sub) return sub;
  }

  return null;
}
