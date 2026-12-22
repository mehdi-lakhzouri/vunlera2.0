-- CreateEnum
CREATE TYPE "project_type" AS ENUM ('WEB_APPLICATION');

-- CreateEnum
CREATE TYPE "target_environment" AS ENUM ('LOCAL', 'LAB', 'DEVELOPMENT', 'STAGING', 'PREPRODUCTION', 'PRODUCTION');

-- AlterTable
ALTER TABLE "projects" ADD COLUMN     "type" "project_type" NOT NULL DEFAULT 'WEB_APPLICATION';

-- CreateTable
CREATE TABLE "targets" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "project_id" UUID NOT NULL,
    "name" VARCHAR(150) NOT NULL,
    "description" TEXT,
    "base_url" VARCHAR(2048) NOT NULL,
    "environment" "target_environment" NOT NULL,
    "allowed_origins" TEXT[],
    "include_paths" TEXT[],
    "exclude_paths" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "scope_revision" INTEGER NOT NULL DEFAULT 1,
    "scope_approved_revision" INTEGER,
    "scope_approved_at" TIMESTAMPTZ(6),
    "scope_approved_by" UUID,
    "created_by" UUID,
    "updated_by" UUID,
    "archived_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,
    "deleted_at" TIMESTAMPTZ(6),
    "deleted_by" UUID,

    CONSTRAINT "targets_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "targets_project_id_created_at_idx" ON "targets"("project_id", "created_at");

-- AddForeignKey
ALTER TABLE "targets" ADD CONSTRAINT "targets_project_id_fkey" FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "targets" ADD CONSTRAINT "targets_scope_approved_by_fkey" FOREIGN KEY ("scope_approved_by") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "targets" ADD CONSTRAINT "targets_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "targets" ADD CONSTRAINT "targets_updated_by_fkey" FOREIGN KEY ("updated_by") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "targets" ADD CONSTRAINT "targets_deleted_by_fkey" FOREIGN KEY ("deleted_by") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;


-- Rules that Prisma cannot express in the schema.

CREATE UNIQUE INDEX "targets_base_url_active_key"
  ON "targets" ("project_id", "base_url") WHERE "deleted_at" IS NULL;

CREATE UNIQUE INDEX "targets_name_active_key"
  ON "targets" ("project_id", lower("name")) WHERE "deleted_at" IS NULL;

-- An approval belongs to the current revision: raising the revision without
-- withdrawing it fails.
ALTER TABLE "targets"
  ADD CONSTRAINT "targets_scope_approval_check"
  CHECK (("scope_approved_revision" IS NULL) = ("scope_approved_at" IS NULL)
     AND ("scope_approved_revision" IS NULL
          OR "scope_approved_revision" = "scope_revision"));

ALTER TABLE "targets"
  ADD CONSTRAINT "targets_scope_check"
  CHECK ("scope_revision" > 0
     AND "allowed_origins" IS NOT NULL AND cardinality("allowed_origins") > 0
     AND "include_paths" IS NOT NULL AND cardinality("include_paths") > 0
     AND "exclude_paths" IS NOT NULL);
