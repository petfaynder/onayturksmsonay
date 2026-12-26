import { Pool } from "pg";
import prisma from "@/lib/db";

/**
 * OnayTR İzole PostgreSQL pgvector Kalıcı Hafıza & Yönetişim Katmanı (`onaytr_ai` / `onaytr_seo`)
 * BOTAŞ ve AMURA veritabanlarına hiç dokunmadan `botas-postgres-pgvector:5432` üzerinde
 * kendi izole veritabanı/şemasını (`onaytr_seo`) ve 768-boyutlu HNSW indekslerini yönetir.
 * Eğer pgvector bağlantısı yoksa otomatik olarak MySQL `SiteSetting` fallback moduna geçer.
 */

export type SeoEntityType = "SERVICE" | "COUNTRY" | "COLLECTION" | "BLOG";

export interface AmuraAiRuleRecord {
  id: string;
  scope: "GLOBAL" | "MODULE" | "FEATURE";
  scopeKey: string;
  ruleType: "DO" | "DONT" | "EXCLUSION" | "THRESHOLD" | "GOOD_EXAMPLE" | "BAD_EXAMPLE";
  title: string;
  content: string;
  priority: number;
  isActive: boolean;
  source: string;
  updatedAt: string;
}

export interface AmuraSeoMemoryRecord {
  id: string;
  category: string;
  clusterName: string;
  summary: string;
  evidenceJson: Record<string, unknown>;
  confidence: number;
  isArchived: boolean;
  createdAt: string;
  similarity?: number;
}

export interface AmuraContentEmbeddingRecord {
  entityType: SeoEntityType;
  entityId: string;
  url: string;
  title: string;
  similarity: number;
}

const globalForPg = globalThis as unknown as {
  __onaytrPgPool?: Pool | null;
  __onaytrPgInitDone?: boolean;
  __onaytrPgLastError?: string | null;
};

export function getPgVectorConnectionUrl(): string | null {
  const explicit = (process.env.PGVECTOR_DATABASE_URL || "").trim();
  if (explicit.length > 10) return explicit;
  const primary = (process.env.DATABASE_URL || "").trim();
  if (primary.startsWith("postgres://") || primary.startsWith("postgresql://")) {
    return primary;
  }
  return null;
}

export function getPgPool(): Pool | null {
  const connUrl = getPgVectorConnectionUrl();
  if (!connUrl) return null;
  if (!globalForPg.__onaytrPgPool) {
    globalForPg.__onaytrPgPool = new Pool({
      connectionString: connUrl,
      max: 6,
      idleTimeoutMillis: 30000,
      connectionTimeoutMillis: 4500,
    });
  }
  return globalForPg.__onaytrPgPool;
}

export function formatVectorLiteral(vec: number[]): string {
  const fixed = vec.slice(0, 768);
  while (fixed.length < 768) fixed.push(0);
  return `[${fixed.map((n) => (Number.isFinite(n) ? Number(n).toFixed(6) : "0")).join(",")}]`;
}

export async function ensureAmuraAiSchema(): Promise<{ ok: boolean; mode: "pgvector" | "fallback"; error?: string }> {
  const pool = getPgPool();
  if (!pool) {
    return { ok: false, mode: "fallback", error: "PGVECTOR_DATABASE_URL tanımlı değil." };
  }
  if (globalForPg.__onaytrPgInitDone) {
    return { ok: true, mode: "pgvector" };
  }

  try {
    await pool.query(`CREATE EXTENSION IF NOT EXISTS vector;`);
    await pool.query(`CREATE SCHEMA IF NOT EXISTS onaytr_seo;`);

    await pool.query(`
      CREATE TABLE IF NOT EXISTS onaytr_seo.ai_rules (
        id TEXT PRIMARY KEY,
        scope VARCHAR(24) NOT NULL DEFAULT 'GLOBAL',
        scope_key VARCHAR(80) NOT NULL DEFAULT 'all',
        rule_type VARCHAR(24) NOT NULL DEFAULT 'DO',
        title VARCHAR(200) NOT NULL,
        content TEXT NOT NULL,
        priority INT NOT NULL DEFAULT 50,
        is_active BOOLEAN NOT NULL DEFAULT TRUE,
        source VARCHAR(48) NOT NULL DEFAULT 'SYSTEM',
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
    `);

    await pool.query(`
      CREATE TABLE IF NOT EXISTS onaytr_seo.seo_memories (
        id TEXT PRIMARY KEY,
        category VARCHAR(48) NOT NULL DEFAULT 'INSIGHT',
        cluster_name VARCHAR(120) NOT NULL DEFAULT 'genel',
        summary TEXT NOT NULL,
        evidence_json JSONB NOT NULL DEFAULT '{}'::jsonb,
        confidence NUMERIC(4,3) NOT NULL DEFAULT 0.800,
        is_archived BOOLEAN NOT NULL DEFAULT FALSE,
        embedding vector(768),
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
    `);

    await pool.query(`
      CREATE TABLE IF NOT EXISTS onaytr_seo.content_embeddings (
        entity_type VARCHAR(24) NOT NULL,
        entity_id VARCHAR(80) NOT NULL,
        url VARCHAR(255) NOT NULL,
        title VARCHAR(255) NOT NULL,
        content_hash VARCHAR(64) NOT NULL,
        embedding vector(768),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        PRIMARY KEY (entity_type, entity_id)
      );
    `);

    await pool.query(`
      CREATE TABLE IF NOT EXISTS onaytr_seo.model_health_snapshots (
        id TEXT PRIMARY KEY,
        model_alias VARCHAR(120) NOT NULL,
        provider VARCHAR(48) NOT NULL,
        status VARCHAR(24) NOT NULL,
        latency_ms INT NOT NULL DEFAULT 0,
        error_text TEXT,
        checked_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
    `);

    await pool.query(`
      CREATE INDEX IF NOT EXISTS idx_onaytr_seo_memories_hnsw
      ON onaytr_seo.seo_memories USING hnsw (embedding vector_cosine_ops);
    `);
    await pool.query(`
      CREATE INDEX IF NOT EXISTS idx_onaytr_content_embeddings_hnsw
      ON onaytr_seo.content_embeddings USING hnsw (embedding vector_cosine_ops);
    `);

    globalForPg.__onaytrPgInitDone = true;
    globalForPg.__onaytrPgLastError = null;
    return { ok: true, mode: "pgvector" };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    globalForPg.__onaytrPgLastError = msg;
    return { ok: false, mode: "fallback", error: msg };
  }
}

export async function getPgVectorHealth(): Promise<{
  connected: boolean;
  mode: "pgvector" | "fallback";
  memoriesCount: number;
  embeddingsCount: number;
  rulesCount: number;
  lastError?: string | null;
}> {
  const init = await ensureAmuraAiSchema();
  const pool = getPgPool();
  if (!init.ok || !pool) {
    const fallbackRules = await getFallbackRulesFromMySql();
    return {
      connected: false,
      mode: "fallback",
      memoriesCount: 0,
      embeddingsCount: 0,
      rulesCount: fallbackRules.length,
      lastError: init.error || globalForPg.__onaytrPgLastError,
    };
  }
  try {
    const [mem, emb, rul] = await Promise.all([
      pool.query(`SELECT COUNT(*)::int AS c FROM onaytr_seo.seo_memories WHERE is_archived = FALSE`),
      pool.query(`SELECT COUNT(*)::int AS c FROM onaytr_seo.content_embeddings`),
      pool.query(`SELECT COUNT(*)::int AS c FROM onaytr_seo.ai_rules WHERE is_active = TRUE`),
    ]);
    return {
      connected: true,
      mode: "pgvector",
      memoriesCount: mem.rows[0]?.c || 0,
      embeddingsCount: emb.rows[0]?.c || 0,
      rulesCount: rul.rows[0]?.c || 0,
      lastError: null,
    };
  } catch (err) {
    return {
      connected: false,
      mode: "fallback",
      memoriesCount: 0,
      embeddingsCount: 0,
      rulesCount: 0,
      lastError: err instanceof Error ? err.message : String(err),
    };
  }
}

async function getFallbackRulesFromMySql(): Promise<AmuraAiRuleRecord[]> {
  try {
    const row = await prisma.siteSetting.findUnique({ where: { key: "seo.ai.rules_fallback" } });
    if (Array.isArray(row?.valueJson)) {
      return row.valueJson as unknown as AmuraAiRuleRecord[];
    }
  } catch {
    // ignore
  }
  return [];
}

async function saveFallbackRulesToMySql(rules: AmuraAiRuleRecord[]): Promise<void> {
  await prisma.siteSetting.upsert({
    where: { key: "seo.ai.rules_fallback" },
    create: { key: "seo.ai.rules_fallback", group: "SEO", valueJson: rules as unknown as object },
    update: { valueJson: rules as unknown as object },
  });
}

export async function listAmuraRules(scopeKey?: string): Promise<AmuraAiRuleRecord[]> {
  const init = await ensureAmuraAiSchema();
  const pool = getPgPool();
  if (init.ok && pool) {
    const res = await pool.query(
      scopeKey
        ? `SELECT id, scope, scope_key, rule_type, title, content, priority, is_active, source, updated_at
           FROM onaytr_seo.ai_rules
           WHERE is_active = TRUE AND (scope = 'GLOBAL' OR scope_key = $1)
           ORDER BY priority DESC, updated_at DESC`
        : `SELECT id, scope, scope_key, rule_type, title, content, priority, is_active, source, updated_at
           FROM onaytr_seo.ai_rules
           ORDER BY is_active DESC, priority DESC, updated_at DESC`,
      scopeKey ? [scopeKey] : []
    );
    return res.rows.map((r) => ({
      id: r.id,
      scope: r.scope,
      scopeKey: r.scope_key,
      ruleType: r.rule_type,
      title: r.title,
      content: r.content,
      priority: Number(r.priority),
      isActive: Boolean(r.is_active),
      source: r.source,
      updatedAt: new Date(r.updated_at).toISOString(),
    }));
  }
  const all = await getFallbackRulesFromMySql();
  if (!scopeKey) return all;
  return all.filter((r) => r.isActive && (r.scope === "GLOBAL" || r.scopeKey === scopeKey));
}

export async function upsertAmuraRule(rule: Omit<AmuraAiRuleRecord, "updatedAt">): Promise<void> {
  const init = await ensureAmuraAiSchema();
  const pool = getPgPool();
  if (init.ok && pool) {
    await pool.query(
      `INSERT INTO onaytr_seo.ai_rules (id, scope, scope_key, rule_type, title, content, priority, is_active, source, updated_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,NOW())
       ON CONFLICT (id) DO UPDATE SET
         scope = EXCLUDED.scope,
         scope_key = EXCLUDED.scope_key,
         rule_type = EXCLUDED.rule_type,
         title = EXCLUDED.title,
         content = EXCLUDED.content,
         priority = EXCLUDED.priority,
         is_active = EXCLUDED.is_active,
         source = EXCLUDED.source,
         updated_at = NOW()`,
      [
        rule.id,
        rule.scope,
        rule.scopeKey,
        rule.ruleType,
        rule.title,
        rule.content,
        rule.priority,
        rule.isActive,
        rule.source,
      ]
    );
    return;
  }
  const all = await getFallbackRulesFromMySql();
  const idx = all.findIndex((r) => r.id === rule.id);
  const record: AmuraAiRuleRecord = { ...rule, updatedAt: new Date().toISOString() };
  if (idx >= 0) all[idx] = record;
  else all.unshift(record);
  await saveFallbackRulesToMySql(all.slice(0, 120));
}

export async function deleteAmuraRule(id: string): Promise<void> {
  const init = await ensureAmuraAiSchema();
  const pool = getPgPool();
  if (init.ok && pool) {
    await pool.query(`DELETE FROM onaytr_seo.ai_rules WHERE id = $1`, [id]);
    return;
  }
  const all = await getFallbackRulesFromMySql();
  await saveFallbackRulesToMySql(all.filter((r) => r.id !== id));
}

export async function saveSeoMemory(params: {
  id: string;
  category: string;
  clusterName: string;
  summary: string;
  evidenceJson?: Record<string, unknown>;
  confidence?: number;
  embedding?: number[] | null;
}): Promise<void> {
  const init = await ensureAmuraAiSchema();
  const pool = getPgPool();
  if (!init.ok || !pool) {
    try {
      const row = await prisma.siteSetting.findUnique({ where: { key: "seo.ai.memories_fallback" } });
      const existing = Array.isArray(row?.valueJson)
        ? (row.valueJson as unknown as AmuraSeoMemoryRecord[])
        : [];
      const next: AmuraSeoMemoryRecord[] = [
        {
          id: params.id,
          category: params.category,
          clusterName: params.clusterName,
          summary: params.summary,
          evidenceJson: params.evidenceJson || {},
          confidence: params.confidence ?? 0.85,
          isArchived: false,
          createdAt: new Date().toISOString(),
        },
        ...existing.filter((m) => m.id !== params.id),
      ].slice(0, 150);
      await prisma.siteSetting.upsert({
        where: { key: "seo.ai.memories_fallback" },
        create: { key: "seo.ai.memories_fallback", group: "SEO", valueJson: next as unknown as object },
        update: { valueJson: next as unknown as object },
      });
    } catch {
      // ignore
    }
    return;
  }

  const vecLit = params.embedding ? formatVectorLiteral(params.embedding) : null;
  await pool.query(
    `INSERT INTO onaytr_seo.seo_memories
      (id, category, cluster_name, summary, evidence_json, confidence, is_archived, embedding, updated_at)
     VALUES ($1,$2,$3,$4,$5::jsonb,$6,FALSE,$7::vector,NOW())
     ON CONFLICT (id) DO UPDATE SET
      category = EXCLUDED.category,
      cluster_name = EXCLUDED.cluster_name,
      summary = EXCLUDED.summary,
      evidence_json = EXCLUDED.evidence_json,
      confidence = EXCLUDED.confidence,
      is_archived = FALSE,
      embedding = COALESCE(EXCLUDED.embedding, onaytr_seo.seo_memories.embedding),
      updated_at = NOW()`,
    [
      params.id,
      params.category,
      params.clusterName,
      params.summary,
      JSON.stringify(params.evidenceJson || {}),
      params.confidence ?? 0.85,
      vecLit,
    ]
  );
}

export async function archiveNonExecutableResearchMemories(): Promise<number> {
  const init = await ensureAmuraAiSchema();
  const pool = getPgPool();
  if (!init.ok || !pool) return 0;
  try {
    const res = await pool.query(
      `UPDATE onaytr_seo.seo_memories
       SET is_archived = TRUE, updated_at = NOW()
       WHERE is_archived = FALSE
         AND category = 'GOOGLE_SEO_UPDATE'
         AND (
           cluster_name = 'technical'
           OR summary ~* '(search console api|api yenilik|yapılandırılmış veri \\(schema\\)|json-ld|shopify|wordpress|robots\\.txt|sunucu|eklenti)'
         )`
    );
    return res.rowCount ?? 0;
  } catch {
    return 0;
  }
}

export async function searchSeoMemories(params: {
  queryEmbedding?: number[] | null;
  clusterName?: string;
  limit?: number;
}): Promise<AmuraSeoMemoryRecord[]> {
  const limit = params.limit ?? 6;
  const init = await ensureAmuraAiSchema();
  const pool = getPgPool();
  if (!init.ok || !pool) {
    try {
      const row = await prisma.siteSetting.findUnique({ where: { key: "seo.ai.memories_fallback" } });
      const existing = Array.isArray(row?.valueJson)
        ? (row.valueJson as unknown as AmuraSeoMemoryRecord[])
        : [];
      return existing
        .filter((m) => !m.isArchived && (!params.clusterName || m.clusterName === params.clusterName))
        .slice(0, limit);
    } catch {
      return [];
    }
  }

  if (params.queryEmbedding && params.queryEmbedding.length > 0) {
    const vecLit = formatVectorLiteral(params.queryEmbedding);
    const res = await pool.query(
      `SELECT id, category, cluster_name, summary, evidence_json, confidence, is_archived, created_at,
              1 - (embedding <=> $1::vector) AS similarity
       FROM onaytr_seo.seo_memories
       WHERE is_archived = FALSE AND embedding IS NOT NULL
       ORDER BY embedding <=> $1::vector ASC
       LIMIT $2`,
      [vecLit, limit]
    );
    return res.rows.map((r) => ({
      id: r.id,
      category: r.category,
      clusterName: r.cluster_name,
      summary: r.summary,
      evidenceJson: r.evidence_json || {},
      confidence: Number(r.confidence),
      isArchived: Boolean(r.is_archived),
      createdAt: new Date(r.created_at).toISOString(),
      similarity: Number(r.similarity || 0),
    }));
  }

  const res = await pool.query(
    `SELECT id, category, cluster_name, summary, evidence_json, confidence, is_archived, created_at
     FROM onaytr_seo.seo_memories
     WHERE is_archived = FALSE
     ORDER BY created_at DESC
     LIMIT $1`,
    [limit]
  );
  return res.rows.map((r) => ({
    id: r.id,
    category: r.category,
    clusterName: r.cluster_name,
    summary: r.summary,
    evidenceJson: r.evidence_json || {},
    confidence: Number(r.confidence),
    isArchived: Boolean(r.is_archived),
    createdAt: new Date(r.created_at).toISOString(),
  }));
}

export async function upsertContentEmbedding(params: {
  entityType: SeoEntityType;
  entityId: string;
  url: string;
  title: string;
  contentHash: string;
  embedding: number[];
}): Promise<boolean> {
  const init = await ensureAmuraAiSchema();
  const pool = getPgPool();
  if (!init.ok || !pool) return false;
  const vecLit = formatVectorLiteral(params.embedding);
  await pool.query(
    `INSERT INTO onaytr_seo.content_embeddings
      (entity_type, entity_id, url, title, content_hash, embedding, updated_at)
     VALUES ($1,$2,$3,$4,$5,$6::vector,NOW())
     ON CONFLICT (entity_type, entity_id) DO UPDATE SET
      url = EXCLUDED.url,
      title = EXCLUDED.title,
      content_hash = EXCLUDED.content_hash,
      embedding = EXCLUDED.embedding,
      updated_at = NOW()`,
    [params.entityType, params.entityId, params.url, params.title, params.contentHash, vecLit]
  );
  return true;
}

export async function getContentEmbeddingHashes(): Promise<Map<string, string>> {
  const init = await ensureAmuraAiSchema();
  const pool = getPgPool();
  const out = new Map<string, string>();
  if (!init.ok || !pool) return out;
  const res = await pool.query(
    `SELECT entity_type, entity_id, content_hash FROM onaytr_seo.content_embeddings WHERE embedding IS NOT NULL`
  );
  for (const r of res.rows) out.set(`${r.entity_type}:${r.entity_id}`, String(r.content_hash || ""));
  return out;
}

export async function findSimilarContent(params: {
  embedding: number[];
  entityTypes?: SeoEntityType[];
  limit?: number;
  excludeUrl?: string;
}): Promise<AmuraContentEmbeddingRecord[]> {
  const init = await ensureAmuraAiSchema();
  const pool = getPgPool();
  if (!init.ok || !pool) return [];
  const vecLit = formatVectorLiteral(params.embedding);
  const limit = params.limit ?? 5;
  const hasTypes = params.entityTypes && params.entityTypes.length > 0;

  const res = await pool.query(
    hasTypes
      ? `SELECT entity_type, entity_id, url, title, 1 - (embedding <=> $1::vector) AS similarity
         FROM onaytr_seo.content_embeddings
         WHERE embedding IS NOT NULL AND entity_type = ANY($2::text[]) AND ($3::text IS NULL OR url <> $3)
         ORDER BY embedding <=> $1::vector ASC
         LIMIT $4`
      : `SELECT entity_type, entity_id, url, title, 1 - (embedding <=> $1::vector) AS similarity
         FROM onaytr_seo.content_embeddings
         WHERE embedding IS NOT NULL AND ($2::text IS NULL OR url <> $2)
         ORDER BY embedding <=> $1::vector ASC
         LIMIT $3`,
    hasTypes
      ? [vecLit, params.entityTypes, params.excludeUrl || null, limit]
      : [vecLit, params.excludeUrl || null, limit]
  );

  return res.rows.map((r) => ({
    entityType: r.entity_type,
    entityId: r.entity_id,
    url: r.url,
    title: r.title,
    similarity: Number(r.similarity || 0),
  }));
}

export async function recordModelHealthSnapshot(params: {
  id: string;
  modelAlias: string;
  provider: string;
  status: string;
  latencyMs: number;
  errorText?: string | null;
}): Promise<void> {
  const init = await ensureAmuraAiSchema();
  const pool = getPgPool();
  if (!init.ok || !pool) return;
  await pool.query(
    `INSERT INTO onaytr_seo.model_health_snapshots
      (id, model_alias, provider, status, latency_ms, error_text, checked_at)
     VALUES ($1,$2,$3,$4,$5,$6,NOW())`,
    [
      params.id,
      params.modelAlias,
      params.provider,
      params.status,
      params.latencyMs,
      params.errorText || null,
    ]
  );
}
