-- Rules Prisma cannot express in the schema. Prisma ignores partial indexes,
-- CHECK constraints and triggers when it looks for drift, so these survive
-- later `prisma migrate dev` runs.

-- ── Uniqueness among live rows only ─────────────────────────────────────────
CREATE UNIQUE INDEX "projects_slug_active_key"
  ON "projects" ("slug") WHERE "deleted_at" IS NULL;

CREATE UNIQUE INDEX "project_members_active_key"
  ON "project_members" ("project_id", "user_id") WHERE "deleted_at" IS NULL;

CREATE UNIQUE INDEX "user_invitations_pending_email_key"
  ON "user_invitations" (lower("email"))
  WHERE "status" = 'PENDING' AND "deleted_at" IS NULL;

-- ── Value constraints ───────────────────────────────────────────────────────
ALTER TABLE "users"
  ADD CONSTRAINT "users_email_lowercase_check" CHECK ("email" = lower("email"));

ALTER TABLE "user_invitations"
  ADD CONSTRAINT "user_invitations_project_pair_check"
  CHECK (("project_id" IS NULL) = ("project_role" IS NULL));

-- 1440 minutes matches SESSION_ABSOLUTE_MAX_SECONDS, the ceiling Better Auth
-- applies to every session cookie.
ALTER TABLE "authentication_policies"
  ADD CONSTRAINT "authentication_policies_durations_check"
  CHECK ("idle_timeout_minutes" BETWEEN 5 AND 1440
     AND "session_max_minutes" BETWEEN 5 AND 1440
     AND "idle_timeout_minutes" <= "session_max_minutes");

-- The triggers below keep the default SQLSTATE: Prisma reports a constraint code
-- such as restrict_violation as a foreign key error and drops the message.

-- ── Append-only audit trail ─────────────────────────────────────────────────
CREATE FUNCTION "audit_logs_reject_mutation"() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'AUDIT_LOG_APPEND_ONLY: % on audit_logs is not allowed', TG_OP;
END;
$$;

CREATE TRIGGER "audit_logs_no_update_delete"
  BEFORE UPDATE OR DELETE ON "audit_logs"
  FOR EACH ROW EXECUTE FUNCTION "audit_logs_reject_mutation"();

CREATE TRIGGER "audit_logs_no_truncate"
  BEFORE TRUNCATE ON "audit_logs"
  FOR EACH STATEMENT EXECUTE FUNCTION "audit_logs_reject_mutation"();

-- ── Last active ADMIN protection ────────────────────────────────────────────
-- Enforced here so that it holds for every writer (Better Auth, services,
-- scripts). The advisory lock serialises concurrent demotions: without it, two
-- admins demoting each other at the same time would both succeed.
CREATE FUNCTION "users_protect_last_admin"() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF NOT (OLD."role" = 'ADMIN' AND NOT OLD."banned" AND OLD."deleted_at" IS NULL) THEN
    RETURN NULL;
  END IF;
  IF TG_OP = 'UPDATE'
     AND NEW."role" = 'ADMIN' AND NOT NEW."banned" AND NEW."deleted_at" IS NULL THEN
    RETURN NULL;
  END IF;

  PERFORM pg_advisory_xact_lock(hashtext('vunlera.users.last_admin'));

  IF NOT EXISTS (
    SELECT 1 FROM "users"
    WHERE "role" = 'ADMIN' AND NOT "banned" AND "deleted_at" IS NULL
  ) THEN
    RAISE EXCEPTION 'LAST_ADMIN_PROTECTED: at least one active ADMIN is required';
  END IF;
  RETURN NULL;
END;
$$;

CREATE TRIGGER "users_last_admin_guard"
  AFTER UPDATE OF "role", "banned", "deleted_at" OR DELETE ON "users"
  FOR EACH ROW EXECUTE FUNCTION "users_protect_last_admin"();
