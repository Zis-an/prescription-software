import assert from "node:assert/strict";
import test from "node:test";
import { openGateway } from "../src/checkout.js";

const session = { gatewayPageUrl: "https://sandbox.sslcommerz.com/pay", tranId: "COS1" };
const never = () => assert.fail("must not navigate");

test("a browser navigates to the gateway", async () => {
  let to;
  assert.equal(await openGateway(session, { navigate: (u) => (to = u) }), null);
  assert.equal(to, session.gatewayPageUrl);
});

test("desktop uses the separate window and returns its result", async () => {
  const desktop = { openPayment: async (url, tran) => ({ pay: url && tran === "COS1" ? "success" : "fail" }) };
  assert.equal(await openGateway(session, { desktop, navigate: never }), "success");
});

test("desktop never navigates in place", async () => {
  await assert.rejects(openGateway(session, { desktop: {}, navigate: never }));
  await assert.rejects(openGateway({ gatewayPageUrl: "http://example.com" }, { navigate: never }));
  await assert.rejects(openGateway({}, { navigate: never }));
});
