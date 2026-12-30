-- CreateTable
CREATE TABLE "organization_expenses" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "title" VARCHAR(160) NOT NULL,
    "category" VARCHAR(32) NOT NULL,
    "amount" DECIMAL(12,2) NOT NULL,
    "currency" VARCHAR(10) NOT NULL DEFAULT 'INR',
    "expense_date" DATE NOT NULL,
    "vendor" VARCHAR(120),
    "billing_cycle" VARCHAR(20) NOT NULL DEFAULT 'one_time',
    "renewal_date" DATE,
    "project_id" UUID,
    "paid_by_user_id" UUID,
    "paid_by_name" VARCHAR(120),
    "reimbursement_status" VARCHAR(24) NOT NULL DEFAULT 'company',
    "notes" TEXT,
    "created_by_id" UUID,
    "created_by_name" VARCHAR(120),
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "organization_expenses_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "chk_org_expenses_amount_positive" CHECK ("amount" > 0),
    CONSTRAINT "chk_org_expenses_category" CHECK ("category" IN ('domain', 'vps', 'hosting', 'saas', 'travel', 'hardware', 'marketing', 'office', 'legal', 'other')),
    CONSTRAINT "chk_org_expenses_currency" CHECK ("currency" IN ('INR', 'USD', 'EUR', 'GBP', 'AED')),
    CONSTRAINT "chk_org_expenses_billing_cycle" CHECK ("billing_cycle" IN ('one_time', 'monthly', 'yearly')),
    CONSTRAINT "chk_org_expenses_reimbursement_status" CHECK ("reimbursement_status" IN ('company', 'pending', 'reimbursed'))
);

-- CreateIndex
CREATE INDEX "idx_org_expenses_org_date" ON "organization_expenses"("organization_id", "expense_date" DESC);

-- CreateIndex
CREATE INDEX "idx_org_expenses_org_category" ON "organization_expenses"("organization_id", "category");

-- CreateIndex
CREATE INDEX "idx_org_expenses_org_renewal" ON "organization_expenses"("organization_id", "renewal_date");

-- CreateIndex
CREATE INDEX "idx_org_expenses_created_by" ON "organization_expenses"("created_by_id");

-- AddForeignKey
ALTER TABLE "organization_expenses" ADD CONSTRAINT "organization_expenses_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "organization_expenses" ADD CONSTRAINT "organization_expenses_project_id_fkey" FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "organization_expenses" ADD CONSTRAINT "organization_expenses_paid_by_user_id_fkey" FOREIGN KEY ("paid_by_user_id") REFERENCES "freelancer_profiles"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "organization_expenses" ADD CONSTRAINT "organization_expenses_created_by_id_fkey" FOREIGN KEY ("created_by_id") REFERENCES "freelancer_profiles"("id") ON DELETE SET NULL ON UPDATE CASCADE;
