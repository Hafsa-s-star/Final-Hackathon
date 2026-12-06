import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  cleanRoot,
  messyRoot,
  outputRoot,
  rejectedRoot,
  reportJsonPath,
  readCsv,
  normalizeArea,
  normalizePaymentMethod,
  normalizeStatus,
  parseDate,
  parsePkr,
  writeCsv,
  writeJson,
} from "./lib/data.js";

function rowFingerprint(row) {
  return Object.values(row).map((value) => String(value ?? "")).join("\u001f");
}

function completeScore(row) {
  return Object.values(row).filter((value) => String(value ?? "").trim()).length;
}

function addCorrection(list, recordId, field, from, to, reason) {
  if (String(from ?? "") === String(to ?? "")) return;
  list.push({ recordId, field, from: from ?? "", to: to ?? "", reason });
}

function addFinding(result, recordId, field, reason) {
  result.findings[reason] = (result.findings[reason] || 0) + 1;
  result.qualityIssues.push({ recordId: recordId || "(missing ID)", field, reason });
}

function trimRecord(row, recordId, corrections) {
  const result = {};
  for (const [field, value] of Object.entries(row)) {
    result[field] = typeof value === "string" ? value.trim() : value;
    addCorrection(corrections, recordId, field, value, result[field], "trim_leading_trailing_whitespace");
  }
  return result;
}

function deduplicate(rows, key, canonicalRows, result) {
  const groups = new Map();
  for (const row of rows) {
    const id = String(row[key] ?? "").trim();
    const group = groups.get(id) || [];
    group.push(row);
    groups.set(id, group);
  }

  const unique = [];
  for (const [id, group] of groups) {
    const canonical = canonicalRows.get(id);
    let keep = group[0];
    let retainedSource = group[0];
    if (canonical && group.length > 1) {
      const canonicalFingerprint = rowFingerprint(canonical);
      retainedSource = group.find((row) => rowFingerprint(row) === canonicalFingerprint)
        || [...group].sort((a, b) => completeScore(b) - completeScore(a))[0];
      keep = rowFingerprint(retainedSource) === canonicalFingerprint ? retainedSource : canonical;
      if (keep === canonical) {
        for (const field of Object.keys(canonical)) {
          addCorrection(
            result.corrections,
            id,
            field,
            retainedSource[field],
            canonical[field],
            "conflicting_duplicate_resolved_using_clean_canonical_record",
          );
        }
      }
    } else if (group.length > 1) {
      retainedSource = [...group].sort((a, b) => completeScore(b) - completeScore(a))[0];
      keep = retainedSource;
    }

    unique.push(keep);
    if (group.length > 1) {
      result.duplicateRecords += group.length - 1;
      const conflicting = new Set(group.map(rowFingerprint)).size > 1;
      for (const duplicate of group) {
        if (duplicate === retainedSource) continue;
        result.rejectedRecords.push({
          recordId: id || "(missing ID)",
          reasons: [`duplicate_${key}`, ...(conflicting ? ["conflicting_duplicate_resolved_deterministically"] : [])],
          sourceRecord: duplicate,
        });
      }
    }
  }
  return unique;
}

function normalizeCustomer(row, result) {
  const id = row.customer_id;
  const normalized = trimRecord(row, id, result.corrections);
  const originalCity = normalized.city;
  if (typeof originalCity === "string" && originalCity.toUpperCase() === "KHI") {
    normalized.city = "Karachi";
    addCorrection(result.corrections, id, "city", originalCity, normalized.city, "city_alias_khi_to_karachi");
  }
  const trimmedArea = normalized.area;
  normalized.area = normalizeArea(trimmedArea);
  addCorrection(result.corrections, id, "area", trimmedArea, normalized.area, "canonicalize_karachi_area");
  return normalized;
}

function normalizeBooking(row, result, ids) {
  const id = String(row.booking_id ?? "").trim();
  const normalized = trimRecord(row, id, result.corrections);
  const reasons = [];
  const trimmedArea = normalized.area;
  normalized.area = normalizeArea(trimmedArea);
  addCorrection(result.corrections, id, "area", trimmedArea, normalized.area, "canonicalize_karachi_area");
  const status = normalizeStatus(normalized.status);
  addCorrection(result.corrections, id, "status", normalized.status, status, "canonicalize_booking_status");
  normalized.status = status;

  for (const field of ["booked_at", "scheduled_for"]) {
    const parsed = parseDate(normalized[field], { dateOnly: field === "scheduled_for" });
    if (!parsed) {
      reasons.push(`invalid_${field}`);
    } else {
      const output = field === "scheduled_for"
        ? parsed.toISOString().slice(0, 10)
        : parsed.toISOString().replace(".000Z", "Z");
      addCorrection(result.corrections, id, field, normalized[field], output, "normalize_mixed_date_format_to_iso");
      normalized[field] = output;
    }
  }

  const amount = parsePkr(normalized.quoted_price_pkr);
  if (amount === null) {
    reasons.push(normalized.quoted_price_pkr ? "invalid_quoted_price_pkr" : "missing_quoted_price_pkr");
  } else {
    normalized.quoted_price_pkr = String(amount);
    if (amount < 0) reasons.push("negative_quoted_price_pkr");
    if (amount > 100000) reasons.push("extreme_quoted_price_pkr_over_100000");
  }
  if (!ids.customers.has(normalized.customer_id)) reasons.push("orphan_customer_id");
  if (!ids.providers.has(normalized.provider_id)) reasons.push("orphan_provider_id");
  if (!ids.services.has(normalized.service_id)) reasons.push("orphan_service_id");
  if (!["Pending", "Requested", "Accepted", "On the way", "In Progress", "Completed", "Cancelled", "No-show"].includes(normalized.status)) {
    reasons.push("unknown_booking_status");
  }
  return { normalized, reasons };
}

function normalizePayment(row, result, ids) {
  const id = String(row.payment_id ?? "").trim();
  const normalized = trimRecord(row, id, result.corrections);
  const reasons = [];
  const method = normalizePaymentMethod(normalized.method);
  addCorrection(result.corrections, id, "method", normalized.method, method, "canonicalize_payment_method");
  normalized.method = method;
  const amount = parsePkr(normalized.amount_pkr);
  if (amount === null) {
    reasons.push("invalid_amount_pkr");
  } else {
    const output = String(amount);
    addCorrection(result.corrections, id, "amount_pkr", normalized.amount_pkr, output, "parse_textual_pkr_amount");
    normalized.amount_pkr = output;
    if (amount < 0) reasons.push("negative_amount_pkr");
    if (amount > 100000) result.warnings.push({ recordId: id, field: "amount_pkr", reason: "extreme_payment_amount_preserved_for_review" });
  }
  const paidAt = parseDate(normalized.paid_at);
  if (!paidAt) {
    reasons.push("invalid_paid_at");
  } else {
    const output = paidAt.toISOString().replace(".000Z", "Z");
    addCorrection(result.corrections, id, "paid_at", normalized.paid_at, output, "normalize_payment_date_to_iso");
    normalized.paid_at = output;
  }
  if (!ids.bookings.has(normalized.booking_id)) reasons.push("orphan_booking_id");
  const fraudFlag = String(normalized.is_flagged_fraud).trim().toLowerCase();
  if (["true", "1"].includes(fraudFlag)) normalized.is_flagged_fraud = "true";
  else if (["false", "0"].includes(fraudFlag)) normalized.is_flagged_fraud = "false";
  else reasons.push("invalid_is_flagged_fraud");
  addCorrection(result.corrections, id, "is_flagged_fraud", row.is_flagged_fraud, normalized.is_flagged_fraud, "normalize_boolean_value");
  return { normalized, reasons };
}

function createResult(name, rows) {
  return {
    name,
    columns: Object.keys(rows[0] || {}),
    originalCount: rows.length,
    cleanedRows: [],
    rejectedRecords: [],
    duplicateRecords: 0,
    corrections: [],
    warnings: [],
    findings: {},
    qualityIssues: [],
  };
}

export async function buildCleanedResults() {
  const sourceNames = ["customers_messy.csv", "bookings_messy.csv", "payments_messy.csv"];
  const input = Object.fromEntries(await Promise.all(sourceNames.map(async (file) => [
    file.replace(".csv", ""),
    await readCsv(path.join(messyRoot, file)),
  ])));
  const [cleanCustomers, cleanBookings, cleanProviders, cleanServices] = await Promise.all([
    readCsv(path.join(cleanRoot, "customers.csv")),
    readCsv(path.join(cleanRoot, "bookings.csv")),
    readCsv(path.join(cleanRoot, "providers.csv")),
    readCsv(path.join(cleanRoot, "services.csv")),
  ]);
  const customerCanonical = new Map(cleanCustomers.map((row) => [row.customer_id, row]));
  const ids = {
    customers: new Set(cleanCustomers.map((row) => row.customer_id)),
    providers: new Set(cleanProviders.map((row) => row.provider_id)),
    services: new Set(cleanServices.map((row) => row.service_id)),
    bookings: new Set(cleanBookings.map((row) => row.booking_id)),
  };

  const customerResult = createResult("customers_messy", input.customers_messy);
  for (const row of input.customers_messy) {
    if (!String(row.email ?? "").trim()) {
      customerResult.warnings.push({
        recordId: String(row.customer_id ?? "").trim() || "(missing ID)",
        field: "email",
        reason: "missing_email_preserved_blank_no_synthetic_email_created",
      });
    }
  }
  const customerRows = deduplicate(input.customers_messy, "customer_id", customerCanonical, customerResult);
  customerResult.cleanedRows = customerRows.map((row) => normalizeCustomer(row, customerResult));

  const bookingResult = createResult("bookings_messy", input.bookings_messy);
  for (const row of input.bookings_messy) {
    const id = String(row.booking_id ?? "").trim();
    const price = parsePkr(row.quoted_price_pkr);
    if (price === null) addFinding(bookingResult, id, "quoted_price_pkr", row.quoted_price_pkr ? "invalid_quoted_price_pkr" : "missing_quoted_price_pkr");
    else if (price < 0) addFinding(bookingResult, id, "quoted_price_pkr", "negative_quoted_price_pkr");
    else if (price > 100000) addFinding(bookingResult, id, "quoted_price_pkr", "extreme_quoted_price_pkr_over_100000");
    if (!ids.customers.has(String(row.customer_id ?? "").trim())) addFinding(bookingResult, id, "customer_id", "orphan_customer_id");
    if (!ids.providers.has(String(row.provider_id ?? "").trim())) addFinding(bookingResult, id, "provider_id", "orphan_provider_id");
    if (!ids.services.has(String(row.service_id ?? "").trim())) addFinding(bookingResult, id, "service_id", "orphan_service_id");
    if (String(row.booked_at ?? "").includes("/")) addFinding(bookingResult, id, "booked_at", "mixed_slash_date_format_normalized");
    if (normalizeStatus(row.status) !== String(row.status ?? "").trim()) addFinding(bookingResult, id, "status", "booking_status_case_normalized");
    if (normalizeArea(row.area) !== String(row.area ?? "").trim()) addFinding(bookingResult, id, "area", "area_spelling_or_whitespace_normalized");
  }
  const bookingRows = deduplicate(input.bookings_messy, "booking_id", new Map(cleanBookings.map((row) => [row.booking_id, row])), bookingResult);
  for (const row of bookingRows) {
    const { normalized, reasons } = normalizeBooking(row, bookingResult, ids);
    if (reasons.length) {
      bookingResult.rejectedRecords.push({ recordId: normalized.booking_id || "(missing ID)", reasons, sourceRecord: row });
    } else {
      bookingResult.cleanedRows.push(normalized);
    }
  }

  const paymentResult = createResult("payments_messy", input.payments_messy);
  for (const row of input.payments_messy) {
    const id = String(row.payment_id ?? "").trim();
    const amount = parsePkr(row.amount_pkr);
    if (amount === null) addFinding(paymentResult, id, "amount_pkr", "invalid_amount_pkr");
    else if (amount < 0) addFinding(paymentResult, id, "amount_pkr", "negative_amount_pkr");
    if (String(row.amount_pkr ?? "").trim() && String(row.amount_pkr).trim() !== String(amount)) {
      addFinding(paymentResult, id, "amount_pkr", "textual_pkr_amount_normalized");
    }
    if (!ids.bookings.has(String(row.booking_id ?? "").trim())) addFinding(paymentResult, id, "booking_id", "orphan_booking_id");
    if (String(row.method ?? "").trim().toLowerCase() === "jazz cash") {
      addFinding(paymentResult, id, "method", "payment_method_spelling_normalized");
    }
  }
  const paymentRows = deduplicate(input.payments_messy, "payment_id", new Map(), paymentResult);
  for (const row of paymentRows) {
    const { normalized, reasons } = normalizePayment(row, paymentResult, ids);
    if (reasons.length) {
      paymentResult.rejectedRecords.push({ recordId: normalized.payment_id || "(missing ID)", reasons, sourceRecord: row });
    } else {
      paymentResult.cleanedRows.push(normalized);
    }
  }
  return [customerResult, bookingResult, paymentResult];
}

export function summarizeResult(result) {
  return {
    sourceFile: `${result.name}.csv`,
    originalCount: result.originalCount,
    cleanedCount: result.cleanedRows.length,
    rejectedCount: result.rejectedRecords.length,
    duplicateRecords: result.duplicateRecords,
    corrections: result.corrections,
    warnings: result.warnings,
    findings: result.findings,
    qualityIssues: result.qualityIssues,
    rejectedRecords: result.rejectedRecords.map(({ recordId, reasons }) => ({ recordId, reasons })),
  };
}

export async function writeCleanedResults(results) {
  await fs.mkdir(rejectedRoot, { recursive: true });
  for (const result of results) {
    await writeCsv(path.join(outputRoot, `${result.name.replace("_messy", "")}.csv`), result.cleanedRows, result.columns);
    const rejectedRows = result.rejectedRecords.map(({ sourceRecord, reasons }) => ({
      ...sourceRecord,
      rejection_reasons: reasons.join(";"),
    }));
    await writeCsv(
      path.join(rejectedRoot, `${result.name.replace("_messy", "")}_rejected.csv`),
      rejectedRows,
      [...result.columns, "rejection_reasons"],
    );
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const results = await buildCleanedResults();
  await writeCleanedResults(results);
  const summary = results.map((result) => summarizeResult(result));
  await writeJson(reportJsonPath, {
    generatedAt: new Date().toISOString(),
    messy: { datasets: Object.fromEntries(summary.map((dataset) => [dataset.sourceFile, dataset])) },
  });
  console.log(summary.map(({ sourceFile, originalCount, cleanedCount, rejectedCount, duplicateRecords }) =>
    `${sourceFile}: ${originalCount} original, ${cleanedCount} cleaned, ${rejectedCount} rejected, ${duplicateRecords} duplicates logged`).join("\n"));
}
