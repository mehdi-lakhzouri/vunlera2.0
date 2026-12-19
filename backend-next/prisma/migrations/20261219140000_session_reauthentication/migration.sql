-- When the user last confirmed their identity within an open session.
ALTER TABLE "sessions" ADD COLUMN "reauthenticated_at" TIMESTAMPTZ(6);
