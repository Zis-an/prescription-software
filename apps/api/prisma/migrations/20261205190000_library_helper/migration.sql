-- CreateEnum
CREATE TYPE "LibraryKind" AS ENUM ('GUIDELINE', 'ANATOMY', 'JOURNAL', 'HOWTO');

-- CreateTable
CREATE TABLE "library_items" (
    "id" TEXT NOT NULL,
    "kind" "LibraryKind" NOT NULL,
    "title" TEXT NOT NULL,
    "summary" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "tags" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "cover_accent" TEXT NOT NULL DEFAULT '#0b5f4b',
    "source_url" TEXT,
    "published" BOOLEAN NOT NULL DEFAULT true,
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "created_by_id" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "library_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "helper_messages" (
    "id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "role" TEXT NOT NULL,
    "content" TEXT NOT NULL,
    "reply_mode" TEXT NOT NULL DEFAULT 'text',
    "meta" JSONB,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "helper_messages_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "library_items_kind_published_sort_order_idx" ON "library_items"("kind", "published", "sort_order");

-- CreateIndex
CREATE INDEX "helper_messages_user_id_created_at_idx" ON "helper_messages"("user_id", "created_at");

-- AddForeignKey
ALTER TABLE "library_items" ADD CONSTRAINT "library_items_created_by_id_fkey" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "helper_messages" ADD CONSTRAINT "helper_messages_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
