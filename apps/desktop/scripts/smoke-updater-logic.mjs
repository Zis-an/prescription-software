/**
 * Pure-logic smoke for quiet updater guards (no Electron runtime).
 * Run: node apps/desktop/scripts/smoke-updater-logic.mjs
 */

function shouldSkipQuietCheck(status, inFlight) {
  return (
    inFlight ||
    status === "disabled" ||
    status === "checking" ||
    status === "available" ||
    status === "downloading" ||
    status === "downloaded"
  );
}

function shouldPreserveStatusWhenOffline(status) {
  return (
    status === "available" ||
    status === "downloading" ||
    status === "downloaded" ||
    status === "checking"
  );
}

const cases = [
  ["idle", false, false],
  ["not-available", false, false],
  ["error", false, false],
  ["available", false, true],
  ["downloading", false, true],
  ["downloaded", false, true],
  ["checking", false, true],
  ["disabled", false, true],
  ["idle", true, true],
];

let failed = 0;
for (const [status, inFlight, expectSkip] of cases) {
  const got = shouldSkipQuietCheck(status, inFlight);
  if (got !== expectSkip) {
    console.error(`FAIL skip(${status}, ${inFlight}) => ${got}, want ${expectSkip}`);
    failed++;
  }
}

for (const [status, expect] of [
  ["idle", false],
  ["error", false],
  ["not-available", false],
  ["available", true],
  ["downloading", true],
  ["downloaded", true],
  ["checking", true],
]) {
  const got = shouldPreserveStatusWhenOffline(status);
  if (got !== expect) {
    console.error(`FAIL preserve(${status}) => ${got}, want ${expect}`);
    failed++;
  }
}

if (failed) {
  console.error(`SMOKE FAIL — ${failed} assertion(s)`);
  process.exit(1);
}
console.log("SMOKE PASS — quiet updater skip/preserve guards");
