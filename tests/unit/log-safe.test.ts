import assert from "node:assert/strict";
import { test } from "node:test";
import { safePath } from "../../lib/log-safe.ts";

test("private booking links and query strings never reach the logs", () => {
  const secret = "a".repeat(64);
  assert.equal(safePath(`/manage/${secret}`), "/manage/[link]");
  assert.equal(safePath(`/manage/${secret}?x=1`), "/manage/[link]");
  assert.equal(safePath("/admin/bookings?q=9812345678"), "/admin/bookings");
  assert.equal(safePath("/book#top"), "/book");
  assert.equal(safePath("/services"), "/services");
});
