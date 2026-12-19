-- AlterTable
ALTER TABLE "projects" ADD COLUMN     "authorization_reference" VARCHAR(255),
ADD COLUMN     "engagement_ends_at" TIMESTAMPTZ(6),
ADD COLUMN     "engagement_starts_at" TIMESTAMPTZ(6);

ALTER TABLE "projects"
  ADD CONSTRAINT "projects_engagement_window_check"
  CHECK (("engagement_starts_at" IS NULL) = ("engagement_ends_at" IS NULL)
     AND ("engagement_starts_at" IS NULL
          OR "engagement_starts_at" < "engagement_ends_at"));
