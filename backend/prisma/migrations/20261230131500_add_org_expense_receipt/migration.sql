-- AlterTable
ALTER TABLE "organization_expenses"
    ADD COLUMN "receipt_key" TEXT,
    ADD COLUMN "receipt_file_name" VARCHAR(180),
    ADD COLUMN "receipt_mime_type" VARCHAR(100),
    ADD COLUMN "receipt_file_size" INTEGER;

-- CreateIndex
CREATE UNIQUE INDEX "organization_expenses_receipt_key_key" ON "organization_expenses"("receipt_key");
