// Runs with Node's built-in TypeScript support (Node 23.6+ strips types natively).
import assert from "node:assert/strict";
import { beforeEach, test } from "node:test";
import { allowAttempt, resetRateLimits } from "../../lib/rate-limit.ts";

beforeEach(() => resetRateLimits());

test("allows up to the limit within the window, then refuses", () => {
  const t0 = 1_000_000;
  for (let i = 0; i < 3; i++) assert.equal(allowAttempt("ip:a", 3, 60_000, t0 + i), true);
  assert.equal(allowAttempt("ip:a", 3, 60_000, t0 + 10), false);
});

test("refused attempts aren't counted, and the window slides", () => {
  const t0 = 2_000_000;
  for (let i = 0; i < 3; i++) allowAttempt("ip:b", 3, 60_000, t0);
  for (let i = 0; i < 10; i++) assert.equal(allowAttempt("ip:b", 3, 60_000, t0 + 1000), false);
  assert.equal(allowAttempt("ip:b", 3, 60_000, t0 + 60_001), true);
});

test("keys are independent", () => {
  const t0 = 3_000_000;
  assert.equal(allowAttempt("ip:c", 1, 60_000, t0), true);
  assert.equal(allowAttempt("ip:c", 1, 60_000, t0), false);
  assert.equal(allowAttempt("ip:d", 1, 60_000, t0), true);
});

test("a flood of different keys can't grow memory without bound", () => {
  for (let i = 0; i < 12_000; i++) allowAttempt(`flood:${i}`, 5, 60_000, 4_000_000);
  // The oldest keys were dropped; recent ones are still counted.
  assert.equal(allowAttempt("flood:11999", 1, 60_000, 4_000_001), false);
  assert.equal(allowAttempt("flood:0", 1, 60_000, 4_000_001), true);
});
