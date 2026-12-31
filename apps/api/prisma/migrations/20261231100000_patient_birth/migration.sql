-- A birth date, real or worked out from a typed age, so ages grow by themselves. age_years is kept in step with it.
ALTER TABLE "patients" ADD COLUMN "birth_date" DATE;
ALTER TABLE "patients" ADD COLUMN "birth_precision" TEXT;
