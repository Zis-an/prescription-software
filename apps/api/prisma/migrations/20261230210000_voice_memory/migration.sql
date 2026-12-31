-- What the Bangla voice assistant learns from each user.
CREATE TABLE "voice_memory" (
    "id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "value" TEXT NOT NULL DEFAULT '',
    "weight" DOUBLE PRECISION NOT NULL DEFAULT 1,
    "uses" INTEGER NOT NULL DEFAULT 1,
    "used_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "voice_memory_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "voice_memory_user_id_kind_used_at_idx" ON "voice_memory"("user_id", "kind", "used_at");
CREATE UNIQUE INDEX "voice_memory_user_id_kind_key_key" ON "voice_memory"("user_id", "kind", "key");

ALTER TABLE "voice_memory" ADD CONSTRAINT "voice_memory_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
