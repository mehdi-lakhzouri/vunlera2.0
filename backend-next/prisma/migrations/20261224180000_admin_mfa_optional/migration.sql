-- An administrator may now turn the second factor off for every role, their own
-- included. It stays required until someone does.
ALTER TABLE "authentication_policies"
  DROP CONSTRAINT "authentication_policies_admin_mfa_check";
