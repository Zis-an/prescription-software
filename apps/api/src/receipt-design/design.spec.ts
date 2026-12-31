import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { cleanDesign, DesignError } from "./design";

const png = "data:image/png;base64,iVBORw0KGgo=";

describe("cleanDesign", () => {
  it("keeps what is known and leaves out what is empty", () => {
    assert.deepEqual(cleanDesign({ logo: png, title: "  Cash memo \n x", header: " A \n\n B ", footer: "", hide: ["bmdc", "amount", "age"], colour: "red" }), {
      logo: png,
      logoSize: "m",
      title: "Cash memo",
      header: "A\nB",
      hide: ["age", "bmdc"],
    });
    assert.deepEqual(cleanDesign({}), {});
  });

  it("refuses anything but a small PNG or JPEG as logo", () => {
    for (const logo of ["https://x.test/a.png", "data:image/svg+xml;base64,PHN2Zz4=", 'data:image/png;base64,AA" onerror="x', `data:image/png;base64,${"A".repeat(400_001)}`, 5]) {
      assert.throws(() => cleanDesign({ logo }), DesignError);
    }
    assert.throws(() => cleanDesign(null), DesignError);
  });
});
