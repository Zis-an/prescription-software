-- Advanced reports come with Pro and Clinic Plus. Every other plan keeps the basic report.
-- Set whatever is there: a newer API may have written the missing switch as off already,
-- and no admin can have chosen it before this runs.
UPDATE "subscription_plans"
SET "features" = "features" || jsonb_build_object('advancedReports', "id" IN ('plan-pro-seed', 'plan-plus-seed'))
WHERE jsonb_typeof("features") = 'object';
