import "dotenv/config";
import ExcelJS from "exceljs";
import { createHash } from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import mongoose from "mongoose";
import connectDB from "../src/db/db.js";
import Booking from "../src/models/booking.model.js";
import BookingLookup from "../src/models/booking-lookup.model.js";
import Customer from "../src/models/customer.model.js";
import Provider from "../src/models/provider.model.js";
import Service from "../src/models/service.model.js";
import SupportPolicy from "../src/models/support-policy.model.js";
import SupportRequest from "../src/models/support-request.model.js";
import {
  cleanRoot,
  parseDate,
  parsePkr,
  projectRoot,
  readCsv,
  stableHash,
  writeJson,
} from "./lib/data.js";

const policyKey = "sahulat-policies-faq";
const reportPath = path.join(projectRoot, "data", "support-import-report.json");
const supportColumns = ["Customer Name", "Email", "Booking ID", "Subject", "Message", "Date"];
const lookupColumns = [
  "booking_id",
  "customer_id",
  "provider_id",
  "service_id",
  "area",
  "booked_at",
  "scheduled_for",
  "status",
  "quoted_price_pkr",
  "channel",
  "service_name",
  "refund_eligible",
];

function contentHash(value) {
  return createHash("sha256").update(value, "utf8").digest("hex");
}

function cellValue(value) {
  if (value instanceof Date) return value;
  if (value && typeof value === "object") {
    if (Array.isArray(value.richText)) return value.richText.map((part) => part.text || "").join("");
    if (value.formula && value.result !== undefined) return value.result;
    if (value.text !== undefined) return value.text;
  }
  return value ?? "";
}

function cellText(value) {
  const resolved = cellValue(value);
  return resolved instanceof Date ? resolved.toISOString() : String(resolved);
}

async function readWorkbook(fileName, expectedColumns) {
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.readFile(path.join(cleanRoot, fileName));
  const worksheet = workbook.worksheets[0];
  if (!worksheet) throw new Error(`${fileName} has no worksheets.`);
  const headers = worksheet.getRow(1).values.slice(1).map((value) => cellText(value).trim());
  if (JSON.stringify(headers) !== JSON.stringify(expectedColumns)) {
    throw new Error(`${fileName} columns do not match the expected source schema.`);
  }
  const rows = [];
  for (let rowNumber = 2; rowNumber <= worksheet.rowCount; rowNumber += 1) {
    const row = worksheet.getRow(rowNumber);
    if (row.values.slice(1).every((value) => cellText(value).trim() === "")) continue;
    rows.push(Object.fromEntries(expectedColumns.map((column, index) => [
      column,
      cellValue(row.getCell(index + 1).value),
    ])));
  }
  return rows;
}

function requiredText(value, field) {
  const text = cellText(value);
  if (!text.trim()) throw new Error(`missing_${field}`);
  return text;
}

function requiredDate(value, field, dateOnly = false) {
  const parsed = parseDate(value instanceof Date ? value : cellText(value), { dateOnly });
  if (!parsed) throw new Error(`invalid_${field}`);
  if (!dateOnly) return parsed;
  return new Date(Date.UTC(parsed.getUTCFullYear(), parsed.getUTCMonth(), parsed.getUTCDate()));
}

function dateKey(value, dateOnly = false) {
  const parsed = requiredDate(value, "date", dateOnly);
  return parsed.toISOString();
}

async function insertOnly(Model, documents, key) {
  if (!documents.length) return { inserted: 0, alreadyPresent: 0 };
  const existing = await Model.find({ [key]: { $in: documents.map((document) => document[key]) } })
    .select(`${key} record_source`).lean();
  const result = await Model.bulkWrite(documents.map((document) => ({
    updateOne: {
      filter: { [key]: document[key] },
      update: { $setOnInsert: document },
      upsert: true,
    },
  })), { ordered: false });
  return {
    inserted: result.upsertedCount,
    alreadyPresent: existing.filter((document) => document.record_source === "dataset").length,
  };
}

function rowId(row) {
  return String(row.booking_id || "(blank)");
}

async function main() {
  const [requestRows, lookupRows, policyContent, customers, providers, services, canonicalBookings] = await Promise.all([
    readWorkbook("customer_requests.xlsx", supportColumns),
    readWorkbook("bookings_lookup.xlsx", lookupColumns),
    fs.readFile(path.join(cleanRoot, "sahulat_policies_faq.md"), "utf8"),
    readCsv(path.join(cleanRoot, "customers.csv")),
    readCsv(path.join(cleanRoot, "providers.csv")),
    readCsv(path.join(cleanRoot, "services.csv")),
    readCsv(path.join(cleanRoot, "bookings.csv")),
  ]);
  if (requestRows.length !== 40 || lookupRows.length !== 60) {
    throw new Error(`Expected 40 customer requests and 60 lookup rows; found ${requestRows.length} and ${lookupRows.length}.`);
  }

  const customerIds = new Set(customers.map((row) => row.customer_id));
  const providerIds = new Set(providers.map((row) => row.provider_id));
  const servicesById = new Map(services.map((row) => [row.service_id, row]));
  const bookingsById = new Map(canonicalBookings.map((row) => [row.booking_id, row]));
  const rejections = [];
  const lookupDocs = [];
  const seenLookupIds = new Set();

  for (let index = 0; index < lookupRows.length; index += 1) {
    const row = lookupRows[index];
    const bookingId = rowId(row);
    const mismatches = [];
    if (seenLookupIds.has(bookingId)) mismatches.push("duplicate_booking_id");
    seenLookupIds.add(bookingId);
    const booking = bookingsById.get(bookingId);
    if (!booking) mismatches.push("booking_id_not_found_in_canonical_bookings");
    if (!customerIds.has(String(row.customer_id))) mismatches.push("orphan_customer_id");
    if (!providerIds.has(String(row.provider_id))) mismatches.push("orphan_provider_id");
    const service = servicesById.get(String(row.service_id));
    if (!service) mismatches.push("orphan_service_id");
    if (!["Yes", "No"].includes(String(row.refund_eligible))) mismatches.push("invalid_refund_eligible_label");
    if (booking) {
      for (const field of ["customer_id", "provider_id", "service_id", "area", "status", "channel"]) {
        if (String(row[field]) !== String(booking[field])) mismatches.push(`lookup_mismatch_${field}`);
      }
      if (Number(row.quoted_price_pkr) !== Number(booking.quoted_price_pkr)) mismatches.push("lookup_mismatch_quoted_price_pkr");
      try {
        if (dateKey(row.booked_at) !== dateKey(booking.booked_at)) mismatches.push("lookup_mismatch_booked_at");
        if (dateKey(row.scheduled_for, true) !== dateKey(booking.scheduled_for, true)) mismatches.push("lookup_mismatch_scheduled_for");
      } catch {
        mismatches.push("invalid_lookup_date");
      }
    }
    if (service && String(row.service_name) !== String(service.service_name)) {
      mismatches.push("lookup_mismatch_service_name");
    }
    if (mismatches.length) {
      rejections.push({ dataset: "bookings_lookup.xlsx", rowNumber: index + 2, recordId: bookingId, reasons: mismatches });
      continue;
    }
    try {
      const bookingRecord = {
        _id: bookingId,
        booking_id: bookingId,
        customer_id: String(row.customer_id),
        provider_id: String(row.provider_id),
        service_id: String(row.service_id),
        area: String(row.area),
        booked_at: requiredDate(row.booked_at, "booked_at"),
        scheduled_for: requiredDate(row.scheduled_for, "scheduled_for", true),
        status: String(row.status),
        quoted_price_pkr: parsePkr(row.quoted_price_pkr),
        channel: String(row.channel),
        service_name: String(row.service_name),
        refund_eligible: String(row.refund_eligible),
        record_source: "dataset",
      };
      if (!Number.isSafeInteger(bookingRecord.quoted_price_pkr) || bookingRecord.quoted_price_pkr < 0) {
        throw new Error("invalid_quoted_price_pkr");
      }
      lookupDocs.push(bookingRecord);
    } catch (error) {
      rejections.push({ dataset: "bookings_lookup.xlsx", rowNumber: index + 2, recordId: bookingId, reasons: [error.message] });
    }
  }

  const supportDocs = [];
  const unlinkedRequests = [];
  for (let index = 0; index < requestRows.length; index += 1) {
    const row = requestRows[index];
    try {
      const customerName = requiredText(row["Customer Name"], "customer_name");
      const email = requiredText(row.Email, "email");
      const bookingId = requiredText(row["Booking ID"], "booking_id");
      const subject = requiredText(row.Subject, "subject");
      const message = requiredText(row.Message, "message");
      const requestDate = requiredDate(row.Date, "request_date", true);
      const supportId = `SUP-${stableHash({ customerName, email, bookingId, subject, message, requestDate: requestDate.toISOString() }).slice(0, 24)}`;
      const linked = bookingsById.has(bookingId);
      if (!linked) unlinkedRequests.push({ supportRequestId: supportId, bookingId, reason: "booking_id_not_found_in_canonical_bookings" });
      supportDocs.push({
        _id: supportId,
        support_request_id: supportId,
        customer_name: customerName,
        email,
        booking_id: bookingId,
        linked_booking_id: linked ? bookingId : null,
        subject,
        message,
        request_date: requestDate,
        status: "Open",
        status_history: [],
        record_source: "dataset",
      });
    } catch (error) {
      rejections.push({
        dataset: "customer_requests.xlsx",
        rowNumber: index + 2,
        recordId: String(row["Booking ID"] || `row-${index + 2}`),
        reasons: [error.message],
      });
    }
  }

  const report = {
    generatedAt: new Date().toISOString(),
    source: "data/source/Sahulat_Data_Pack/clean",
    status: rejections.length ? "rejected" : process.argv.includes("--dry-run") ? "validated-dry-run" : "pending-import",
    mode: process.argv.includes("--dry-run") ? "no database connection or writes performed" : "insert-only for source records; policy source synchronized",
    sourceCounts: { customerRequests: requestRows.length, bookingLookup: lookupRows.length },
    validatedCounts: { customerRequests: supportDocs.length, bookingLookup: lookupDocs.length },
    linkedSupportRequests: supportDocs.filter((record) => record.linked_booking_id).length,
    unlinkedSupportRequests: unlinkedRequests,
    lookupMatchesToCanonicalBookings: lookupDocs.length,
    rejectedRecords: rejections,
    policy: {
      sourceFile: "clean/sahulat_policies_faq.md",
      imported: false,
      contentSha256: contentHash(policyContent),
    },
  };
  if (rejections.length || lookupDocs.length !== 60 || supportDocs.length !== 40) {
    await writeJson(reportPath, report);
    throw new Error(`Support data validation rejected ${rejections.length} row(s). See data/support-import-report.json.`);
  }
  if (process.argv.includes("--dry-run")) {
    await writeJson(reportPath, report);
    console.log(JSON.stringify(report, null, 2));
    return;
  }

  await connectDB();
  try {
    await Promise.all([
      Booking.init(),
      BookingLookup.init(),
      SupportPolicy.init(),
      SupportRequest.init(),
      Customer.init(),
      Provider.init(),
      Service.init(),
    ]);
    const storedLookupBookings = await Booking.find({
      booking_id: { $in: lookupDocs.map((record) => record.booking_id) },
    }).select("booking_id customer_id provider_id service_id area booked_at scheduled_for status quoted_price_pkr channel record_source").lean();
    const storedById = new Map(storedLookupBookings.map((record) => [record.booking_id, record]));
    const databaseMismatches = [];
    for (const lookup of lookupDocs) {
      const actual = storedById.get(lookup.booking_id);
      if (!actual) {
        databaseMismatches.push({ dataset: "bookings_lookup.xlsx", recordId: lookup.booking_id, reason: "booking_not_imported_in_mongodb" });
        continue;
      }
      const mismatchedFields = ["customer_id", "provider_id", "service_id", "area", "status", "channel"]
        .filter((field) => String(actual[field]) !== String(lookup[field]));
      if (Number(actual.quoted_price_pkr) !== Number(lookup.quoted_price_pkr)) mismatchedFields.push("quoted_price_pkr");
      if (dateKey(actual.booked_at) !== dateKey(lookup.booked_at)) mismatchedFields.push("booked_at");
      if (dateKey(actual.scheduled_for, true) !== dateKey(lookup.scheduled_for, true)) mismatchedFields.push("scheduled_for");
      if (actual.record_source !== "dataset") mismatchedFields.push("record_source");
      if (mismatchedFields.length) {
        databaseMismatches.push({
          dataset: "bookings_lookup.xlsx",
          recordId: lookup.booking_id,
          reason: `mongodb_booking_mismatch_${mismatchedFields.join("_")}`,
        });
      }
    }
    if (databaseMismatches.length) {
      report.status = "rejected";
      report.databaseVerification = { verified: 60 - databaseMismatches.length, expected: 60 };
      report.rejectedRecords.push(...databaseMismatches);
      await writeJson(reportPath, report);
      throw new Error(`Booking lookup rows do not all match imported MongoDB bookings. See data/support-import-report.json.`);
    }
    const supportBookingRecords = await Booking.find({
      booking_id: { $in: supportDocs.map((record) => record.booking_id) },
    }).select("booking_id").lean();
    const supportBookingIds = new Set(supportBookingRecords.map((record) => record.booking_id));
    for (const request of supportDocs) {
      if (request.linked_booking_id && !supportBookingIds.has(request.linked_booking_id)) {
        request.linked_booking_id = null;
        unlinkedRequests.push({
          supportRequestId: request.support_request_id,
          bookingId: request.booking_id,
          reason: "booking_not_imported_in_mongodb",
        });
      }
    }
    report.linkedSupportRequests = supportDocs.filter((record) => record.linked_booking_id).length;
    report.unlinkedSupportRequests = unlinkedRequests;
    report.databaseVerification = { verified: storedLookupBookings.length, expected: 60 };
    const [lookupImport, requestImport] = await Promise.all([
      insertOnly(BookingLookup, lookupDocs, "booking_id"),
      insertOnly(SupportRequest, supportDocs, "support_request_id"),
    ]);
    await SupportPolicy.updateOne(
      { _id: policyKey },
      {
        $set: {
          source_file: "clean/sahulat_policies_faq.md",
          content: policyContent,
          content_sha256: contentHash(policyContent),
          loaded_at: new Date(),
        },
      },
      { upsert: true },
    );
    report.status = "completed";
    report.datasets = { customerRequests: requestImport, bookingLookup: lookupImport };
    report.policy.imported = true;
    await writeJson(reportPath, report);
    console.log(JSON.stringify(report, null, 2));
  } finally {
    await mongoose.disconnect();
  }
}

main().catch(async (error) => {
  console.error(`Support data import failed: ${error.message}`);
  if (mongoose.connection.readyState !== 0) await mongoose.disconnect();
  process.exitCode = 1;
});
