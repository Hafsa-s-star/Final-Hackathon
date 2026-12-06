import assert from "node:assert/strict";
import { PassThrough } from "node:stream";
import { test } from "node:test";
import { exportAdminReport, sendPdf } from "../src/controllers/admin-report-export.controller.js";

test("PDF report renderer produces a downloadable PDF with report metadata", async () => {
  const response = new PassThrough();
  response.set = function set(headers) {
    this.headers = headers;
    return this;
  };
  const chunks = [];
  const finished = new Promise((resolve, reject) => {
    response.on("data", (chunk) => chunks.push(chunk));
    response.on("end", () => resolve(Buffer.concat(chunks)));
    response.on("error", reject);
  });

  sendPdf(
    response,
    "customers",
    "Customers",
    [{ customer_id: "C1", full_name: "Test Record" }],
    ["report_generated_at", "applied_filters", "customer_id", "full_name"],
    new Date("2026-12-06T00:00:00.000Z"),
    "Area: Clifton",
    (error) => { if (error) response.destroy(error); },
  );
  const document = await finished;
  assert.equal(document.subarray(0, 5).toString(), "%PDF-");
  assert.equal(response.headers["Content-Type"], "application/pdf");
  assert.match(response.headers["Content-Disposition"], /\.pdf"/);
});

test("report export rejects unsupported report types before querying data", async () => {
  const response = {
    statusCode: 200,
    body: null,
    status(code) { this.statusCode = code; return this; },
    json(body) { this.body = body; return this; },
  };
  await exportAdminReport({ query: { type: "unknown" } }, response, (error) => { throw error; });
  assert.equal(response.statusCode, 400);
  assert.match(response.body.message, /data-quality/);
});
