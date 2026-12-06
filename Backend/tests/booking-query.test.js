import assert from "node:assert/strict";
import test from "node:test";
import { escapeRegex, pageMetadata, parsePagination } from "../src/utils/booking-query.js";

test("booking pagination validates positive values and caps page size", () => {
  assert.deepEqual(parsePagination({ page: "2", limit: "500" }, 10), {
    page: 2,
    limit: 100,
    skip: 100,
  });
  assert.equal(parsePagination({ page: "0", limit: "10" }), null);
  assert.equal(parsePagination({ page: "1.5", limit: "10" }), null);
});

test("booking search escapes regular-expression metacharacters", () => {
  assert.equal(escapeRegex("SH-2026.(0001)"), "SH-2026\\.\\(0001\\)");
  assert.deepEqual(pageMetadata(21, 2, 10), { page: 2, limit: 10, total: 21, totalPages: 3 });
});
