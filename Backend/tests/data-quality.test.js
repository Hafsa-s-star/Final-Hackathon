import assert from "node:assert/strict";
import { test } from "node:test";
import {
  downloadDataQualityCsv,
  getDataQualityReport,
  summarizeDataQualityReport,
} from "../src/controllers/admin-data-quality.controller.js";
import { outputRoot } from "../scripts/lib/data.js";

function dataSet(overrides = {}) {
  return {
    originalCount: 3,
    cleanedCount: 1,
    rejectedCount: 2,
    duplicateRecords: 1,
    corrections: [{ reason: "trim_whitespace" }, { reason: "trim_whitespace" }, { reason: "normalize_date" }],
    warnings: [{ reason: "missing_email_preserved_blank" }],
    findings: { orphan_customer_id: 1 },
    qualityIssues: [
      { reason: "missing_quoted_price_pkr" },
      { reason: "orphan_customer_id" },
    ],
    ...overrides,
  };
}

test("data quality summary totals missing, duplicate, rejected, corrected and orphan records", () => {
  const report = summarizeDataQualityReport({
    generatedAt: "2026-12-06T00:00:00.000Z",
    messy: {
      datasets: {
        customers_messy: dataSet(),
        bookings_messy: dataSet({ warnings: [], qualityIssues: [], findings: {} }),
        payments_messy: dataSet({ warnings: [], qualityIssues: [], findings: {} }),
      },
    },
    canonical: { relationships: { "bookings.customer_id -> customers.customer_id": 0 } },
  });

  assert.equal(report.complete, true);
  assert.deepEqual(report.totals, {
    sourceCount: 9,
    cleanedCount: 3,
    rejectedCount: 6,
    duplicateCount: 3,
    missingFieldCount: 2,
    invalidCount: 6,
    correctedValueCount: 9,
    orphanRelationshipCount: 1,
  });
  assert.deepEqual(report.datasets[0].correctionCounts, { trim_whitespace: 2, normalize_date: 1 });
  assert.equal("sourceRecord" in report.datasets[0], false);
  assert.equal("sourceReadme" in report, false);
});

test("data quality summary refuses reports missing canonical relationship checks", () => {
  assert.equal(summarizeDataQualityReport({ messy: { datasets: {} } }), null);
});

test("data quality summary flags unaccounted source rows", () => {
  const report = summarizeDataQualityReport({
    generatedAt: "2026-12-06T00:00:00.000Z",
    messy: {
      datasets: {
        customers_messy: dataSet({ cleanedCount: 0 }),
        bookings_messy: dataSet(),
        payments_messy: dataSet(),
      },
    },
    canonical: { relationships: {} },
  });
  assert.equal(report.datasets[0].complete, false);
  assert.equal(report.complete, false);
});

test("CSV downloads reject dataset and kind values outside the allow-list", async () => {
  const response = {
    statusCode: 200,
    body: null,
    status(code) { this.statusCode = code; return this; },
    json(body) { this.body = body; return this; },
  };
  await downloadDataQualityCsv({ params: { dataset: "..", kind: ".." } }, response, (error) => { throw error; });
  assert.equal(response.statusCode, 404);
  assert.equal(response.body.message, "Cleaning report file not found.");
});

test("admin report response contains generated counts without raw source content", async () => {
  const response = {
    statusCode: 200,
    body: null,
    status(code) { this.statusCode = code; return this; },
    json(body) { this.body = body; return this; },
  };
  await getDataQualityReport({}, response, (error) => { throw error; });
  assert.equal(response.statusCode, 200);
  assert.equal(response.body.totals.sourceCount, 14446);
  assert.equal(response.body.totals.cleanedCount, 14161);
  assert.equal(response.body.complete, true);
  assert.equal("canonical" in response.body, false);
  assert.equal("sourceReadme" in response.body, false);
});

test("clean CSV download resolves only the configured generated file", async () => {
  const response = {
    file: null,
    download(filePath, fileName, callback) {
      this.file = { filePath, fileName };
      callback();
    },
  };
  await downloadDataQualityCsv({ params: { dataset: "customers", kind: "clean" } }, response, (error) => { throw error; });
  assert.equal(response.file.filePath, `${outputRoot}\\customers.csv`);
  assert.equal(response.file.fileName, "customers.csv");
});
