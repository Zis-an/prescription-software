-- Chamber pad branding
ALTER TABLE "chambers" ADD COLUMN "logo_url" TEXT;
ALTER TABLE "chambers" ADD COLUMN "pad_accent" TEXT DEFAULT '#0b5f4b';
ALTER TABLE "chambers" ADD COLUMN "paper_default" TEXT NOT NULL DEFAULT 'a5';
