import assert from "node:assert/strict";
import { test } from "node:test";
import { getAnalyticsFilters } from "../src/controllers/admin.controller.js";

test("empty analytics date filters are treated as no date range", () => {
  const parsed = getAnalyticsFilters({ from: "", to: "" });
  assert.deepEqual(parsed, { filters: {} });
});

test("non-empty analytics dates remain validated", () => {
  const parsed = getAnalyticsFilters({ from: "2026-02-30" });
  assert.equal(parsed.error, "from must be a valid calendar date.");
});
