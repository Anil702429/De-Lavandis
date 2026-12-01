import assert from "node:assert/strict";
import { test } from "node:test";
import { formatBs, toBs } from "../../lib/nepali-date.ts";

test("BS New Years land on their published AD dates", () => {
  for (const [ad, year] of [["2023-04-14", 2080], ["2024-04-13", 2081], ["2025-04-14", 2082], ["2026-04-14", 2083], ["2027-04-14", 2084]] as const) {
    assert.deepEqual(toBs(ad), { year, month: 1, day: 1 }, ad);
  }
  // The day before New Year is the last of Chaitra.
  assert.equal(toBs("2025-04-13")?.month, 12);
});

test("BS dates read as day, month name and year", () => {
  assert.equal(formatBs("2026-12-01"), "15 Mangsir 2083");
  assert.equal(formatBs("2026-12-01", { year: false }), "15 Mangsir");
  assert.equal(formatBs("not a date"), "");
});
