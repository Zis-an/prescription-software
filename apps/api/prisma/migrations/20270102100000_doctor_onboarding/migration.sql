-- The first-login setup. Accounts that exist already have set themselves up: it opens for new doctors only.
ALTER TABLE "users" ADD COLUMN "onboarded_at" TIMESTAMP(3);
UPDATE "users" SET "onboarded_at" = "created_at";
