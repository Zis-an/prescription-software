-- OTP delivery support log (readable by ADMIN / SUPER_ADMIN)
CREATE TABLE "otp_delivery_logs" (
    "id" TEXT NOT NULL,
    "purpose" TEXT NOT NULL DEFAULT 'login',
    "phone" TEXT,
    "email" TEXT,
    "code" TEXT NOT NULL,
    "user_id" TEXT,
    "recipient_name" TEXT,
    "role" TEXT,
    "expires_at" TIMESTAMP(3) NOT NULL,
    "consumed_at" TIMESTAMP(3),
    "sms_ok" BOOLEAN NOT NULL DEFAULT false,
    "sms_dry_run" BOOLEAN NOT NULL DEFAULT true,
    "sms_provider" TEXT,
    "sms_error" TEXT,
    "email_ok" BOOLEAN NOT NULL DEFAULT false,
    "email_dry_run" BOOLEAN NOT NULL DEFAULT true,
    "email_provider" TEXT,
    "email_error" TEXT,
    "email_skipped" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "otp_delivery_logs_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "otp_delivery_logs_created_at_idx" ON "otp_delivery_logs"("created_at");
CREATE INDEX "otp_delivery_logs_phone_idx" ON "otp_delivery_logs"("phone");
CREATE INDEX "otp_delivery_logs_email_idx" ON "otp_delivery_logs"("email");
