-- An administrator account is worth a second factor whatever the settings say.
UPDATE "authentication_policies"
SET "mfa_required" = true, "updated_at" = now()
WHERE "role" = 'ADMIN' AND NOT "mfa_required";

ALTER TABLE "authentication_policies"
  ADD CONSTRAINT "authentication_policies_admin_mfa_check"
  CHECK ("role" <> 'ADMIN' OR "mfa_required");

-- ── Last second factor protection ───────────────────────────────────────────
-- The application checks this too, but before it removes the factor: two
-- simultaneous removals would each see the other factor and leave none. Here
-- the row of the user is locked first, so the second one sees what is left.
-- Resetting a user who lost every factor sets vunlera.mfa_reset for its own
-- transaction.
CREATE FUNCTION "users_protect_last_factor"() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
  owner_id uuid;
BEGIN
  IF current_setting('vunlera.mfa_reset', true) = 'on' THEN
    RETURN NULL;
  END IF;
  IF TG_TABLE_NAME = 'passkeys' THEN
    owner_id := OLD."user_id";
  ELSE
    owner_id := OLD."id";
  END IF;

  -- No row when the account itself is being deleted.
  PERFORM 1 FROM "users" WHERE "id" = owner_id FOR NO KEY UPDATE;

  IF EXISTS (
    SELECT 1 FROM "users" u
    JOIN "authentication_policies" p ON p."role" = u."role"
    WHERE u."id" = owner_id
      AND p."mfa_required"
      AND NOT u."two_factor_enabled"
      AND NOT EXISTS (SELECT 1 FROM "passkeys" k WHERE k."user_id" = u."id")
  ) THEN
    RAISE EXCEPTION 'MFA_REQUIRED_BY_POLICY: the role of this user requires a second factor';
  END IF;
  RETURN NULL;
END;
$$;

CREATE TRIGGER "passkeys_last_factor_guard"
  AFTER DELETE ON "passkeys"
  FOR EACH ROW EXECUTE FUNCTION "users_protect_last_factor"();

CREATE TRIGGER "users_last_factor_guard"
  AFTER UPDATE OF "two_factor_enabled" ON "users"
  FOR EACH ROW WHEN (OLD."two_factor_enabled" AND NOT NEW."two_factor_enabled")
  EXECUTE FUNCTION "users_protect_last_factor"();
