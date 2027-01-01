-- CreateTable
CREATE TABLE "story_attachments" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "story_id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "file_url" TEXT NOT NULL,
    "file_key" TEXT,
    "file_type" TEXT,
    "file_size" BIGINT,
    "uploaded_by_id" UUID,
    "uploaded_by_name" TEXT,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "story_attachments_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "idx_story_attachments_story_id" ON "story_attachments"("story_id");

-- AddForeignKey
ALTER TABLE "story_attachments" ADD CONSTRAINT "story_attachments_story_id_fkey" FOREIGN KEY ("story_id") REFERENCES "stories"("id") ON DELETE CASCADE ON UPDATE CASCADE;
