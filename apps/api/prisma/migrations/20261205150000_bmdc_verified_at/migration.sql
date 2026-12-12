-- Track BMDC verification timestamp on users
ALTER TABLE "users" ADD COLUMN "bmdc_verified_at" TIMESTAMP(3);
