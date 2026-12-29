-- Enable pgvector extension (requires pgvector installed on the PostgreSQL server)
CREATE EXTENSION IF NOT EXISTS vector;

-- Create unified vector search embeddings table
CREATE TABLE IF NOT EXISTS "search_embeddings" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "project_id" UUID,
    "entity_type" TEXT NOT NULL,
    "entity_id" UUID NOT NULL,
    "chunk_index" INTEGER NOT NULL DEFAULT 0,
    "visibility" TEXT NOT NULL DEFAULT 'internal',
    "content" TEXT NOT NULL,
    "content_hash" TEXT NOT NULL,
    "embedding" vector(768),
    "updated_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "search_embeddings_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "search_embeddings_project_id_fkey"
      FOREIGN KEY ("project_id") REFERENCES "projects"("id")
      ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "chk_search_embeddings_visibility"
      CHECK ("visibility" IN ('internal', 'client'))
);

-- One row per (entity_type, entity_id, chunk_index) for idempotent upserts
CREATE UNIQUE INDEX IF NOT EXISTS "uq_search_embeddings_entity_chunk"
    ON "search_embeddings"("entity_type", "entity_id", "chunk_index");

-- Pre-filter index for tenant/project-scoped queries
CREATE INDEX IF NOT EXISTS "idx_search_embeddings_project_type"
    ON "search_embeddings"("project_id", "entity_type");

-- HNSW index for fast cosine similarity search
CREATE INDEX IF NOT EXISTS "idx_search_embeddings_hnsw"
    ON "search_embeddings" USING hnsw ("embedding" vector_cosine_ops);
