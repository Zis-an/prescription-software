-- AlterEnum
ALTER TYPE "LibraryKind" ADD VALUE 'CASE_STUDY';

-- AlterTable
ALTER TABLE "library_items" ADD COLUMN "meta" JSONB;
