import crypto from "crypto";
import prisma from "@/lib/db";
import { buildServiceSeoSlug } from "@/lib/seo-utils";
import {
  AMURA_ROLE_CHAINS,
  callLiteLlmChat,
  callLiteLlmEmbedding,
  fetchLiteLlmModelsInfo,
  type AmuraAiRole,
} from "./litellm-client";
import {
  ensureAmuraAiSchema,
  getContentEmbeddingHashes,
  getPgVectorHealth,
  recordModelHealthSnapshot,
  upsertContentEmbedding,
  type SeoEntityType,
} from "./amura-pgvector";

export interface RoleHealthResult {
  role: AmuraAiRole;
  label: string;
  ok: boolean;
  modelUsed: string;
  provider: string;
  latencyMs: number;
  error?: string;
}

export interface WatchdogReport {
  checkedAt: string;
  litellmReachable: boolean;
  registeredModelsCount: number;
  providerBreakdown: Record<string, number>;
  pgvector: Awaited<ReturnType<typeof getPgVectorHealth>>;
  roleChecks: RoleHealthResult[];
}

export async function runModelWatchdogCheck(pingModels = false): Promise<WatchdogReport> {
  const [info, pgvector] = await Promise.all([
    fetchLiteLlmModelsInfo(),
    getPgVectorHealth(),
  ]);

  const providerBreakdown: Record<string, number> = {
    anthropic: 0,
    google: 0,
    nvidia: 0,
    groq: 0,
    cloudflare: 0,
  };
  for (const m of info.models) {
    providerBreakdown[m.provider] = (providerBreakdown[m.provider] || 0) + 1;
  }

  const roleChecks: RoleHealthResult[] = [];
  const rolesToCheck: AmuraAiRole[] = [
    "document-generator",
    "reasoning-model",
    "chat-model",
    "fast-model",
    "embedding-model",
  ];

  if (pingModels) {
    for (const role of rolesToCheck) {
      const chain = AMURA_ROLE_CHAINS[role];
      if (role === "embedding-model") {
        const started = Date.now();
        const res = await callLiteLlmEmbedding("OnayTR WhatsApp SMS onay sanal numara");
        const latencyMs = Date.now() - started;
        const ok = res.modelUsed !== "local-trigram-768";
        roleChecks.push({
          role,
          label: chain.label,
          ok,
          modelUsed: res.modelUsed,
          provider: ok ? "litellm" : "local-fallback",
          latencyMs,
        });
        await recordModelHealthSnapshot({
          id: `wd-${role}-${Date.now()}`,
          modelAlias: res.modelUsed,
          provider: ok ? "litellm" : "local-fallback",
          status: ok ? "HEALTHY" : "FALLBACK",
          latencyMs,
        }).catch(() => {});
      } else {
        const res = await callLiteLlmChat({
          role,
          messages: [{ role: "user", content: "Sadece OK yaz." }],
          maxTokens: 12,
          temperature: 0,
          timeoutMs: 12000,
        });
        roleChecks.push({
          role,
          label: chain.label,
          ok: res.ok,
          modelUsed: res.modelUsed,
          provider: res.provider,
          latencyMs: res.latencyMs,
          error: res.error,
        });
        await recordModelHealthSnapshot({
          id: `wd-${role}-${Date.now()}`,
          modelAlias: res.modelUsed,
          provider: res.provider,
          status: res.ok ? "HEALTHY" : "DOWN",
          latencyMs: res.latencyMs,
          errorText: res.error,
        }).catch(() => {});
      }
    }
  } else {
    for (const role of rolesToCheck) {
      const chain = AMURA_ROLE_CHAINS[role];
      roleChecks.push({
        role,
        label: chain.label,
        ok: info.reachable,
        modelUsed: chain.candidates[0].alias,
        provider: chain.candidates[0].provider,
        latencyMs: 0,
      });
    }
  }

  return {
    checkedAt: new Date().toISOString(),
    litellmReachable: info.reachable,
    registeredModelsCount: info.totalModels,
    providerBreakdown,
    pgvector,
    roleChecks,
  };
}

const stripHtml = (html: string | null | undefined, max = 700) =>
  (html || "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim().slice(0, max);

export async function indexContentNow(params: {
  entityType: SeoEntityType;
  entityId: string;
  url: string;
  title: string;
  bodyText: string;
}): Promise<boolean> {
  try {
    const text = `${params.title} ${params.bodyText}`.trim();
    const contentHash = crypto.createHash("sha256").update(text).digest("hex");
    const { embedding, modelUsed } = await callLiteLlmEmbedding(text);
    if (modelUsed === "local-trigram-768") return false;
    return await upsertContentEmbedding({
      entityType: params.entityType,
      entityId: params.entityId,
      url: params.url,
      title: params.title.slice(0, 250),
      contentHash,
      embedding,
    });
  } catch {
    return false;
  }
}

export async function reIndexAllAmuraEmbeddings(maxServices = 200, maxNewPerRun = 300): Promise<{
  ok: boolean;
  indexedCategories: number;
  indexedBrands: number;
  indexedCollections: number;
  indexedBlogs: number;
  indexedProducts: number;
  error?: string;
}> {
  const init = await ensureAmuraAiSchema();
  if (!init.ok) {
    return {
      ok: false,
      indexedCategories: 0,
      indexedBrands: 0,
      indexedCollections: 0,
      indexedBlogs: 0,
      indexedProducts: 0,
      error: init.error || "pgvector bağlantısı hazır değil.",
    };
  }

  const [services, countries, collections, blogs] = await Promise.all([
    prisma.service.findMany({
      where: { isActive: true },
      orderBy: { sortOrder: "asc" },
      take: maxServices,
      select: { id: true, providerCode: true, slug: true, name: true, seoDescription: true, metaDescription: true },
    }),
    prisma.country.findMany({
      where: { isActive: true },
      take: 100,
      select: { id: true, providerCode: true, slug: true, name: true, seoDescription: true },
    }),
    prisma.seoCollectionPage.findMany({
      where: { isActive: true },
      take: 100,
      select: { id: true, slug: true, title: true, focusKeyword: true },
    }),
    prisma.blogPost.findMany({
      where: { status: "PUBLISHED" },
      take: 250,
      select: { id: true, slug: true, title: true, excerpt: true, focusKeyword: true, contentHtml: true },
    }),
  ]);

  let indexedServices = 0;
  let indexedCountries = 0;
  let indexedCollections = 0;
  let indexedBlogs = 0;

  const existingHashes = await getContentEmbeddingHashes().catch(() => new Map<string, string>());
  type PendingEmbedItem = {
    entityType: SeoEntityType;
    entityId: string;
    url: string;
    title: string;
    text: string;
    contentHash: string;
  };

  const queue: PendingEmbedItem[] = [];
  const enqueueIfChanged = (
    entityType: SeoEntityType,
    entityId: string,
    url: string,
    title: string,
    bodyText: string
  ) => {
    if (queue.length >= maxNewPerRun) return;
    const text = `${title} ${bodyText}`.trim();
    const contentHash = crypto.createHash("sha256").update(text).digest("hex");
    if (existingHashes.get(`${entityType}:${entityId}`) === contentHash) return;
    queue.push({ entityType, entityId, url, title, text, contentHash });
  };

  // Prioritize blogs & collections first so newly published guides/collections are always indexed immediately
  for (const post of blogs) {
    enqueueIfChanged(
      "BLOG",
      post.id,
      `/blog/${post.slug}`,
      post.title,
      `${post.focusKeyword || ""} ${post.excerpt} ${stripHtml(post.contentHtml, 600)}`
    );
  }
  for (const col of collections) {
    enqueueIfChanged("COLLECTION", col.id, `/koleksiyon/${col.slug}`, col.title, col.focusKeyword);
  }
  for (const s of services) {
    const slug = buildServiceSeoSlug(s.providerCode, s.slug);
    enqueueIfChanged(
      "SERVICE",
      s.id,
      `/${slug}`,
      `${s.name} SMS Onay & Sanal Numara`,
      `${s.metaDescription || ""} ${stripHtml(s.seoDescription, 400)}`
    );
  }
  for (const c of countries) {
    enqueueIfChanged(
      "COUNTRY",
      c.id,
      `/services?country=${c.providerCode}`,
      `${c.name} Sanal Numara`,
      stripHtml(c.seoDescription, 350)
    );
  }

  const BATCH_CONCURRENCY = 8;
  for (let i = 0; i < queue.length; i += BATCH_CONCURRENCY) {
    const chunk = queue.slice(i, i + BATCH_CONCURRENCY);
    await Promise.all(
      chunk.map(async (item) => {
        const { embedding, modelUsed } = await callLiteLlmEmbedding(item.text);
        if (modelUsed === "local-trigram-768") return;
        const saved = await upsertContentEmbedding({
          entityType: item.entityType,
          entityId: item.entityId,
          url: item.url,
          title: item.title.slice(0, 250),
          contentHash: item.contentHash,
          embedding,
        });
        if (!saved) return;
        if (item.entityType === "SERVICE") indexedServices++;
        else if (item.entityType === "COUNTRY") indexedCountries++;
        else if (item.entityType === "COLLECTION") indexedCollections++;
        else if (item.entityType === "BLOG") indexedBlogs++;
      })
    );
  }

  return {
    ok: true,
    indexedCategories: indexedServices,
    indexedBrands: indexedCountries,
    indexedCollections,
    indexedBlogs,
    indexedProducts: indexedServices,
  };
}
