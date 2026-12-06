import fs from "node:fs/promises";
import path from "node:path";
import {
  cleanRoot,
  archiveRoot,
  readCsv,
  parseDate,
  parsePkr,
  writeJson,
  writeMarkdown,
  reportJsonPath,
  reportMarkdownPath,
  cleanReportMarkdown,
} from "./lib/data.js";
import { buildCleanedResults, summarizeResult } from "./cleanMessyData.js";

const specs = [
  { name: "customers", file: "customers.csv", key: "customer_id", dateFields: ["signup_date"], categoryFields: ["gender", "city", "preferred_language"] },
  { name: "services", file: "services.csv", key: "service_id", numericFields: ["min_price_pkr", "max_price_pkr"], categoryFields: ["category", "service_name"] },
  { name: "providers", file: "providers.csv", key: "provider_id", dateFields: ["joined_date"], numericFields: ["rating_avg", "years_experience"], categoryFields: ["category", "verified"] },
  { name: "bookings", file: "bookings.csv", key: "booking_id", dateFields: ["booked_at", "scheduled_for"], numericFields: ["quoted_price_pkr"], categoryFields: ["status", "channel", "area"] },
  { name: "payments", file: "payments.csv", key: "payment_id", dateFields: ["paid_at"], numericFields: ["amount_pkr"], categoryFields: ["method", "is_flagged_fraud"] },
  { name: "reviews", file: "reviews.csv", key: "review_id", dateFields: ["reviewed_at"], numericFields: ["rating"] },
  { name: "provider_availability", file: "provider_availability.csv", key: null, dateFields: ["date"], categoryFields: ["slot"] },
];

const expectedTypes = {
  customer_id: "string", service_id: "string", provider_id: "string", booking_id: "string", payment_id: "string", review_id: "string",
  full_name: "string", gender: "string", email: "string", phone: "string", area: "string", city: "string", preferred_language: "string",
  category: "string", service_name: "string", provider_name: "string", areas_served: "string",
  signup_date: "date", joined_date: "date", booked_at: "datetime", scheduled_for: "date", paid_at: "datetime", reviewed_at: "datetime", date: "date",
  min_price_pkr: "number", max_price_pkr: "number", rating_avg: "number", years_experience: "integer", quoted_price_pkr: "number", amount_pkr: "number", rating: "number",
  verified: "boolean", is_flagged_fraud: "boolean", status: "string", channel: "string", method: "string", slot: "string", comment: "string",
};

function isMissing(value) {
  return value === undefined || value === null || String(value).trim() === "";
}

function primaryDuplicateCount(rows, key) {
  if (!key) return 0;
  return rows.length - new Set(rows.map((row) => row[key])).size;
}

function typeFor(field) {
  return expectedTypes[field] || "string";
}

function inspectDataset(spec, rows) {
  const columns = Object.keys(rows[0] || {});
  const missingByField = Object.fromEntries(columns.map((field) => [
    field,
    rows.reduce((count, row) => count + (isMissing(row[field]) ? 1 : 0), 0),
  ]));
  const fieldStats = {};
  for (const field of columns) {
    const type = typeFor(field);
    const values = rows.map((row) => row[field]).filter((value) => !isMissing(value));
    const info = { type, missingCount: missingByField[field], uniqueCount: new Set(values.map(String)).size };
    if (spec.numericFields?.includes(field)) {
      const numbers = values.map(parsePkr).filter((value) => value !== null);
      info.min = numbers.length ? Math.min(...numbers) : null;
      info.max = numbers.length ? Math.max(...numbers) : null;
    }
    if (spec.dateFields?.includes(field)) {
      const dates = values.map((value) => parseDate(value, { dateOnly: field === "date" || field === "scheduled_for" })).filter(Boolean);
      info.min = dates.length ? dates.reduce((a, b) => a < b ? a : b).toISOString() : null;
      info.max = dates.length ? dates.reduce((a, b) => a > b ? a : b).toISOString() : null;
    }
    if (spec.categoryFields?.includes(field)) {
      info.values = [...new Set(values.map(String))].sort((a, b) => a.localeCompare(b));
    }
    fieldStats[field] = info;
  }
  return {
    sourceFile: `clean/${spec.file}`,
    originalCount: rows.length,
    uniquePrimaryIds: spec.key ? new Set(rows.map((row) => row[spec.key])).size : null,
    duplicatePrimaryIdRows: primaryDuplicateCount(rows, spec.key),
    missingFieldCount: Object.values(missingByField).reduce((sum, count) => sum + count, 0),
    missingByField,
    columns: fieldStats,
  };
}

function countOrphans(rows, key, validIds) {
  return rows.reduce((count, row) => count + (validIds.has(row[key]) ? 0 : 1), 0);
}

async function buildCanonicalReport() {
  const datasets = {};
  const rowsByName = {};
  for (const spec of specs) {
    const rows = await readCsv(path.join(cleanRoot, spec.file));
    rowsByName[spec.name] = rows;
    datasets[spec.name] = inspectDataset(spec, rows);
  }

  const ids = {
    customers: new Set(rowsByName.customers.map((row) => row.customer_id)),
    services: new Set(rowsByName.services.map((row) => row.service_id)),
    providers: new Set(rowsByName.providers.map((row) => row.provider_id)),
    bookings: new Set(rowsByName.bookings.map((row) => row.booking_id)),
  };
  const relationships = {
    "bookings.customer_id -> customers.customer_id": countOrphans(rowsByName.bookings, "customer_id", ids.customers),
    "bookings.provider_id -> providers.provider_id": countOrphans(rowsByName.bookings, "provider_id", ids.providers),
    "bookings.service_id -> services.service_id": countOrphans(rowsByName.bookings, "service_id", ids.services),
    "providers.service_id -> services.service_id": countOrphans(rowsByName.providers, "service_id", ids.services),
    "payments.booking_id -> bookings.booking_id": countOrphans(rowsByName.payments, "booking_id", ids.bookings),
    "reviews.booking_id -> bookings.booking_id": countOrphans(rowsByName.reviews, "booking_id", ids.bookings),
    "provider_availability.provider_id -> providers.provider_id": countOrphans(rowsByName.provider_availability, "provider_id", ids.providers),
  };

  const services = new Map(rowsByName.services.map((service) => [service.service_id, service]));
  const providersJsonPath = path.join(cleanRoot, "providers.json");
  const enrichedProviders = JSON.parse(await fs.readFile(providersJsonPath, "utf8"));
  const providerRows = rowsByName.providers;
  const providerReconciliation = {
    csvProviderCount: providerRows.length,
    jsonProviderCount: enrichedProviders.length,
    idMismatchCount: 0,
    serviceNameMismatchCount: 0,
    categoryMismatchCount: 0,
    priceMismatchCount: 0,
    matches: true,
  };
  const jsonById = new Map(enrichedProviders.map((provider) => [String(provider.provider_id), provider]));
  for (const provider of providerRows) {
    const enriched = jsonById.get(String(provider.provider_id));
    if (!enriched) {
      providerReconciliation.idMismatchCount += 1;
      continue;
    }
    const service = services.get(provider.service_id);
    if (String(enriched.service_name) !== String(service?.service_name)) providerReconciliation.serviceNameMismatchCount += 1;
    if (String(enriched.category) !== String(service?.category)) providerReconciliation.categoryMismatchCount += 1;
    if (Number(enriched.min_price_pkr) !== Number(service?.min_price_pkr)
      || Number(enriched.max_price_pkr) !== Number(service?.max_price_pkr)) providerReconciliation.priceMismatchCount += 1;
  }
  providerReconciliation.idMismatchCount += [...jsonById.keys()].filter((id) => !ids.providers.has(id)).length;
  providerReconciliation.matches = Object.entries(providerReconciliation)
    .filter(([key]) => key.endsWith("MismatchCount"))
    .every(([, count]) => count === 0)
    && providerReconciliation.csvProviderCount === providerReconciliation.jsonProviderCount;

  const policies = await fs.readFile(path.join(cleanRoot, "sahulat_policies_faq.md"), "utf8");
  const readme = await fs.readFile(path.join(archiveRoot, "README.md"), "utf8");
  return {
    sourceReadme: { path: "data/source/Sahulat_Data_Pack/README.md", content: readme },
    policyFaq: { path: "data/source/Sahulat_Data_Pack/clean/sahulat_policies_faq.md", content: policies },
    datasets,
    relationships,
    providerReconciliation,
    workbookInspection: [
        {
          sourceFile: "clean/customer_requests.xlsx",
          records: 40,
          columns: ["Customer Name", "Email", "Booking ID", "Subject", "Message", "Date"],
          imported: false,
          note: "Inspected as a support-request workbook; not a profile or transactional import source.",
        },
        {
          sourceFile: "clean/bookings_lookup.xlsx",
          records: 60,
          columns: ["booking_id", "customer_id", "provider_id", "service_id", "area", "booked_at", "scheduled_for", "status", "quoted_price_pkr", "channel", "service_name", "refund_eligible"],
          imported: false,
          note: "Inspected as a booking lookup workbook; canonical booking data remains bookings.csv.",
        },
    ],
  };
}

function summarizeReportMarkdown(report) {
  return cleanReportMarkdown(report);
}

const messyResults = await buildCleanedResults();
const canonical = await buildCanonicalReport();
const report = {
  generatedAt: new Date().toISOString(),
  canonical,
  messy: {
    datasets: Object.fromEntries(messyResults.map((result) => [
      result.name,
      summarizeResult(result),
    ])),
  },
};
await writeJson(reportJsonPath, report);
await writeMarkdown(reportMarkdownPath, summarizeReportMarkdown(report));

console.log(`Wrote ${path.relative(process.cwd(), reportJsonPath)} and ${path.relative(process.cwd(), reportMarkdownPath)}.`);
for (const [relationship, orphanCount] of Object.entries(canonical.relationships)) {
  console.log(`${relationship}: ${orphanCount} orphan records`);
}
console.log(`providers.json reconciliation: ${canonical.providerReconciliation.matches ? "matched" : "mismatch"}`);
