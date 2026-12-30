import { test } from "node:test";
import assert from "node:assert/strict";
import { pullCursor, pullPage } from "./pull-page";

const rows = (...ms: number[]) => ms.map((t) => ({ updatedAt: new Date(t) }));
const from = (all: { updatedAt: Date }[], since: Date) => async ({ take, at }: { take?: number; at?: Date }) =>
  at ? all.filter((r) => +r.updatedAt === +at) : all.filter((r) => r.updatedAt >= since).slice(0, take);

test("a full page of rows with one timestamp still moves on", async () => {
  const since = new Date(1000);
  const page = await pullPage(3, since, from(rows(1000, 1000, 1000, 1000, 2000), since));
  assert.equal(page.rows.length, 4);
  assert.deepEqual(pullCursor([page], since), { cursor: new Date(1001).toISOString(), hasMore: true });
});

test("the cursor stops at the earliest cut", async () => {
  const since = new Date(0);
  const a = await pullPage(2, since, from(rows(10, 20, 30), since));
  const b = await pullPage(2, since, from(rows(50), since));
  assert.deepEqual(pullCursor([a, b], since), { cursor: new Date(20).toISOString(), hasMore: true });
  assert.deepEqual(pullCursor([b], since), { cursor: new Date(50).toISOString(), hasMore: false });
});
