import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { deskRefusal, parseFee, tillFee, tokenRole } from "../src/desk-rules.js";

test("fees must be typed whole taka", () => {
  assert.equal(parseFee("500"), 500);
  assert.equal(parseFee(" 0 "), 0);
  for (const bad of ["", "  ", null, undefined, "-1", "10.5", "1e3", "abc", "1000001"]) assert.equal(parseFee(bad), null);
});

test("the till does not start an unpaid visit at 0", () => {
  assert.equal(tillFee(null), "");
  assert.equal(tillFee({ feeBdt: null }), "");
  assert.equal(tillFee({ feeBdt: 0 }), "");
  assert.equal(tillFee({ feeBdt: 600 }), "600");
  assert.equal(tillFee({ feeBdt: 0, paid: true }), "0");
});

test("the queue form has no prefilled fee", () => {
  const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
  const input = html.match(/<input name="feeBdt"[^>]*>/)[0];
  assert.doesNotMatch(input, /value=/);
  assert.match(input, /required/);
});

test("only assistants and doctors use the desk", () => {
  assert.equal(deskRefusal("ASSISTANT"), "");
  assert.equal(deskRefusal("DOCTOR"), "");
  assert.equal(deskRefusal("ADMIN"), "adminRefused");
  assert.equal(deskRefusal("SUPER_ADMIN"), "adminRefused");
  assert.equal(deskRefusal("PATIENT"), "roleRefused");
  assert.equal(deskRefusal(undefined), "roleRefused");
});

test("reads the role of a stored token", () => {
  const token = `x.${Buffer.from(JSON.stringify({ sub: "1", role: "ADMIN" })).toString("base64url")}.y`;
  assert.equal(tokenRole(token), "ADMIN");
  assert.equal(tokenRole("broken"), "");
});
