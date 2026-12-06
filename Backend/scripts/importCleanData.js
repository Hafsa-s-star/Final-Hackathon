import "dotenv/config";
import fs from "node:fs/promises";
import path from "node:path";
import mongoose from "mongoose";
import connectDB from "../src/db/db.js";
import Customer from "../src/models/customer.model.js";
import Service from "../src/models/service.model.js";
import Provider from "../src/models/provider.model.js";
import Booking from "../src/models/booking.model.js";
import Payment from "../src/models/payment.model.js";
import Review from "../src/models/review.model.js";
import ProviderAvailability from "../src/models/provider-availability.model.js";
import {
  cleanRoot,
  readCsv,
  parseDate,
  parsePkr,
  archiveRoot,
  projectRoot,
  writeJson,
} from "./lib/data.js";

const reportPath = path.join(projectRoot, "data", "import-report.json");

function assertUnique(rows, key, label, rejected) {
  const seen = new Set();
  for (let index = 0; index < rows.length; index += 1) {
    const row = rows[index];
    const id = String(row[key] ?? "");
    if (!id) rejected.push({ dataset: label, rowNumber: index + 2, recordId: "(blank)", reason: `missing_${key}` });
    else if (seen.has(id)) rejected.push({ dataset: label, rowNumber: index + 2, recordId: id, reason: `duplicate_${key}` });
    seen.add(id);
  }
  return seen;
}

function assertUniqueBy(rows, keyFields, label, rejected) {
  const seen = new Set();
  for (let index = 0; index < rows.length; index += 1) {
    const row = rows[index];
    const key = JSON.stringify(keyFields.map((field) => row[field]));
    if (seen.has(key)) rejected.push({
      dataset: label,
      rowNumber: index + 2,
      recordId: key,
      reason: `duplicate_${keyFields.join("_")}`,
    });
    seen.add(key);
  }
  return seen;
}

function toBoolean(value, field) {
  const normalized = String(value).trim().toLowerCase();
  if (["true", "1"].includes(normalized)) return true;
  if (["false", "0"].includes(normalized)) return false;
  throw new Error(`Invalid boolean in ${field}: ${value}`);
}

function toNumber(value, field, { allowNull = false } = {}) {
  if ((value === "" || value === null || value === undefined) && allowNull) return null;
  const number = parsePkr(value);
  if (number === null) throw new Error(`Invalid number in ${field}: ${value}`);
  return number;
}

function toDate(value, field, { allowNull = false } = {}) {
  if ((value === "" || value === null || value === undefined) && allowNull) return null;
  const date = parseDate(value, { dateOnly: field === "scheduled_for" || field === "signup_date" || field === "joined_date" || field === "reviewed_at" });
  if (!date) throw new Error(`Invalid date in ${field}: ${value}`);
  return date;
}

function mapDataset(rows, key, mapper, datasetName, rejected) {
  const mappedRows = [];
  for (let index = 0; index < rows.length; index += 1) {
    const row = rows[index];
    try {
      const mapped = mapper(row);
      mapped._id = String(row[key]);
      mapped[key] = String(row[key]);
      mapped.record_source = "dataset";
      mappedRows.push(mapped);
    } catch (error) {
      rejected.push({
        dataset: datasetName,
        rowNumber: index + 2,
        recordId: String(row[key] ?? "(blank)"),
        reason: error.message,
      });
    }
  }
  return mappedRows;
}

async function validateProviderEnrichment(providers, services) {
  const jsonPath = path.join(cleanRoot, "providers.json");
  const enriched = JSON.parse(await fs.readFile(jsonPath, "utf8"));
  const serviceById = new Map(services.map((service) => [service.service_id, service]));
  const providerById = new Map(providers.map((provider) => [provider.provider_id, provider]));
  const rejected = [];
  if (enriched.length !== providers.length) {
    rejected.push({ dataset: "providers.json", recordId: "(dataset)", reason: `record_count_mismatch_${enriched.length}_vs_${providers.length}` });
  }
  const enrichedIds = new Set();
  for (const row of enriched) {
    const providerId = String(row.provider_id || "");
    if (!providerId || enrichedIds.has(providerId)) {
      rejected.push({ dataset: "providers.json", recordId: providerId || "(blank)", reason: providerId ? "duplicate_provider_id" : "missing_provider_id" });
      continue;
    }
    enrichedIds.add(providerId);
    const provider = providerById.get(String(row.provider_id));
    if (!provider) {
      rejected.push({ dataset: "providers.json", recordId: String(row.provider_id || "(blank)"), reason: "provider_id_not_found_in_providers_csv" });
      continue;
    }
    const service = serviceById.get(provider.service_id);
    if (!service
      || row.service_name !== service.service_name
      || row.category !== service.category
      || Number(row.min_price_pkr) !== Number(service.min_price_pkr)
      || Number(row.max_price_pkr) !== Number(service.max_price_pkr)) {
      rejected.push({ dataset: "providers.json", recordId: provider.provider_id, reason: "service_name_category_or_price_mismatch" });
    }
  }
  for (const providerId of providerById.keys()) {
    if (!enrichedIds.has(providerId)) rejected.push({ dataset: "providers.csv", recordId: providerId, reason: "provider_missing_from_providers_json" });
  }
  if (rejected.length) {
    await writeJson(reportPath, { generatedAt: new Date().toISOString(), status: "rejected", rejected });
    throw new Error(`Provider enrichment validation found ${rejected.length} mismatch(es). See data/import-report.json.`);
  }
}

async function validateRelationships({ customers, services, providers, bookings, payments, reviews, availability }) {
  const rejected = [];
  const customerIds = assertUnique(customers, "customer_id", "customers.csv", rejected);
  const serviceIds = assertUnique(services, "service_id", "services.csv", rejected);
  const providerIds = assertUnique(providers, "provider_id", "providers.csv", rejected);
  const bookingIds = assertUnique(bookings, "booking_id", "bookings.csv", rejected);
  assertUnique(payments, "payment_id", "payments.csv", rejected);
  assertUnique(reviews, "review_id", "reviews.csv", rejected);
  assertUniqueBy(reviews, ["booking_id"], "reviews.csv", rejected);
  assertUniqueBy(availability, ["provider_id", "date", "slot"], "provider_availability.csv", rejected);

  const emailKeys = new Set();
  for (let index = 0; index < customers.length; index += 1) {
    const email = String(customers[index].email ?? "").trim().toLowerCase();
    if (email && emailKeys.has(email)) {
      rejected.push({
        dataset: "customers.csv",
        rowNumber: index + 2,
        recordId: customers[index].customer_id,
        reason: "duplicate_email_conflicts_with_unique_profile_index",
      });
    }
    if (email) emailKeys.add(email);
  }

  const relations = [
    ["bookings.customer_id", bookings, "customer_id", customerIds],
    ["bookings.provider_id", bookings, "provider_id", providerIds],
    ["bookings.service_id", bookings, "service_id", serviceIds],
    ["providers.service_id", providers, "service_id", serviceIds],
    ["payments.booking_id", payments, "booking_id", bookingIds],
    ["reviews.booking_id", reviews, "booking_id", bookingIds],
    ["provider_availability.provider_id", availability, "provider_id", providerIds],
  ];
  for (const [label, rows, field, validIds] of relations) {
    for (const row of rows) {
      if (!validIds.has(row[field])) {
        rejected.push({ dataset: label.split(".")[0], recordId: row.booking_id || row.payment_id || row.review_id || row.provider_id || "(unknown)", reason: `orphan_${label}` });
      }
    }
  }
  if (rejected.length) {
    await writeJson(reportPath, { generatedAt: new Date().toISOString(), status: "rejected", rejected });
    throw new Error(`Canonical dataset validation failed with ${rejected.length} duplicate, missing, or orphan record(s). See data/import-report.json.`);
  }
  return { customerIds, serviceIds, providerIds, bookingIds };
}

async function insertOnly(Model, documents, key) {
  if (!documents.length) return { inserted: 0, alreadyPresent: 0, skippedApplicationRecords: 0 };
  const keys = Array.isArray(key) ? key : [key];
  const filterFor = (document) => Object.fromEntries(keys.map((field) => [field, document[field]]));
  const existingQuery = keys.length === 1
    ? { [keys[0]]: { $in: documents.map((document) => document[keys[0]]) } }
    : { $or: documents.map(filterFor) };
  const existing = await Model.find(existingQuery).select(`${keys.join(" ")} record_source`).lean();
  const compoundKey = (document) => JSON.stringify(keys.map((field) => document[field]));
  const existingMap = new Map(existing.map((document) => [compoundKey(document), document]));
  const operations = documents.map((document) => ({
    updateOne: {
      filter: filterFor(document),
      update: { $setOnInsert: document },
      upsert: true,
    },
  }));
  const result = await Model.bulkWrite(operations, { ordered: false });
  return {
    inserted: result.upsertedCount,
    alreadyPresent: existing.filter((document) => document.record_source === "dataset").length,
    skippedApplicationRecords: existing.filter((document) => document.record_source === "application").length,
    existingRecords: existingMap.size,
  };
}

async function main() {
  const fileNames = [
    "customers.csv",
    "services.csv",
    "providers.csv",
    "bookings.csv",
    "payments.csv",
    "reviews.csv",
    "provider_availability.csv",
  ];
  const datasets = Object.fromEntries(await Promise.all(fileNames.map(async (fileName) => [
    fileName,
    await readCsv(path.join(cleanRoot, fileName)),
  ])));
  const { customerIds, serviceIds, providerIds, bookingIds } = await validateRelationships({
    customers: datasets["customers.csv"],
    services: datasets["services.csv"],
    providers: datasets["providers.csv"],
    bookings: datasets["bookings.csv"],
    payments: datasets["payments.csv"],
    reviews: datasets["reviews.csv"],
    availability: datasets["provider_availability.csv"],
  });
  await validateProviderEnrichment(datasets["providers.csv"], datasets["services.csv"]);

  const mappingRejections = [];
  const customerDocs = mapDataset(datasets["customers.csv"], "customer_id", (row) => ({
    full_name: row.full_name,
    gender: row.gender || null,
    email: row.email || null,
    phone: row.phone || null,
    area: row.area || null,
    city: row.city || null,
    signup_date: toDate(row.signup_date, "signup_date", { allowNull: true }),
    preferred_language: row.preferred_language || null,
  }), "customers.csv", mappingRejections);
  const serviceDocs = mapDataset(datasets["services.csv"], "service_id", (row) => ({
    category: row.category,
    service_name: row.service_name,
    min_price_pkr: toNumber(row.min_price_pkr, "min_price_pkr"),
    max_price_pkr: toNumber(row.max_price_pkr, "max_price_pkr"),
  }), "services.csv", mappingRejections);
  const providerDocs = mapDataset(datasets["providers.csv"], "provider_id", (row) => ({
    provider_name: row.provider_name,
    service_id: row.service_id,
    category: row.category,
    areas_served: row.areas_served,
    rating_avg: toNumber(row.rating_avg, "rating_avg", { allowNull: true }),
    years_experience: toNumber(row.years_experience, "years_experience"),
    verified: toBoolean(row.verified, "verified"),
    joined_date: toDate(row.joined_date, "joined_date", { allowNull: true }),
  }), "providers.csv", mappingRejections);
  const bookingDocs = mapDataset(datasets["bookings.csv"], "booking_id", (row) => ({
    customer_id: row.customer_id,
    provider_id: row.provider_id,
    service_id: row.service_id,
    area: row.area,
    booked_at: toDate(row.booked_at, "booked_at"),
    scheduled_for: toDate(row.scheduled_for, "scheduled_for"),
    status: row.status,
    quoted_price_pkr: toNumber(row.quoted_price_pkr, "quoted_price_pkr", { allowNull: true }),
    channel: row.channel,
  }), "bookings.csv", mappingRejections);
  const paymentDocs = mapDataset(datasets["payments.csv"], "payment_id", (row) => ({
    booking_id: row.booking_id,
    method: row.method,
    amount_pkr: toNumber(row.amount_pkr, "amount_pkr"),
    paid_at: toDate(row.paid_at, "paid_at"),
    is_flagged_fraud: toBoolean(row.is_flagged_fraud, "is_flagged_fraud"),
  }), "payments.csv", mappingRejections);
  const reviewDocs = mapDataset(datasets["reviews.csv"], "review_id", (row) => ({
    booking_id: row.booking_id,
    rating: toNumber(row.rating, "rating"),
    comment: row.comment,
    reviewed_at: toDate(row.reviewed_at, "reviewed_at"),
    record_source: "dataset",
  }), "reviews.csv", mappingRejections);
  const availabilityDocs = datasets["provider_availability.csv"].flatMap((row, index) => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(row.date) || !row.slot?.trim()) {
      mappingRejections.push({
        dataset: "provider_availability.csv",
        rowNumber: index + 2,
        recordId: row.provider_id || "(blank)",
        reason: "invalid_date_or_missing_slot",
      });
      return [];
    }
    return [{
      provider_id: row.provider_id,
      date: row.date,
      slot: row.slot,
      record_source: "dataset",
    }];
  });

  if (mappingRejections.length) {
    await writeJson(reportPath, {
      generatedAt: new Date().toISOString(),
      status: "rejected",
      rejected: mappingRejections,
    });
    throw new Error(`Canonical dataset contains ${mappingRejections.length} invalid field value(s). See data/import-report.json.`);
  }

  if (customerIds.size !== customerDocs.length || serviceIds.size !== serviceDocs.length
    || providerIds.size !== providerDocs.length || bookingIds.size !== bookingDocs.length) {
    throw new Error("Dataset IDs failed uniqueness checks before import.");
  }

  if (process.argv.includes("--dry-run")) {
    const report = {
      generatedAt: new Date().toISOString(),
      source: path.relative(projectRoot, archiveRoot),
      status: "validated-dry-run",
      mode: "no database connection or writes performed",
      datasets: Object.fromEntries(fileNames.map((fileName) => [fileName, datasets[fileName].length])),
    };
    await writeJson(reportPath, report);
    console.log(JSON.stringify(report, null, 2));
    return;
  }

  await connectDB();
  const models = [Customer, Service, Provider, Booking, Payment, Review, ProviderAvailability];
  await Promise.all(models.map((Model) => Model.init()));
  const importSummary = {};
  try {
    for (const [name, Model, documents, key] of [
      ["customers", Customer, customerDocs, "customer_id"],
      ["services", Service, serviceDocs, "service_id"],
      ["providers", Provider, providerDocs, "provider_id"],
      ["bookings", Booking, bookingDocs, "booking_id"],
      ["payments", Payment, paymentDocs, "payment_id"],
      ["reviews", Review, reviewDocs, "review_id"],
      ["providerAvailability", ProviderAvailability, availabilityDocs, ["provider_id", "date", "slot"]],
    ]) {
      importSummary[name] = await insertOnly(Model, documents, key);
    }
    const report = {
      generatedAt: new Date().toISOString(),
      source: path.relative(projectRoot, archiveRoot),
      status: "completed",
      mode: "insert-only; existing dataset and application records are not updated",
      datasets: importSummary,
      sourceCounts: Object.fromEntries(fileNames.map((fileName) => [fileName, datasets[fileName].length])),
    };
    await writeJson(reportPath, report);
    console.log(JSON.stringify(report, null, 2));
  } finally {
    await mongoose.disconnect();
  }
}

main().catch(async (error) => {
  console.error(`Dataset import failed: ${error.message}`);
  if (mongoose.connection.readyState !== 0) await mongoose.disconnect();
  process.exitCode = 1;
});
