import { test } from "node:test";
import assert from "node:assert/strict";
import { normalizePhone, phoneForms, phoneSearch, sameEmail } from "./contact";

test("every spelling of a Bangladeshi mobile number is one number", () => {
  for (const typed of ["01711000099", "1711000099", "8801711000099", "+880 1711-000099"]) {
    assert.equal(normalizePhone(typed), "+8801711000099");
    const forms = phoneForms(typed);
    assert.ok(forms.includes("01711000099") && forms.includes("+8801711000099"));
  }
  assert.deepEqual(phoneForms("  "), []);
});

test("a local number finds the stored international one", () => {
  assert.ok("+8801711000099".includes(phoneSearch("01711")));
  assert.equal(phoneSearch("Karim"), "Karim");
});

test("an underscore in an email is not a wildcard", () => {
  assert.equal(sameEmail(" a_b@x.com ").equals, "a\\_b@x.com");
});
