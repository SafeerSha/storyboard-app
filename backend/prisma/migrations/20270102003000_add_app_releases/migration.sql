-- CreateTable
CREATE TABLE IF NOT EXISTS "app_releases" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "version" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "summary" TEXT,
    "changes" JSONB NOT NULL DEFAULT '[]',
    "audience" TEXT NOT NULL DEFAULT 'all',
    "status" TEXT NOT NULL DEFAULT 'draft',
    "released_at" TIMESTAMPTZ,
    "created_by_id" UUID,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "app_releases_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "app_releases_version_key" UNIQUE ("version"),
    CONSTRAINT "app_releases_audience_check" CHECK ("audience" IN ('all', 'internal', 'client', 'team')),
    CONSTRAINT "app_releases_status_check" CHECK ("status" IN ('draft', 'published')),
    CONSTRAINT "app_releases_created_by_id_fkey" FOREIGN KEY ("created_by_id") REFERENCES "freelancer_profiles"("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateIndex
CREATE INDEX IF NOT EXISTS "idx_app_releases_status_released" ON "app_releases"("status", "released_at" DESC);

-- CreateIndex
CREATE INDEX IF NOT EXISTS "idx_app_releases_audience_status" ON "app_releases"("audience", "status");
