import { strict as assert } from "node:assert";
import { test } from "node:test";
import { moved, movedIndex } from "./reorder.ts";

test("moved puts an item in its new place and leaves the source alone", () => {
  const list = ["a", "b", "c", "d"];
  assert.deepEqual(moved(list, 0, 2), ["b", "c", "a", "d"]);
  assert.deepEqual(moved(list, 3, 0), ["d", "a", "b", "c"]);
  assert.deepEqual(moved(list, 1, 9), list);
  assert.deepEqual(list, ["a", "b", "c", "d"]);
});

test("movedIndex follows an item within a sub-list; the others keep their place", () => {
  const slots = [1, 4, 6];
  // The first of the sub-list goes last: 4 and 6 step up.
  assert.equal(movedIndex(slots, 0, 2, 1), 6);
  assert.equal(movedIndex(slots, 0, 2, 4), 1);
  assert.equal(movedIndex(slots, 0, 2, 6), 4);
  assert.equal(movedIndex(slots, 0, 2, 5), 5);
});
