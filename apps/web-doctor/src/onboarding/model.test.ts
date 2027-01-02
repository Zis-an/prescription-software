import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { specialtyFamily } from "../catalog/specialtyFamily.ts";
import { chamberName, chosenSpecialty, hasDegreesLine, needsOnboarding, SPECIALTIES, taka, templatesToOffer, withDegrees } from "./model.ts";

describe("first-login setup", () => {
  it("opens only when the server says it was never done", () => {
    assert.equal(needsOnboarding({ onboardedAt: null }), true);
    assert.equal(needsOnboarding({ onboardedAt: "2027-01-02T00:00:00Z" }), false);
    assert.equal(needsOnboarding({}), false);
    assert.equal(needsOnboarding(undefined), false);
  });

  it("offers specialties the app knows, each with its own list", () => {
    const keys = SPECIALTIES.map((s) => specialtyFamily(s)?.key);
    assert.ok(keys.every(Boolean));
    assert.equal(new Set(keys).size, SPECIALTIES.length);
  });

  it("asks again for what sign-up only filled in", () => {
    assert.equal(chosenSpecialty("general"), "");
    assert.equal(chosenSpecialty("Cardiology"), "Cardiology");
    assert.equal(chamberName("Default chamber", "Green Life"), "Green Life");
    assert.equal(chamberName("Evening chamber", "Green Life"), "Evening chamber");
  });

  it("reads whole taka only", () => {
    assert.deepEqual(["800", " 0 ", "", "8.5", "-5", "abc"].map(taka), [800, 0, null, null, null, null]);
  });

  it("prints the typed degrees as text, in place of the standard line", () => {
    const cells = ["<p>{{doctor.name}}</p><p>{{doctor.qualification}}</p>", "<p>{{chamber.name}}</p>"];
    assert.ok(hasDegreesLine(cells));
    assert.deepEqual(withDegrees(cells, " \n"), cells);
    const out = withDegrees(cells, "MBBS, FCPS <b>\n$& Dhaka");
    assert.equal(out[0], "<p>{{doctor.name}}</p><p>MBBS, FCPS &lt;b&gt;</p><p>$&amp; Dhaka</p>");
    assert.equal(hasDegreesLine(out), false);
  });

  it("offers the doctor's own field first, then the general templates", () => {
    const t = (id: string, general: boolean) => ({ id, section: "cc" as const, name: id, content: {}, general });
    assert.deepEqual(templatesToOffer([t("fever", true), t("knee", false)]).get("cc")?.map((x) => x.id), ["knee", "fever"]);
    assert.deepEqual(templatesToOffer([t("fever", true)]).get("cc")?.map((x) => x.id), ["fever"]);
  });
});
