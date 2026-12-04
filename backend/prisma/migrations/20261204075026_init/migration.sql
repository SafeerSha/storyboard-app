-- CreateTable
CREATE TABLE "freelancer_profiles" (
    "id" UUID NOT NULL,
    "name" TEXT,
    "full_name" TEXT,
    "email" TEXT NOT NULL,
    "password_hash" TEXT,
    "role" TEXT NOT NULL DEFAULT 'freelancer',
    "status" TEXT NOT NULL DEFAULT 'active',
    "email_from" TEXT,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "freelancer_profiles_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "password_reset_otps" (
    "id" UUID NOT NULL,
    "email" TEXT NOT NULL,
    "otp_hash" TEXT NOT NULL,
    "reset_token" TEXT,
    "expires_at" TIMESTAMPTZ NOT NULL,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "is_verified" BOOLEAN NOT NULL DEFAULT false,
    "verified_at" TIMESTAMPTZ,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "password_reset_otps_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "audit_logs" (
    "id" UUID NOT NULL,
    "action" TEXT NOT NULL,
    "actor_id" TEXT NOT NULL,
    "actor_type" TEXT NOT NULL,
    "actor_name" TEXT,
    "target_type" TEXT,
    "target_id" TEXT,
    "details" JSONB,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "audit_logs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "projects" (
    "id" UUID NOT NULL,
    "owner_id" UUID,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "status" TEXT NOT NULL DEFAULT 'active',
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "projects_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "epics" (
    "id" UUID NOT NULL,
    "project_id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "status" TEXT NOT NULL DEFAULT 'active',
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "priority" TEXT NOT NULL DEFAULT 'medium',
    "created_by_id" UUID,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "epics_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "stories" (
    "id" UUID NOT NULL,
    "project_id" UUID NOT NULL,
    "epic_id" UUID,
    "raw_requirement" TEXT,
    "title" TEXT NOT NULL,
    "description" TEXT NOT NULL DEFAULT '',
    "acceptance_criteria" JSONB NOT NULL DEFAULT '[]',
    "assumptions" JSONB NOT NULL DEFAULT '[]',
    "clarifications" JSONB NOT NULL DEFAULT '[]',
    "status" TEXT NOT NULL DEFAULT 'new',
    "feature_branch" TEXT,
    "pull_request_url" TEXT,
    "created_by_id" UUID,
    "team_review_status" TEXT NOT NULL DEFAULT 'pending',
    "team_approved_by_id" UUID,
    "team_approved_by_name" TEXT,
    "team_approved_at" TIMESTAMPTZ,
    "client_review_status" TEXT NOT NULL DEFAULT 'pending',
    "client_approved_by_id" UUID,
    "client_approved_by_name" TEXT,
    "client_approved_at" TIMESTAMPTZ,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "stories_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "story_comments" (
    "id" UUID NOT NULL,
    "story_id" UUID NOT NULL,
    "author_name" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "story_comments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "story_revisions" (
    "id" UUID NOT NULL,
    "story_id" UUID NOT NULL,
    "revision_number" INTEGER NOT NULL,
    "title" TEXT NOT NULL,
    "description" TEXT,
    "epic_id" UUID,
    "acceptance_criteria" JSONB,
    "assumptions" JSONB,
    "clarifications" JSONB,
    "status" TEXT NOT NULL,
    "snapshot" JSONB,
    "created_by" UUID,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "story_revisions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "share_links" (
    "id" UUID NOT NULL,
    "project_id" UUID NOT NULL,
    "token" TEXT NOT NULL,
    "expires_at" TIMESTAMPTZ,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "share_links_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "story_feedback_threads" (
    "id" UUID NOT NULL,
    "story_id" UUID NOT NULL,
    "section_type" TEXT NOT NULL,
    "item_id" TEXT,
    "item_text" TEXT,
    "status" TEXT NOT NULL DEFAULT 'open',
    "created_by_type" TEXT NOT NULL,
    "created_by_id" TEXT NOT NULL,
    "created_by_name" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "story_feedback_threads_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "story_feedback_messages" (
    "id" UUID NOT NULL,
    "thread_id" UUID NOT NULL,
    "author_type" TEXT NOT NULL,
    "author_id" TEXT NOT NULL,
    "author_name" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "story_feedback_messages_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "epic_feedback_threads" (
    "id" UUID NOT NULL,
    "epic_id" UUID NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'open',
    "created_by_type" TEXT NOT NULL,
    "created_by_id" TEXT NOT NULL,
    "created_by_name" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "epic_feedback_threads_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "epic_feedback_messages" (
    "id" UUID NOT NULL,
    "thread_id" UUID NOT NULL,
    "author_type" TEXT NOT NULL,
    "author_id" TEXT NOT NULL,
    "author_name" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "epic_feedback_messages_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "clients" (
    "id" UUID NOT NULL,
    "project_id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "email" TEXT,
    "login_id" VARCHAR(6) NOT NULL,
    "password_hash" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'active',
    "is_password_changed" BOOLEAN NOT NULL DEFAULT false,
    "password_changed_at" TIMESTAMPTZ,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "clients_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "client_sessions" (
    "id" UUID NOT NULL,
    "client_id" UUID NOT NULL,
    "token_hash" TEXT NOT NULL,
    "expires_at" TIMESTAMPTZ NOT NULL,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "client_sessions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "team_users" (
    "id" UUID NOT NULL,
    "project_id" UUID,
    "name" TEXT NOT NULL,
    "username" TEXT NOT NULL,
    "email" TEXT,
    "role" TEXT NOT NULL DEFAULT 'member',
    "password_hash" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'active',
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "team_users_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "team_sessions" (
    "id" UUID NOT NULL,
    "team_user_id" UUID NOT NULL,
    "token_hash" TEXT NOT NULL,
    "expires_at" TIMESTAMPTZ NOT NULL,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "team_sessions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "project_team_members" (
    "id" UUID NOT NULL,
    "project_id" UUID NOT NULL,
    "team_user_id" UUID NOT NULL,
    "assigned_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "assigned_by" UUID,

    CONSTRAINT "project_team_members_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "story_reviewers" (
    "id" UUID NOT NULL,
    "story_id" UUID NOT NULL,
    "team_user_id" UUID NOT NULL,
    "assigned_by" UUID,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "story_reviewers_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "project_notes" (
    "id" UUID NOT NULL,
    "project_id" UUID NOT NULL,
    "epic_id" UUID,
    "title" TEXT NOT NULL DEFAULT 'Untitled Note',
    "content" TEXT NOT NULL DEFAULT '',
    "tags" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "status" TEXT NOT NULL DEFAULT 'active',
    "images" JSONB NOT NULL DEFAULT '[]',
    "is_client_visible" BOOLEAN NOT NULL DEFAULT false,
    "converted_epic_id" UUID,
    "converted_at" TIMESTAMPTZ,
    "created_by_id" TEXT,
    "created_by_name" TEXT,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "project_notes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "project_meetings" (
    "id" UUID NOT NULL,
    "project_id" UUID NOT NULL,
    "title" TEXT NOT NULL,
    "agenda" TEXT NOT NULL,
    "meeting_type" TEXT NOT NULL,
    "platform" TEXT NOT NULL,
    "meeting_url" TEXT,
    "start_at" TIMESTAMPTZ NOT NULL,
    "end_at" TIMESTAMPTZ NOT NULL,
    "timezone" TEXT NOT NULL DEFAULT 'UTC',
    "invitation_message" TEXT,
    "internal_note" TEXT,
    "status" TEXT NOT NULL DEFAULT 'scheduled',
    "cancellation_reason" TEXT,
    "last_shared_at" TIMESTAMPTZ,
    "last_shared_channel" TEXT,
    "created_by_id" TEXT NOT NULL,
    "created_by_name" TEXT NOT NULL,
    "created_by_type" TEXT NOT NULL DEFAULT 'freelancer',
    "updated_by_id" TEXT,
    "updated_by_name" TEXT,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "project_meetings_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "project_meeting_events" (
    "id" UUID NOT NULL,
    "meeting_id" UUID NOT NULL,
    "project_id" UUID NOT NULL,
    "action" TEXT NOT NULL,
    "actor_id" TEXT NOT NULL,
    "actor_name" TEXT NOT NULL,
    "actor_type" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "description" TEXT,
    "metadata" JSONB NOT NULL DEFAULT '{}',
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "project_meeting_events_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "tasks" (
    "id" UUID NOT NULL,
    "project_id" UUID NOT NULL,
    "story_id" UUID,
    "title" TEXT NOT NULL,
    "description" TEXT NOT NULL DEFAULT '',
    "status" TEXT NOT NULL DEFAULT 'todo',
    "priority" TEXT NOT NULL DEFAULT 'medium',
    "category" TEXT,
    "due_date" TIMESTAMPTZ,
    "assignee_id" UUID,
    "assignee_type" TEXT,
    "assignee_name" TEXT,
    "assignee_email" TEXT,
    "assignees" JSONB NOT NULL DEFAULT '[]',
    "created_by_id" UUID,
    "created_by_type" TEXT DEFAULT 'freelancer',
    "created_by_name" TEXT,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "tasks_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "task_notes" (
    "id" UUID NOT NULL,
    "task_id" UUID NOT NULL,
    "author_id" UUID,
    "author_type" TEXT NOT NULL DEFAULT 'freelancer',
    "author_name" TEXT NOT NULL,
    "content" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "task_notes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "task_attachments" (
    "id" UUID NOT NULL,
    "task_id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "file_url" TEXT NOT NULL,
    "file_key" TEXT,
    "file_type" TEXT,
    "file_size" BIGINT,
    "uploaded_by_id" UUID,
    "uploaded_by_name" TEXT,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "task_attachments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "recurring_tasks" (
    "id" UUID NOT NULL,
    "project_id" UUID NOT NULL,
    "story_id" UUID,
    "title" TEXT NOT NULL,
    "description" TEXT,
    "priority" VARCHAR(20) DEFAULT 'medium',
    "category" VARCHAR(50),
    "cron_expression" VARCHAR(100) NOT NULL,
    "next_run_at" TIMESTAMPTZ,
    "last_run_at" TIMESTAMPTZ,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_by" UUID,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "recurring_tasks_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "project_inbox_items" (
    "id" UUID NOT NULL,
    "owner_id" UUID NOT NULL,
    "title" TEXT NOT NULL,
    "description" TEXT NOT NULL DEFAULT '',
    "type" TEXT NOT NULL DEFAULT 'idea',
    "status" TEXT NOT NULL DEFAULT 'inbox',
    "priority" TEXT NOT NULL DEFAULT 'medium',
    "notes" TEXT NOT NULL DEFAULT '',
    "research_notes" TEXT NOT NULL DEFAULT '',
    "converted_project_id" UUID,
    "converted_at" TIMESTAMPTZ,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "project_inbox_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "project_inbox_links" (
    "id" UUID NOT NULL,
    "inbox_item_id" UUID NOT NULL,
    "title" TEXT NOT NULL,
    "url" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "project_inbox_links_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "project_inbox_ai_threads" (
    "id" UUID NOT NULL,
    "inbox_item_id" UUID NOT NULL,
    "title" TEXT NOT NULL DEFAULT 'General Discussion',
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "project_inbox_ai_threads_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "project_inbox_ai_messages" (
    "id" UUID NOT NULL,
    "thread_id" UUID NOT NULL,
    "role" TEXT NOT NULL,
    "content" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "project_inbox_ai_messages_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "project_inbox_members" (
    "id" UUID NOT NULL,
    "inbox_item_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "user_type" TEXT NOT NULL DEFAULT 'team_user',
    "role" TEXT NOT NULL DEFAULT 'collaborator',
    "added_by" UUID,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "project_inbox_members_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "project_inbox_conversations" (
    "id" UUID NOT NULL,
    "inbox_item_id" UUID NOT NULL,
    "title" TEXT NOT NULL DEFAULT 'General Discussion',
    "created_by" UUID,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "project_inbox_conversations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "project_inbox_messages" (
    "id" UUID NOT NULL,
    "conversation_id" UUID NOT NULL,
    "sender_type" TEXT NOT NULL,
    "user_id" UUID,
    "user_type" TEXT,
    "user_name" TEXT NOT NULL,
    "message" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "project_inbox_messages_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "project_inbox_insights" (
    "id" UUID NOT NULL,
    "inbox_item_id" UUID NOT NULL,
    "conversation_id" UUID NOT NULL,
    "message_id" UUID NOT NULL,
    "type" TEXT NOT NULL DEFAULT 'insight',
    "title" TEXT NOT NULL DEFAULT '',
    "question" TEXT NOT NULL,
    "question_summary" TEXT NOT NULL DEFAULT '',
    "ai_response" TEXT NOT NULL,
    "ai_response_summary" TEXT NOT NULL DEFAULT '',
    "saved_by" UUID NOT NULL,
    "saved_by_name" TEXT NOT NULL,
    "saved_by_type" TEXT NOT NULL DEFAULT 'team_user',
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "project_inbox_insights_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "remuneration_estimates" (
    "id" UUID NOT NULL,
    "project_id" UUID NOT NULL,
    "created_by" UUID NOT NULL,
    "hourly_rate" DECIMAL(65,30) NOT NULL DEFAULT 0,
    "currency" TEXT NOT NULL DEFAULT 'USD',
    "contingency_percentage" DECIMAL(65,30) NOT NULL DEFAULT 0,
    "ai_total_hours" DECIMAL(65,30) NOT NULL DEFAULT 0,
    "final_total_hours" DECIMAL(65,30) NOT NULL DEFAULT 0,
    "base_amount" DECIMAL(65,30) NOT NULL DEFAULT 0,
    "contingency_amount" DECIMAL(65,30) NOT NULL DEFAULT 0,
    "final_amount" DECIMAL(65,30) NOT NULL DEFAULT 0,
    "project_summary" JSONB NOT NULL DEFAULT '{}',
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "remuneration_estimates_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "remuneration_story_estimates" (
    "id" UUID NOT NULL,
    "remuneration_estimate_id" UUID NOT NULL,
    "epic_id" UUID,
    "story_id" UUID,
    "story_title" TEXT NOT NULL,
    "epic_name" TEXT NOT NULL,
    "complexity" TEXT,
    "ai_estimated_hours" DECIMAL(65,30) NOT NULL DEFAULT 0,
    "final_hours" DECIMAL(65,30) NOT NULL DEFAULT 0,
    "frontend_hours" DECIMAL(65,30) NOT NULL DEFAULT 0,
    "backend_hours" DECIMAL(65,30) NOT NULL DEFAULT 0,
    "database_hours" DECIMAL(65,30) NOT NULL DEFAULT 0,
    "integration_hours" DECIMAL(65,30) NOT NULL DEFAULT 0,
    "testing_hours" DECIMAL(65,30) NOT NULL DEFAULT 0,
    "confidence" TEXT,
    "reasoning" TEXT,
    "assumptions" JSONB NOT NULL DEFAULT '[]',
    "risks" JSONB NOT NULL DEFAULT '[]',
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "remuneration_story_estimates_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "remunerations" (
    "id" UUID NOT NULL,
    "project_id" UUID NOT NULL,
    "created_by" UUID NOT NULL,
    "total_amount" DECIMAL(12,2) NOT NULL,
    "currency" VARCHAR(10) NOT NULL DEFAULT 'INR',
    "payment_method" VARCHAR(20) NOT NULL,
    "status" VARCHAR(20) NOT NULL DEFAULT 'new',
    "agreement_date" DATE DEFAULT CURRENT_TIMESTAMP,
    "agreement_status" VARCHAR(20) DEFAULT 'active',
    "send_receipt_email" BOOLEAN NOT NULL DEFAULT true,
    "splits" JSONB NOT NULL DEFAULT '[]',
    "notes" TEXT,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "remunerations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "remuneration_installments" (
    "id" UUID NOT NULL,
    "remuneration_id" UUID NOT NULL,
    "installment_number" INTEGER NOT NULL,
    "name" TEXT,
    "description" TEXT,
    "amount" DECIMAL(12,2) NOT NULL,
    "due_date" DATE,
    "status" VARCHAR(20) NOT NULL DEFAULT 'new',
    "requested_date" TIMESTAMPTZ,
    "received_date" TIMESTAMPTZ,
    "received_amount" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "payment_method" VARCHAR(50),
    "payment_reference" TEXT,
    "notes" TEXT,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "remuneration_installments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "remuneration_payments" (
    "id" UUID NOT NULL,
    "remuneration_id" UUID NOT NULL,
    "installment_id" UUID NOT NULL,
    "amount" DECIMAL(12,2) NOT NULL,
    "payment_date" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "payment_method" VARCHAR(50) NOT NULL,
    "payment_reference" TEXT,
    "status" VARCHAR(20) DEFAULT 'completed',
    "notes" TEXT,
    "recorded_by" UUID NOT NULL,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "remuneration_payments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "remuneration_proofs" (
    "id" UUID NOT NULL,
    "remuneration_id" UUID NOT NULL,
    "installment_id" UUID NOT NULL,
    "payment_id" UUID,
    "file_name" TEXT NOT NULL,
    "storage_key" TEXT NOT NULL,
    "file_size" BIGINT NOT NULL,
    "mime_type" VARCHAR(100) NOT NULL,
    "uploaded_by" UUID NOT NULL,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "remuneration_proofs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "remuneration_events" (
    "id" UUID NOT NULL,
    "remuneration_id" UUID NOT NULL,
    "installment_id" UUID,
    "actor_id" UUID NOT NULL,
    "actor_name" TEXT NOT NULL,
    "action" VARCHAR(50) NOT NULL,
    "title" TEXT NOT NULL,
    "description" TEXT,
    "metadata" JSONB NOT NULL DEFAULT '{}',
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "remuneration_events_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "remuneration_splits" (
    "id" UUID NOT NULL,
    "remuneration_id" UUID NOT NULL,
    "team_user_id" TEXT NOT NULL,
    "member_name" TEXT NOT NULL,
    "role" TEXT,
    "percentage" DECIMAL(5,2),
    "amount" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "notes" TEXT,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "remuneration_splits_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "payment_team_splits" (
    "id" UUID NOT NULL,
    "payment_id" UUID NOT NULL,
    "remuneration_id" UUID NOT NULL,
    "team_user_id" TEXT NOT NULL,
    "member_name" TEXT NOT NULL,
    "role" TEXT,
    "amount" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "percentage" DECIMAL(5,2),
    "notes" TEXT,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "payment_team_splits_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "remuneration_notification_preferences" (
    "id" UUID NOT NULL,
    "remuneration_id" UUID NOT NULL,
    "client_email_settings" JSONB NOT NULL DEFAULT '{}',
    "team_notification_settings" JSONB NOT NULL DEFAULT '{}',
    "require_full_split" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "remuneration_notification_preferences_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "notification_logs" (
    "id" UUID NOT NULL,
    "remuneration_id" UUID,
    "installment_id" UUID,
    "payment_id" UUID,
    "recipient" TEXT NOT NULL,
    "recipient_name" TEXT,
    "recipient_type" VARCHAR(30) NOT NULL,
    "notification_type" VARCHAR(50) NOT NULL,
    "channel" VARCHAR(20) NOT NULL,
    "status" VARCHAR(20) NOT NULL DEFAULT 'sent',
    "title" TEXT,
    "message" TEXT,
    "failure_reason" TEXT,
    "metadata" JSONB NOT NULL DEFAULT '{}',
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "notification_logs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "notifications" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "title" TEXT NOT NULL,
    "message" TEXT NOT NULL,
    "type" VARCHAR(50) NOT NULL DEFAULT 'remuneration',
    "link_url" TEXT,
    "is_read" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "notifications_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "workspace_bot_conversations" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "user_type" TEXT NOT NULL DEFAULT 'freelancer',
    "project_id" UUID,
    "title" TEXT NOT NULL DEFAULT 'New Discussion',
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "workspace_bot_conversations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "workspace_bot_messages" (
    "id" UUID NOT NULL,
    "conversation_id" UUID NOT NULL,
    "sender_type" TEXT NOT NULL,
    "content" TEXT NOT NULL,
    "metadata" JSONB NOT NULL DEFAULT '{}',
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "workspace_bot_messages_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "freelancer_profiles_email_key" ON "freelancer_profiles"("email");

-- CreateIndex
CREATE INDEX "idx_password_reset_otps_email_exp" ON "password_reset_otps"("email", "expires_at");

-- CreateIndex
CREATE INDEX "idx_password_reset_otps_token" ON "password_reset_otps"("reset_token");

-- CreateIndex
CREATE INDEX "idx_audit_logs_action" ON "audit_logs"("action");

-- CreateIndex
CREATE INDEX "idx_audit_logs_created_at" ON "audit_logs"("created_at");

-- CreateIndex
CREATE INDEX "idx_projects_owner_created" ON "projects"("owner_id", "created_at" DESC);

-- CreateIndex
CREATE INDEX "idx_projects_status" ON "projects"("status");

-- CreateIndex
CREATE INDEX "epics_project_id_idx" ON "epics"("project_id");

-- CreateIndex
CREATE INDEX "idx_epics_project_sort" ON "epics"("project_id", "sort_order", "created_at");

-- CreateIndex
CREATE INDEX "idx_epics_priority" ON "epics"("priority");

-- CreateIndex
CREATE INDEX "idx_epics_project_priority" ON "epics"("project_id", "priority");

-- CreateIndex
CREATE INDEX "idx_epics_created_by" ON "epics"("created_by_id");

-- CreateIndex
CREATE INDEX "idx_stories_project_created" ON "stories"("project_id", "created_at");

-- CreateIndex
CREATE INDEX "idx_stories_project_status" ON "stories"("project_id", "status");

-- CreateIndex
CREATE INDEX "idx_stories_epic_id" ON "stories"("epic_id");

-- CreateIndex
CREATE INDEX "idx_stories_created_by" ON "stories"("created_by_id");

-- CreateIndex
CREATE INDEX "stories_project_updated_at_idx" ON "stories"("project_id", "updated_at" DESC);

-- CreateIndex
CREATE INDEX "idx_story_comments_story_created" ON "story_comments"("story_id", "created_at");

-- CreateIndex
CREATE INDEX "idx_story_revisions_story_rev" ON "story_revisions"("story_id", "revision_number" DESC);

-- CreateIndex
CREATE UNIQUE INDEX "share_links_token_key" ON "share_links"("token");

-- CreateIndex
CREATE INDEX "idx_share_links_project_id" ON "share_links"("project_id");

-- CreateIndex
CREATE INDEX "idx_story_feedback_threads_story_id" ON "story_feedback_threads"("story_id");

-- CreateIndex
CREATE INDEX "idx_story_feedback_threads_item" ON "story_feedback_threads"("story_id", "section_type", "item_id");

-- CreateIndex
CREATE INDEX "idx_story_feedback_threads_story_status" ON "story_feedback_threads"("story_id", "status");

-- CreateIndex
CREATE INDEX "idx_story_feedback_messages_thread_id" ON "story_feedback_messages"("thread_id");

-- CreateIndex
CREATE INDEX "idx_story_feedback_messages_thread_created" ON "story_feedback_messages"("thread_id", "created_at");

-- CreateIndex
CREATE INDEX "idx_epic_feedback_threads_epic_id" ON "epic_feedback_threads"("epic_id");

-- CreateIndex
CREATE INDEX "idx_epic_feedback_messages_thread_id" ON "epic_feedback_messages"("thread_id");

-- CreateIndex
CREATE UNIQUE INDEX "clients_login_id_key" ON "clients"("login_id");

-- CreateIndex
CREATE INDEX "idx_clients_project_id" ON "clients"("project_id");

-- CreateIndex
CREATE INDEX "idx_clients_login_status" ON "clients"("login_id", "status");

-- CreateIndex
CREATE INDEX "idx_clients_email" ON "clients"("email");

-- CreateIndex
CREATE INDEX "idx_clients_is_password_changed" ON "clients"("is_password_changed");

-- CreateIndex
CREATE UNIQUE INDEX "client_sessions_token_hash_key" ON "client_sessions"("token_hash");

-- CreateIndex
CREATE INDEX "idx_client_sessions_token_expires" ON "client_sessions"("token_hash", "expires_at");

-- CreateIndex
CREATE UNIQUE INDEX "team_users_username_key" ON "team_users"("username");

-- CreateIndex
CREATE INDEX "idx_team_users_project_id" ON "team_users"("project_id");

-- CreateIndex
CREATE INDEX "idx_team_users_username" ON "team_users"("username");

-- CreateIndex
CREATE INDEX "idx_team_users_email" ON "team_users"("email");

-- CreateIndex
CREATE UNIQUE INDEX "team_sessions_token_hash_key" ON "team_sessions"("token_hash");

-- CreateIndex
CREATE INDEX "idx_team_sessions_token_hash" ON "team_sessions"("token_hash");

-- CreateIndex
CREATE INDEX "idx_team_sessions_team_user_id" ON "team_sessions"("team_user_id");

-- CreateIndex
CREATE INDEX "idx_team_sessions_token_expires" ON "team_sessions"("token_hash", "expires_at");

-- CreateIndex
CREATE INDEX "idx_project_team_members_project_user" ON "project_team_members"("project_id", "team_user_id");

-- CreateIndex
CREATE INDEX "idx_project_team_members_user_project" ON "project_team_members"("team_user_id", "project_id");

-- CreateIndex
CREATE UNIQUE INDEX "uq_project_team_members" ON "project_team_members"("project_id", "team_user_id");

-- CreateIndex
CREATE INDEX "idx_story_reviewers_story_id" ON "story_reviewers"("story_id");

-- CreateIndex
CREATE INDEX "idx_story_reviewers_team_user_id" ON "story_reviewers"("team_user_id");

-- CreateIndex
CREATE INDEX "idx_story_reviewers_team_user_created" ON "story_reviewers"("team_user_id", "created_at" DESC);

-- CreateIndex
CREATE UNIQUE INDEX "story_reviewers_story_user_unique" ON "story_reviewers"("story_id", "team_user_id");

-- CreateIndex
CREATE INDEX "idx_project_notes_project_id" ON "project_notes"("project_id");

-- CreateIndex
CREATE INDEX "idx_project_notes_status" ON "project_notes"("project_id", "status");

-- CreateIndex
CREATE INDEX "idx_project_notes_epic_id" ON "project_notes"("epic_id");

-- CreateIndex
CREATE INDEX "idx_project_notes_client_visible" ON "project_notes"("project_id", "is_client_visible");

-- CreateIndex
CREATE INDEX "idx_project_notes_created_at" ON "project_notes"("created_at" DESC);

-- CreateIndex
CREATE INDEX "idx_project_meetings_project_id" ON "project_meetings"("project_id");

-- CreateIndex
CREATE INDEX "idx_project_meetings_start_at" ON "project_meetings"("start_at");

-- CreateIndex
CREATE INDEX "idx_project_meetings_status" ON "project_meetings"("status");

-- CreateIndex
CREATE INDEX "idx_project_meeting_events_meeting_id" ON "project_meeting_events"("meeting_id");

-- CreateIndex
CREATE INDEX "idx_project_meeting_events_project_id" ON "project_meeting_events"("project_id");

-- CreateIndex
CREATE INDEX "idx_project_meeting_events_created_at" ON "project_meeting_events"("created_at");

-- CreateIndex
CREATE INDEX "idx_tasks_project_id" ON "tasks"("project_id");

-- CreateIndex
CREATE INDEX "idx_tasks_story_id" ON "tasks"("story_id");

-- CreateIndex
CREATE INDEX "idx_tasks_status" ON "tasks"("status");

-- CreateIndex
CREATE INDEX "idx_tasks_assignee_id" ON "tasks"("assignee_id");

-- CreateIndex
CREATE INDEX "idx_tasks_due_date" ON "tasks"("due_date");

-- CreateIndex
CREATE INDEX "idx_tasks_category" ON "tasks"("category");

-- CreateIndex
CREATE INDEX "idx_tasks_updated_at" ON "tasks"("updated_at" DESC);

-- CreateIndex
CREATE INDEX "idx_task_notes_task_id" ON "task_notes"("task_id");

-- CreateIndex
CREATE INDEX "idx_task_notes_created_at" ON "task_notes"("created_at");

-- CreateIndex
CREATE INDEX "idx_task_attachments_task_id" ON "task_attachments"("task_id");

-- CreateIndex
CREATE INDEX "idx_recurring_tasks_project" ON "recurring_tasks"("project_id");

-- CreateIndex
CREATE INDEX "idx_recurring_tasks_next_run" ON "recurring_tasks"("next_run_at");

-- CreateIndex
CREATE INDEX "idx_project_inbox_items_owner" ON "project_inbox_items"("owner_id");

-- CreateIndex
CREATE INDEX "idx_project_inbox_items_status" ON "project_inbox_items"("status");

-- CreateIndex
CREATE INDEX "idx_project_inbox_items_updated" ON "project_inbox_items"("updated_at" DESC);

-- CreateIndex
CREATE INDEX "idx_project_inbox_links_item" ON "project_inbox_links"("inbox_item_id");

-- CreateIndex
CREATE INDEX "idx_project_inbox_threads_item" ON "project_inbox_ai_threads"("inbox_item_id");

-- CreateIndex
CREATE INDEX "idx_project_inbox_messages_thread" ON "project_inbox_ai_messages"("thread_id", "created_at");

-- CreateIndex
CREATE INDEX "idx_project_inbox_members_item_user" ON "project_inbox_members"("inbox_item_id", "user_id");

-- CreateIndex
CREATE INDEX "idx_project_inbox_members_user_item" ON "project_inbox_members"("user_id", "inbox_item_id");

-- CreateIndex
CREATE UNIQUE INDEX "uq_project_inbox_member" ON "project_inbox_members"("inbox_item_id", "user_id");

-- CreateIndex
CREATE INDEX "idx_project_inbox_conversations_item_updated" ON "project_inbox_conversations"("inbox_item_id", "updated_at" DESC);

-- CreateIndex
CREATE INDEX "idx_project_inbox_messages_conv_created" ON "project_inbox_messages"("conversation_id", "created_at" DESC);

-- CreateIndex
CREATE INDEX "idx_project_inbox_messages_created" ON "project_inbox_messages"("created_at");

-- CreateIndex
CREATE INDEX "idx_project_inbox_insights_item_created" ON "project_inbox_insights"("inbox_item_id", "created_at" DESC);

-- CreateIndex
CREATE INDEX "idx_project_inbox_insights_saved_by" ON "project_inbox_insights"("saved_by", "created_at" DESC);

-- CreateIndex
CREATE INDEX "idx_project_inbox_insights_item_type" ON "project_inbox_insights"("inbox_item_id", "type");

-- CreateIndex
CREATE UNIQUE INDEX "uq_project_inbox_insights_message" ON "project_inbox_insights"("inbox_item_id", "message_id");

-- CreateIndex
CREATE INDEX "idx_remuneration_estimates_project_id" ON "remuneration_estimates"("project_id");

-- CreateIndex
CREATE INDEX "idx_remuneration_estimates_created_by" ON "remuneration_estimates"("created_by");

-- CreateIndex
CREATE INDEX "idx_remuneration_story_estimates_estimate_id" ON "remuneration_story_estimates"("remuneration_estimate_id");

-- CreateIndex
CREATE INDEX "idx_remunerations_project_id" ON "remunerations"("project_id");

-- CreateIndex
CREATE INDEX "idx_remunerations_created_by" ON "remunerations"("created_by");

-- CreateIndex
CREATE INDEX "idx_remunerations_status" ON "remunerations"("status");

-- CreateIndex
CREATE INDEX "idx_remuneration_installments_rem_id" ON "remuneration_installments"("remuneration_id");

-- CreateIndex
CREATE INDEX "idx_remuneration_installments_due_date" ON "remuneration_installments"("due_date");

-- CreateIndex
CREATE INDEX "idx_remuneration_installments_status" ON "remuneration_installments"("status");

-- CreateIndex
CREATE UNIQUE INDEX "uq_remuneration_installment_number" ON "remuneration_installments"("remuneration_id", "installment_number");

-- CreateIndex
CREATE INDEX "idx_remuneration_payments_installment" ON "remuneration_payments"("installment_id");

-- CreateIndex
CREATE INDEX "idx_remuneration_payments_rem_id" ON "remuneration_payments"("remuneration_id");

-- CreateIndex
CREATE UNIQUE INDEX "remuneration_proofs_storage_key_key" ON "remuneration_proofs"("storage_key");

-- CreateIndex
CREATE INDEX "idx_remuneration_proofs_installment" ON "remuneration_proofs"("installment_id");

-- CreateIndex
CREATE INDEX "idx_remuneration_proofs_rem_id" ON "remuneration_proofs"("remuneration_id");

-- CreateIndex
CREATE INDEX "idx_remuneration_events_rem_id" ON "remuneration_events"("remuneration_id");

-- CreateIndex
CREATE INDEX "idx_remuneration_events_created_at" ON "remuneration_events"("created_at" DESC);

-- CreateIndex
CREATE INDEX "idx_remuneration_splits_rem_id" ON "remuneration_splits"("remuneration_id");

-- CreateIndex
CREATE INDEX "idx_payment_team_splits_payment_id" ON "payment_team_splits"("payment_id");

-- CreateIndex
CREATE INDEX "idx_payment_team_splits_rem_id" ON "payment_team_splits"("remuneration_id");

-- CreateIndex
CREATE INDEX "idx_payment_team_splits_team_user_id" ON "payment_team_splits"("team_user_id");

-- CreateIndex
CREATE UNIQUE INDEX "uq_rem_notification_preferences" ON "remuneration_notification_preferences"("remuneration_id");

-- CreateIndex
CREATE INDEX "idx_rem_notif_prefs_rem_id" ON "remuneration_notification_preferences"("remuneration_id");

-- CreateIndex
CREATE INDEX "idx_notification_logs_rem_id" ON "notification_logs"("remuneration_id");

-- CreateIndex
CREATE INDEX "idx_notification_logs_recipient" ON "notification_logs"("recipient");

-- CreateIndex
CREATE INDEX "idx_notification_logs_type" ON "notification_logs"("notification_type");

-- CreateIndex
CREATE INDEX "idx_notification_logs_created_at" ON "notification_logs"("created_at" DESC);

-- CreateIndex
CREATE INDEX "idx_notifications_user_unread" ON "notifications"("user_id", "is_read");

-- CreateIndex
CREATE INDEX "idx_notifications_created_at" ON "notifications"("created_at" DESC);

-- CreateIndex
CREATE INDEX "idx_workspace_bot_conv_user" ON "workspace_bot_conversations"("user_id", "updated_at" DESC);

-- CreateIndex
CREATE INDEX "idx_workspace_bot_conv_project" ON "workspace_bot_conversations"("project_id");

-- CreateIndex
CREATE INDEX "idx_workspace_bot_msgs_conv" ON "workspace_bot_messages"("conversation_id", "created_at");

-- AddForeignKey
ALTER TABLE "projects" ADD CONSTRAINT "projects_owner_id_fkey" FOREIGN KEY ("owner_id") REFERENCES "freelancer_profiles"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "epics" ADD CONSTRAINT "epics_project_id_fkey" FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stories" ADD CONSTRAINT "stories_project_id_fkey" FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stories" ADD CONSTRAINT "stories_epic_id_fkey" FOREIGN KEY ("epic_id") REFERENCES "epics"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stories" ADD CONSTRAINT "stories_team_approved_by_id_fkey" FOREIGN KEY ("team_approved_by_id") REFERENCES "team_users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stories" ADD CONSTRAINT "stories_client_approved_by_id_fkey" FOREIGN KEY ("client_approved_by_id") REFERENCES "clients"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "story_comments" ADD CONSTRAINT "story_comments_story_id_fkey" FOREIGN KEY ("story_id") REFERENCES "stories"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "story_revisions" ADD CONSTRAINT "story_revisions_story_id_fkey" FOREIGN KEY ("story_id") REFERENCES "stories"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "story_revisions" ADD CONSTRAINT "story_revisions_epic_id_fkey" FOREIGN KEY ("epic_id") REFERENCES "epics"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "share_links" ADD CONSTRAINT "share_links_project_id_fkey" FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "story_feedback_threads" ADD CONSTRAINT "story_feedback_threads_story_id_fkey" FOREIGN KEY ("story_id") REFERENCES "stories"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "story_feedback_messages" ADD CONSTRAINT "story_feedback_messages_thread_id_fkey" FOREIGN KEY ("thread_id") REFERENCES "story_feedback_threads"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "epic_feedback_threads" ADD CONSTRAINT "epic_feedback_threads_epic_id_fkey" FOREIGN KEY ("epic_id") REFERENCES "epics"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "epic_feedback_messages" ADD CONSTRAINT "epic_feedback_messages_thread_id_fkey" FOREIGN KEY ("thread_id") REFERENCES "epic_feedback_threads"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "clients" ADD CONSTRAINT "clients_project_id_fkey" FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "client_sessions" ADD CONSTRAINT "client_sessions_client_id_fkey" FOREIGN KEY ("client_id") REFERENCES "clients"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "team_users" ADD CONSTRAINT "team_users_project_id_fkey" FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "team_sessions" ADD CONSTRAINT "team_sessions_team_user_id_fkey" FOREIGN KEY ("team_user_id") REFERENCES "team_users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "project_team_members" ADD CONSTRAINT "project_team_members_project_id_fkey" FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "project_team_members" ADD CONSTRAINT "project_team_members_team_user_id_fkey" FOREIGN KEY ("team_user_id") REFERENCES "team_users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "story_reviewers" ADD CONSTRAINT "story_reviewers_story_id_fkey" FOREIGN KEY ("story_id") REFERENCES "stories"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "story_reviewers" ADD CONSTRAINT "story_reviewers_team_user_id_fkey" FOREIGN KEY ("team_user_id") REFERENCES "team_users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "project_notes" ADD CONSTRAINT "project_notes_project_id_fkey" FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "project_notes" ADD CONSTRAINT "project_notes_epic_id_fkey" FOREIGN KEY ("epic_id") REFERENCES "epics"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "project_notes" ADD CONSTRAINT "project_notes_converted_epic_id_fkey" FOREIGN KEY ("converted_epic_id") REFERENCES "epics"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "project_meetings" ADD CONSTRAINT "project_meetings_project_id_fkey" FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "project_meeting_events" ADD CONSTRAINT "project_meeting_events_meeting_id_fkey" FOREIGN KEY ("meeting_id") REFERENCES "project_meetings"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "project_meeting_events" ADD CONSTRAINT "project_meeting_events_project_id_fkey" FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tasks" ADD CONSTRAINT "tasks_project_id_fkey" FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tasks" ADD CONSTRAINT "tasks_story_id_fkey" FOREIGN KEY ("story_id") REFERENCES "stories"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "task_notes" ADD CONSTRAINT "task_notes_task_id_fkey" FOREIGN KEY ("task_id") REFERENCES "tasks"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "task_attachments" ADD CONSTRAINT "task_attachments_task_id_fkey" FOREIGN KEY ("task_id") REFERENCES "tasks"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "recurring_tasks" ADD CONSTRAINT "recurring_tasks_project_id_fkey" FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "recurring_tasks" ADD CONSTRAINT "recurring_tasks_story_id_fkey" FOREIGN KEY ("story_id") REFERENCES "stories"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "project_inbox_items" ADD CONSTRAINT "project_inbox_items_owner_id_fkey" FOREIGN KEY ("owner_id") REFERENCES "freelancer_profiles"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "project_inbox_items" ADD CONSTRAINT "project_inbox_items_converted_project_id_fkey" FOREIGN KEY ("converted_project_id") REFERENCES "projects"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "project_inbox_links" ADD CONSTRAINT "project_inbox_links_inbox_item_id_fkey" FOREIGN KEY ("inbox_item_id") REFERENCES "project_inbox_items"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "project_inbox_ai_threads" ADD CONSTRAINT "project_inbox_ai_threads_inbox_item_id_fkey" FOREIGN KEY ("inbox_item_id") REFERENCES "project_inbox_items"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "project_inbox_ai_messages" ADD CONSTRAINT "project_inbox_ai_messages_thread_id_fkey" FOREIGN KEY ("thread_id") REFERENCES "project_inbox_ai_threads"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "project_inbox_members" ADD CONSTRAINT "project_inbox_members_inbox_item_id_fkey" FOREIGN KEY ("inbox_item_id") REFERENCES "project_inbox_items"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "project_inbox_conversations" ADD CONSTRAINT "project_inbox_conversations_inbox_item_id_fkey" FOREIGN KEY ("inbox_item_id") REFERENCES "project_inbox_items"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "project_inbox_messages" ADD CONSTRAINT "project_inbox_messages_conversation_id_fkey" FOREIGN KEY ("conversation_id") REFERENCES "project_inbox_conversations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "project_inbox_insights" ADD CONSTRAINT "project_inbox_insights_inbox_item_id_fkey" FOREIGN KEY ("inbox_item_id") REFERENCES "project_inbox_items"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "project_inbox_insights" ADD CONSTRAINT "project_inbox_insights_conversation_id_fkey" FOREIGN KEY ("conversation_id") REFERENCES "project_inbox_conversations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "project_inbox_insights" ADD CONSTRAINT "project_inbox_insights_message_id_fkey" FOREIGN KEY ("message_id") REFERENCES "project_inbox_messages"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "remuneration_estimates" ADD CONSTRAINT "remuneration_estimates_project_id_fkey" FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "remuneration_estimates" ADD CONSTRAINT "remuneration_estimates_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "freelancer_profiles"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "remuneration_story_estimates" ADD CONSTRAINT "remuneration_story_estimates_remuneration_estimate_id_fkey" FOREIGN KEY ("remuneration_estimate_id") REFERENCES "remuneration_estimates"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "remuneration_story_estimates" ADD CONSTRAINT "remuneration_story_estimates_epic_id_fkey" FOREIGN KEY ("epic_id") REFERENCES "epics"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "remuneration_story_estimates" ADD CONSTRAINT "remuneration_story_estimates_story_id_fkey" FOREIGN KEY ("story_id") REFERENCES "stories"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "remunerations" ADD CONSTRAINT "remunerations_project_id_fkey" FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "remunerations" ADD CONSTRAINT "remunerations_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "freelancer_profiles"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "remuneration_installments" ADD CONSTRAINT "remuneration_installments_remuneration_id_fkey" FOREIGN KEY ("remuneration_id") REFERENCES "remunerations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "remuneration_payments" ADD CONSTRAINT "remuneration_payments_remuneration_id_fkey" FOREIGN KEY ("remuneration_id") REFERENCES "remunerations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "remuneration_payments" ADD CONSTRAINT "remuneration_payments_installment_id_fkey" FOREIGN KEY ("installment_id") REFERENCES "remuneration_installments"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "remuneration_proofs" ADD CONSTRAINT "remuneration_proofs_remuneration_id_fkey" FOREIGN KEY ("remuneration_id") REFERENCES "remunerations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "remuneration_proofs" ADD CONSTRAINT "remuneration_proofs_installment_id_fkey" FOREIGN KEY ("installment_id") REFERENCES "remuneration_installments"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "remuneration_proofs" ADD CONSTRAINT "remuneration_proofs_payment_id_fkey" FOREIGN KEY ("payment_id") REFERENCES "remuneration_payments"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "remuneration_events" ADD CONSTRAINT "remuneration_events_remuneration_id_fkey" FOREIGN KEY ("remuneration_id") REFERENCES "remunerations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "remuneration_events" ADD CONSTRAINT "remuneration_events_installment_id_fkey" FOREIGN KEY ("installment_id") REFERENCES "remuneration_installments"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "remuneration_splits" ADD CONSTRAINT "remuneration_splits_remuneration_id_fkey" FOREIGN KEY ("remuneration_id") REFERENCES "remunerations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payment_team_splits" ADD CONSTRAINT "payment_team_splits_payment_id_fkey" FOREIGN KEY ("payment_id") REFERENCES "remuneration_payments"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payment_team_splits" ADD CONSTRAINT "payment_team_splits_remuneration_id_fkey" FOREIGN KEY ("remuneration_id") REFERENCES "remunerations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "remuneration_notification_preferences" ADD CONSTRAINT "remuneration_notification_preferences_remuneration_id_fkey" FOREIGN KEY ("remuneration_id") REFERENCES "remunerations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "notification_logs" ADD CONSTRAINT "notification_logs_remuneration_id_fkey" FOREIGN KEY ("remuneration_id") REFERENCES "remunerations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "notification_logs" ADD CONSTRAINT "notification_logs_installment_id_fkey" FOREIGN KEY ("installment_id") REFERENCES "remuneration_installments"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "notification_logs" ADD CONSTRAINT "notification_logs_payment_id_fkey" FOREIGN KEY ("payment_id") REFERENCES "remuneration_payments"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "workspace_bot_conversations" ADD CONSTRAINT "workspace_bot_conversations_project_id_fkey" FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "workspace_bot_messages" ADD CONSTRAINT "workspace_bot_messages_conversation_id_fkey" FOREIGN KEY ("conversation_id") REFERENCES "workspace_bot_conversations"("id") ON DELETE CASCADE ON UPDATE CASCADE;
