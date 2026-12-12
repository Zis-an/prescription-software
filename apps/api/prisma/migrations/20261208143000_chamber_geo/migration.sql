-- Chamber map pin + geofence for doctor auto chamber select (online device location).
ALTER TABLE "chambers" ADD COLUMN IF NOT EXISTS "latitude" DOUBLE PRECISION;
ALTER TABLE "chambers" ADD COLUMN IF NOT EXISTS "longitude" DOUBLE PRECISION;
ALTER TABLE "chambers" ADD COLUMN IF NOT EXISTS "geo_radius_m" INTEGER DEFAULT 2000;
