import fs from "node:fs/promises";
import path from "node:path";
import { outputRoot, rejectedRoot, reportJsonPath } from "../../scripts/lib/data.js";

const datasetFiles = {
  customers: { reportKeys: ["customers_messy", "customers_messy.csv"], clean: "customers.csv", rejected: "customers_rejected.csv" },
  bookings: { reportKeys: ["bookings_messy", "bookings_messy.csv"], clean: "bookings.csv", rejected: "bookings_rejected.csv" },
  payments: { reportKeys: ["payments_messy", "payments_messy.csv"], clean: "payments.csv", rejected: "payments_rejected.csv" },
};

function countReasons(records) {
  return records.reduce((counts, record) => {
    const reason = record.reason;
    if (reason) counts[reason] = (counts[reason] || 0) + 1;
    return counts;
  }, {});
}

function summarizeDataset(name, data) {
  const { qualityIssues, warnings, corrections, findings } = data;
  const sourceCount = data.originalCount;
  const cleanedCount = data.cleanedCount;
  const rejectedCount = data.rejectedCount;
  const correctionCounts = corrections.reduce((counts, correction) => {
    if (correction.reason) counts[correction.reason] = (counts[correction.reason] || 0) + 1;
    return counts;
  }, {});
  const missingFieldCount = qualityIssues.filter((issue) => issue.reason?.startsWith("missing_")).length
    + warnings.filter((warning) => warning.reason?.startsWith("missing_")).length;
  const orphanRelationshipCount = qualityIssues.filter((issue) => issue.reason?.startsWith("orphan_")).length;

  return {
    name,
    sourceFile: data.sourceFile,
    sourceCount,
    cleanedCount,
    rejectedCount,
    duplicateCount: data.duplicateRecords,
    missingFieldCount,
    invalidCount: rejectedCount,
    correctedValueCount: corrections.length,
    orphanRelationshipCount,
    accountedCount: cleanedCount + rejectedCount,
    complete: cleanedCount + rejectedCount === sourceCount,
    findings,
    warningCounts: countReasons(warnings),
    correctionCounts,
  };
}

export function summarizeDataQualityReport(report) {
  if (!report?.messy?.datasets || !report?.canonical?.relationships
    || !Number.isFinite(Date.parse(report.generatedAt))
    || typeof report.canonical.relationships !== "object"
    || Array.isArray(report.canonical.relationships)) return null;
  const datasets = Object.entries(datasetFiles).map(([name, config]) => {
    const source = config.reportKeys.map((key) => report.messy.datasets[key]).find(Boolean);
    const counts = ["originalCount", "cleanedCount", "rejectedCount", "duplicateRecords"];
    const valid = source
      && counts.every((field) => Number.isSafeInteger(source[field]) && source[field] >= 0)
      && Array.isArray(source.corrections)
      && Array.isArray(source.warnings)
      && Array.isArray(source.qualityIssues)
      && source.findings && typeof source.findings === "object" && !Array.isArray(source.findings);
    if (!valid) return null;
    return source ? summarizeDataset(name, source) : null;
  });
  if (datasets.some((dataset) => dataset === null)) return null;

  const canonicalRelationships = Object.entries(report.canonical.relationships)
    .map(([relationship, orphanCount]) => ({ relationship, orphanCount }));
  if (canonicalRelationships.some((item) => !Number.isSafeInteger(item.orphanCount) || item.orphanCount < 0)) return null;
  const totals = datasets.reduce((total, dataset) => {
    total.sourceCount += dataset.sourceCount;
    total.cleanedCount += dataset.cleanedCount;
    total.rejectedCount += dataset.rejectedCount;
    total.duplicateCount += dataset.duplicateCount;
    total.missingFieldCount += dataset.missingFieldCount;
    total.invalidCount += dataset.invalidCount;
    total.correctedValueCount += dataset.correctedValueCount;
    total.orphanRelationshipCount += dataset.orphanRelationshipCount;
    return total;
  }, {
    sourceCount: 0,
    cleanedCount: 0,
    rejectedCount: 0,
    duplicateCount: 0,
    missingFieldCount: 0,
    invalidCount: 0,
    correctedValueCount: 0,
    orphanRelationshipCount: 0,
  });
  const canonicalOrphanCount = canonicalRelationships.reduce((sum, item) => sum + item.orphanCount, 0);

  return {
    generatedAt: report.generatedAt,
    complete: datasets.every((dataset) => dataset.complete),
    totals: { ...totals, orphanRelationshipCount: totals.orphanRelationshipCount + canonicalOrphanCount },
    datasets,
    canonicalRelationships,
  };
}

async function getDataQualityReport(_req, res, next) {
  let report;
  try {
    report = JSON.parse(await fs.readFile(reportJsonPath, "utf8"));
  } catch (error) {
    if (error.code === "ENOENT") {
      return res.status(503).json({ message: "Generate the data quality report with `npm run data:clean` and `npm run data:report` first." });
    }
    return next(error);
  }

  const summary = summarizeDataQualityReport(report);
  if (!summary) {
    return res.status(503).json({ message: "The data quality report is incomplete. Run `npm run data:clean` and `npm run data:report` again." });
  }
  return res.json(summary);
}

async function downloadDataQualityCsv(req, res, next) {
  const files = datasetFiles[req.params.dataset];
  const fileName = files?.[req.params.kind];
  if (!fileName) return res.status(404).json({ message: "Cleaning report file not found." });

  const directory = req.params.kind === "clean" ? outputRoot : rejectedRoot;
  const filePath = path.join(directory, fileName);
  try {
    await fs.access(filePath);
  } catch (error) {
    if (error.code === "ENOENT") return res.status(404).json({ message: "Cleaning output is missing. Run `npm run data:clean` first." });
    return next(error);
  }
  return res.download(filePath, fileName, (error) => {
    if (error) next(error);
  });
}

export { downloadDataQualityCsv, getDataQualityReport };
