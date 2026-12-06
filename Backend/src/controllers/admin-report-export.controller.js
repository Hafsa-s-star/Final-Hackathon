import fs from "node:fs/promises";
import PDFDocument from "pdfkit";
import Booking from "../models/booking.model.js";
import Customer from "../models/customer.model.js";
import Payment from "../models/payment.model.js";
import PaymentTransaction from "../models/payment-transaction.model.js";
import Provider from "../models/provider.model.js";
import ProviderAvailability from "../models/provider-availability.model.js";
import Review from "../models/review.model.js";
import Service from "../models/service.model.js";
import { bookingAnalyticsPipeline, getAnalyticsFilters } from "./admin.controller.js";
import { summarizeDataQualityReport } from "./admin-data-quality.controller.js";
import { escapeRegex } from "../utils/booking-query.js";
import { reportJsonPath } from "../../scripts/lib/data.js";

const reportTitles = {
  customers: "Customers",
  providers: "Providers",
  services: "Services",
  bookings: "Bookings",
  payments: "Payments",
  reviews: "Reviews",
  availability: "Provider availability",
  revenue: "Revenue analytics",
  "data-quality": "Data quality",
};
const allowedSources = new Set(["dataset", "application"]);
const validBookingStatuses = new Set(["Pending", "Requested", "Accepted", "On the way", "In Progress", "Completed", "Cancelled", "No-show"]);
const pkr = new Intl.NumberFormat("en-PK", { style: "currency", currency: "PKR", maximumFractionDigits: 0 });

function getExportOptions(query) {
  const parsed = getAnalyticsFilters(query);
  if (parsed.error) return { error: parsed.error };

  const search = typeof query.search === "string" ? query.search.trim() : "";
  const status = typeof query.status === "string" ? query.status.trim() : "";
  const recordSource = typeof query.record_source === "string" ? query.record_source.trim() : "";
  const method = typeof query.method === "string" ? query.method.trim() : "";
  const flagged = query.flagged;
  const paymentSource = query.source === undefined ? "all" : query.source;
  if ([search, status, recordSource, method].some((value) => value.length > 100)) {
    return { error: "Search and filter values must be 100 characters or fewer." };
  }
  if (query.search !== undefined && typeof query.search !== "string") return { error: "search must be a single string." };
  if (query.area !== undefined && typeof query.area !== "string") return { error: "area must be a single string." };
  if (query.category !== undefined && typeof query.category !== "string") return { error: "category must be a single string." };
  if (query.status !== undefined && typeof query.status !== "string") return { error: "status must be a single string." };
  if (query.record_source !== undefined && typeof query.record_source !== "string") return { error: "record_source must be a single string." };
  if (query.method !== undefined && typeof query.method !== "string") return { error: "method must be a single string." };
  if (status && !validBookingStatuses.has(status)) return { error: "Choose a valid booking status." };
  if (recordSource && !allowedSources.has(recordSource)) return { error: "record_source must be dataset or application." };
  if (query.flagged !== undefined && !["true", "false"].includes(flagged)) return { error: "flagged must be true or false." };
  if (!["all", "historical", "application"].includes(paymentSource)) return { error: "source must be all, historical, or application." };

  return {
    filters: parsed.filters,
    search,
    status,
    recordSource,
    method,
    flagged: flagged === undefined ? undefined : flagged === "true",
    paymentSource,
  };
}

function dateRange(field, filters) {
  const range = {};
  if (filters.from) range.$gte = filters.from;
  if (filters.to) range.$lte = filters.to;
  return Object.keys(range).length ? { [field]: range } : {};
}

function withSearch(filter, fields, search) {
  if (!search) return filter;
  return {
    $and: [
      filter,
      { $or: fields.map((field) => ({ [field]: new RegExp(escapeRegex(search), "i") })) },
    ],
  };
}

function formatValue(field, value) {
  if (value === null || value === undefined) return "";
  if (field.endsWith("_pkr") || field === "amount_pkr") {
    const amount = Number(value);
    return Number.isFinite(amount) ? pkr.format(amount) : "";
  }
  if (value instanceof Date) return value.toISOString();
  if (typeof value === "object") return JSON.stringify(value);
  return String(value);
}

function csvCell(value) {
  let text = String(value ?? "");
  if (/^[\s]*[=+\-@]/.test(text)) text = `'${text}`;
  return `"${text.replaceAll('"', '""')}"`;
}

function reportFilterLabel(query, applicableFilters) {
  const values = [];
  for (const [key, label] of Object.entries({
    from: "From",
    to: "To",
    area: "Area",
    category: "Category",
    status: "Status",
    record_source: "Source",
    method: "Method",
    flagged: "Flagged",
    source: "Payment source",
    search: "Search",
  })) {
    if (applicableFilters.has(key) && query[key] !== undefined && query[key] !== "") {
      values.push(`${label}: ${query[key]}`);
    }
  }
  return values.length ? values.join(" | ") : "No filters";
}

function sendCsv(res, type, title, rows, fields, generatedAt, filterLabel) {
  const outputFields = ["report_generated_at", "applied_filters", ...fields];
  const lines = [
    outputFields.map(csvCell).join(","),
    ...rows.map((row) => [
      generatedAt.toISOString(),
      filterLabel,
      ...fields.map((field) => formatValue(field, row[field])),
    ].map(csvCell).join(",")),
  ];
  res.set({
    "Content-Type": "text/csv; charset=utf-8",
    "Content-Disposition": `attachment; filename="sahulat-${type}-report.csv"`,
    "X-Report-Generated-At": generatedAt.toISOString(),
  });
  return res.send(`\uFEFF${lines.join("\r\n")}`);
}

function pdfText(field, row) {
  if (field === "report_generated_at") return row.report_generated_at;
  if (field === "applied_filters") return row.applied_filters;
  return formatValue(field, row[field]);
}

function addPdfPageHeader(document, title, generatedAt, filterLabel, fields) {
  const pageWidth = document.page.width;
  const margin = document.page.margins.left;
  const tableWidth = pageWidth - margin - document.page.margins.right;
  document.rect(0, 0, pageWidth, 47).fill("#126348");
  document.fillColor("#ffffff").font("Helvetica-Bold").fontSize(16).text(`Sahulat | ${title}`, margin, 14, { width: tableWidth - 160 });
  document.font("Helvetica").fontSize(8).text("DATA REPORT", pageWidth - margin - 120, 19, { width: 120, align: "right" });
  document.fillColor("#506357").fontSize(8).text(`Generated ${generatedAt.toISOString()}  ·  ${filterLabel}`, margin, 57, {
    width: tableWidth,
    height: 23,
    ellipsis: true,
  });

  const headerTop = 87;
  const columnWidth = tableWidth / fields.length;
  document.rect(margin, headerTop, tableWidth, 21).fill("#e9f2eb");
  document.fillColor("#31513e").font("Helvetica-Bold").fontSize(fields.length > 9 ? 5.5 : 7);
  fields.forEach((field, index) => {
    const label = field.replaceAll("_", " ").toUpperCase();
    document.text(label, margin + index * columnWidth + 3, headerTop + 6, {
      width: columnWidth - 6,
      height: 10,
      ellipsis: true,
      lineBreak: false,
    });
  });
  return headerTop + 21;
}

export function sendPdf(res, type, title, rows, fields, generatedAt, filterLabel, next) {
  const document = new PDFDocument({ size: "A4", layout: "landscape", margin: 28, bufferPages: true, compress: true });
  const margin = document.page.margins.left;
  const tableWidth = document.page.width - margin - document.page.margins.right;
  const columnWidth = tableWidth / fields.length;
  const fontSize = fields.length > 9 ? 5.5 : 6.5;
  const rowHeight = fields.length > 9 ? 28 : 24;
  let y = addPdfPageHeader(document, title, generatedAt, filterLabel, fields);

  res.set({
    "Content-Type": "application/pdf",
    "Content-Disposition": `attachment; filename="sahulat-${type}-report.pdf"`,
    "X-Report-Generated-At": generatedAt.toISOString(),
  });
  document.on("error", next);
  document.pipe(res);
  if (!rows.length) {
    document.fillColor("#607266").font("Helvetica").fontSize(10).text("No records match the selected filters.", margin, y + 20);
  }
  rows.forEach((row, rowIndex) => {
    if (y + rowHeight > document.page.height - document.page.margins.bottom - 15) {
      document.addPage();
      y = addPdfPageHeader(document, title, generatedAt, filterLabel, fields);
    }
    document.rect(margin, y, tableWidth, rowHeight).fill(rowIndex % 2 === 0 ? "#ffffff" : "#f7faf7");
    document.fillColor("#31463a").font("Helvetica").fontSize(fontSize);
    fields.forEach((field, index) => {
      document.text(pdfText(field, row), margin + index * columnWidth + 3, y + 4, {
        width: columnWidth - 6,
        height: rowHeight - 8,
        ellipsis: true,
      });
    });
    y += rowHeight;
  });

  const pageRange = document.bufferedPageRange();
  for (let index = 0; index < pageRange.count; index += 1) {
    document.switchToPage(pageRange.start + index);
    document.fillColor("#829087").font("Helvetica").fontSize(7)
      .text(`Sahulat · ${title} · Page ${index + 1} of ${pageRange.count}`, margin, document.page.height - 23, { width: tableWidth, align: "right" });
  }
  document.end();
}

async function findBookingIds(filters, recordSource) {
  const bookingFilter = {
    ...(filters.area ? { area: filters.area } : {}),
    ...(recordSource ? { record_source: recordSource } : {}),
  };
  if (filters.category) {
    const serviceIds = await Service.find({ category: filters.category }).distinct("service_id");
    bookingFilter.service_id = { $in: serviceIds };
  }
  return Booking.find(bookingFilter).distinct("booking_id");
}

async function getPaymentRows(options) {
  const { filters, search, method, flagged, paymentSource } = options;
  const bookingIds = filters.area || filters.category
    ? await findBookingIds(filters)
    : null;
  const historicalFilter = {
    record_source: "dataset",
    ...dateRange("paid_at", filters),
    ...(bookingIds ? { booking_id: { $in: bookingIds } } : {}),
    ...(method ? { method: new RegExp(escapeRegex(method), "i") } : {}),
    ...(flagged === undefined ? {} : { is_flagged_fraud: flagged }),
  };
  const historical = paymentSource === "application" ? [] : await Payment.find(
    withSearch(historicalFilter, ["payment_id", "booking_id", "method"], search),
  ).sort({ paid_at: -1 }).lean();

  const applicationFilter = {
    type: { $in: /top[\s-]*up/i.test(method || search) ? ["wallet_top_up"] : ["booking_payment", "wallet_top_up"] },
    ...dateRange("createdAt", filters),
    ...(bookingIds ? { booking_id: { $in: bookingIds } } : {}),
  };
  const appSearch = /sahulat|wallet|top[\s_-]*up/i.test(search) ? "" : search;
  const appMethodMatches = !method || /sahulat|wallet|top[\s_-]*up/i.test(method);
  const application = paymentSource === "historical" || flagged !== undefined || !appMethodMatches ? [] : await PaymentTransaction.find(
    withSearch(applicationFilter, ["booking_id", "receiptNumber", "idempotencyKey", "type"], appSearch),
  ).sort({ createdAt: -1 }).lean();

  return [
    ...historical.map((payment) => ({
      payment_id: payment.payment_id,
      transaction_reference: payment.payment_id,
      booking_id: payment.booking_id,
      method: payment.method,
      amount_pkr: payment.amount_pkr,
      paid_at: payment.paid_at,
      is_flagged_fraud: payment.is_flagged_fraud,
      record_source: "dataset",
      transaction_type: "historical payment",
      receipt_number: "",
    })),
    ...application.map((transaction) => ({
      payment_id: transaction.receiptNumber || "",
      transaction_reference: transaction.receiptNumber || transaction.idempotencyKey,
      booking_id: transaction.booking_id || "",
      method: transaction.type === "wallet_top_up" ? "Sahulat Wallet top-up" : "Sahulat Wallet",
      amount_pkr: transaction.amount_pkr,
      paid_at: transaction.createdAt,
      is_flagged_fraud: "",
      record_source: "application",
      transaction_type: transaction.type,
      receipt_number: transaction.receiptNumber || "",
    })),
  ].sort((left, right) => new Date(right.paid_at) - new Date(left.paid_at));
}

async function getRevenueRows(filters, search, recordSource) {
  const historicalPipeline = [
    ...(recordSource === "application" ? [] : [{ $match: { record_source: "dataset", ...dateRange("paid_at", filters) } }]),
    { $lookup: { from: "bookings", localField: "booking_id", foreignField: "booking_id", as: "booking" } },
    { $unwind: "$booking" },
    ...(filters.area ? [{ $match: { "booking.area": filters.area } }] : []),
    { $lookup: { from: "services", localField: "booking.service_id", foreignField: "service_id", as: "service" } },
    { $unwind: { path: "$service", preserveNullAndEmptyArrays: true } },
    ...(filters.category ? [{ $match: { "service.category": filters.category } }] : []),
    {
      $group: {
        _id: {
          period: { $dateToString: { format: "%Y-%m", date: "$paid_at", timezone: "Asia/Karachi" } },
          method: "$method",
        },
        paymentCount: { $sum: 1 },
        amount: { $sum: "$amount_pkr" },
      },
    },
    { $sort: { "_id.period": 1, "_id.method": 1 } },
  ];
  const applicationPipeline = [
    ...(recordSource === "dataset" ? [] : [{ $match: { type: "booking_payment", ...dateRange("createdAt", filters) } }]),
    { $lookup: { from: "bookings", localField: "booking_id", foreignField: "booking_id", as: "booking" } },
    { $unwind: "$booking" },
    ...(filters.area ? [{ $match: { "booking.area": filters.area } }] : []),
    { $lookup: { from: "services", localField: "booking.service_id", foreignField: "service_id", as: "service" } },
    { $unwind: { path: "$service", preserveNullAndEmptyArrays: true } },
    ...(filters.category ? [{ $match: { "service.category": filters.category } }] : []),
    {
      $group: {
        _id: { period: { $dateToString: { format: "%Y-%m", date: "$createdAt", timezone: "Asia/Karachi" } } },
        paymentCount: { $sum: 1 },
        amount: { $sum: "$amount_pkr" },
      },
    },
    { $sort: { "_id.period": 1 } },
  ];
  const [historical, application] = await Promise.all([
    recordSource === "application" ? [] : Payment.aggregate(historicalPipeline),
    recordSource === "dataset" ? [] : PaymentTransaction.aggregate(applicationPipeline),
  ]);
  const rows = [
    ...historical.map((group) => ({
      period: group._id.period,
      record_source: "dataset",
      payment_method: group._id.method,
      payment_count: group.paymentCount,
      amount_pkr: group.amount,
      success_status_available: "No",
    })),
    ...application.map((group) => ({
      period: group._id.period,
      record_source: "application",
      payment_method: "Sahulat Wallet",
      payment_count: group.paymentCount,
      amount_pkr: group.amount,
      success_status_available: "Recorded transaction",
    })),
  ];
  if (!search) return rows;
  const expression = new RegExp(escapeRegex(search), "i");
  return rows.filter((row) => expression.test(row.period) || expression.test(row.record_source) || expression.test(row.payment_method));
}

async function getDataQualityRows(search) {
  let rawReport;
  try {
    rawReport = JSON.parse(await fs.readFile(reportJsonPath, "utf8"));
  } catch (error) {
    if (error.code === "ENOENT") {
      const missingReportError = new Error("Generate the data quality report with `npm run data:clean` and `npm run data:report` first.");
      missingReportError.status = 503;
      throw missingReportError;
    }
    throw error;
  }
  const report = summarizeDataQualityReport(rawReport);
  if (!report) {
    const incompleteReportError = new Error("The generated data quality report is incomplete. Run the cleaning and report commands again.");
    incompleteReportError.status = 503;
    throw incompleteReportError;
  }
  const rows = [];
  for (const dataset of report.datasets) {
    rows.push({
      record_type: "dataset summary",
      dataset: dataset.name,
      cleaning_report_generated_at: report.generatedAt,
      reason: "",
      occurrences: "",
      source_count: dataset.sourceCount,
      cleaned_count: dataset.cleanedCount,
      rejected_count: dataset.rejectedCount,
      duplicate_count: dataset.duplicateCount,
      missing_fields: dataset.missingFieldCount,
      corrected_values: dataset.correctedValueCount,
      orphan_relationships: dataset.orphanRelationshipCount,
    });
    for (const [reason, occurrences] of Object.entries(dataset.findings)) {
      rows.push({ record_type: "detected issue", dataset: dataset.name, reason, occurrences });
    }
    for (const [reason, occurrences] of Object.entries(dataset.warningCounts)) {
      rows.push({ record_type: "warning", dataset: dataset.name, reason, occurrences });
    }
    for (const [reason, occurrences] of Object.entries(dataset.correctionCounts)) {
      rows.push({ record_type: "transformation", dataset: dataset.name, reason, occurrences });
    }
  }
  for (const relation of report.canonicalRelationships) {
    rows.push({ record_type: "canonical relationship", dataset: "canonical clean data", reason: relation.relationship, occurrences: relation.orphanCount });
  }
  rows.forEach((row) => { row.cleaning_report_generated_at = report.generatedAt; });
  if (!search) return { generatedAt: report.generatedAt, rows };
  const expression = new RegExp(escapeRegex(search), "i");
  return {
    generatedAt: report.generatedAt,
    rows: rows.filter((row) => expression.test(`${row.record_type || ""} ${row.dataset || ""} ${row.reason || ""}`)),
  };
}

async function exportAdminReport(req, res, next) {
  const type = req.query.type;
  if (!Object.hasOwn(reportTitles, type)) {
    return res.status(400).json({ message: "type must be customers, providers, services, bookings, payments, reviews, availability, revenue, or data-quality." });
  }
  const format = req.query.format === undefined ? "csv" : req.query.format;
  if (!["csv", "pdf"].includes(format)) return res.status(400).json({ message: "format must be csv or pdf." });
  const parsed = getExportOptions(req.query);
  if (parsed.error) return res.status(400).json({ message: parsed.error });

  const { filters, search, status, recordSource, method, flagged, paymentSource } = parsed;
  const filteredPaymentSource = recordSource === "dataset" ? "historical"
    : recordSource === "application" ? "application" : paymentSource;
  const searchExpression = search ? new RegExp(escapeRegex(search), "i") : null;
  let rows;
  let fields;
  let applicableFilters = new Set(["from", "to", "area", "category", "search"]);
  try {
    if (type === "customers") {
      const filter = {
        ...dateRange("signup_date", filters),
        ...(filters.area ? { area: filters.area } : {}),
        ...(recordSource ? { record_source: recordSource } : {}),
      };
      rows = await Customer.find(withSearch(filter, ["customer_id", "full_name", "email", "phone", "city"], search))
        .sort({ signup_date: -1 }).lean();
      fields = ["customer_id", "full_name", "gender", "email", "phone", "area", "city", "signup_date", "preferred_language", "record_source"];
      applicableFilters = new Set(["from", "to", "area", "record_source", "search"]);
    } else if (type === "providers") {
      const filter = {
        ...dateRange("joined_date", filters),
        ...(filters.area ? { areas_served: filters.area } : {}),
        ...(filters.category ? { category: filters.category } : {}),
        ...(recordSource ? { record_source: recordSource } : {}),
      };
      rows = await Provider.find(withSearch(filter, ["provider_id", "provider_name", "category", "areas_served", "service_id"], search))
        .populate("service_id", "service_id service_name").sort({ provider_name: 1 }).lean();
      rows = rows.map((provider) => ({
        ...provider,
        service_id: provider.service_id?.service_id || provider.service_id,
        service_name: provider.service_id?.service_name || "",
      }));
      fields = ["provider_id", "provider_name", "service_id", "service_name", "category", "areas_served", "rating_avg", "years_experience", "verified", "joined_date", "record_source"];
      applicableFilters = new Set(["from", "to", "area", "category", "record_source", "search"]);
    } else if (type === "services") {
      const filter = {
        ...(filters.category ? { category: filters.category } : {}),
        ...(recordSource ? { record_source: recordSource } : {}),
      };
      rows = await Service.find(withSearch(filter, ["service_id", "service_name", "category"], search)).sort({ category: 1, service_name: 1 }).lean();
      fields = ["service_id", "service_name", "category", "min_price_pkr", "max_price_pkr", "record_source"];
      applicableFilters = new Set(["category", "record_source", "search"]);
    } else if (type === "bookings") {
      const pipeline = bookingAnalyticsPipeline({ range: { ...(filters.from ? { $gte: filters.from } : {}), ...(filters.to ? { $lte: filters.to } : {}) }, area: filters.area, category: filters.category });
      if (status || recordSource) pipeline.push({ $match: { ...(status ? { status } : {}), ...(recordSource ? { record_source: recordSource } : {}) } });
      if (searchExpression) {
        pipeline.push({
          $match: {
            $or: ["booking_id", "customer_id", "provider_id", "service_id", "area", "channel"].map((field) => ({ [field]: searchExpression }))
              .concat([{ "service.service_name": searchExpression }]),
          },
        });
      }
      rows = await Booking.aggregate([
        ...pipeline,
        { $project: { _id: 0, booking_id: 1, customer_id: 1, provider_id: 1, service_id: 1, service_name: "$service.service_name", category: "$service.category", area: 1, booked_at: 1, scheduled_for: 1, status: 1, quoted_price_pkr: 1, channel: 1, record_source: 1 } },
        { $sort: { booked_at: -1 } },
      ]);
      fields = ["booking_id", "customer_id", "provider_id", "service_id", "service_name", "category", "area", "booked_at", "scheduled_for", "status", "quoted_price_pkr", "channel", "record_source"];
      applicableFilters = new Set(["from", "to", "area", "category", "status", "record_source", "search"]);
    } else if (type === "payments") {
      rows = await getPaymentRows({ filters, search, method, flagged, paymentSource: filteredPaymentSource });
      fields = ["payment_id", "transaction_reference", "booking_id", "method", "amount_pkr", "paid_at", "is_flagged_fraud", "record_source", "transaction_type", "receipt_number"];
      applicableFilters = new Set(["from", "to", "area", "category", "method", "flagged", "source", "record_source", "search"]);
    } else if (type === "reviews") {
      const bookingIds = filters.area || filters.category ? await findBookingIds(filters, recordSource || undefined) : null;
      const filter = {
        ...dateRange("reviewed_at", filters),
        ...(bookingIds ? { booking_id: { $in: bookingIds } } : {}),
        ...(recordSource ? { record_source: recordSource } : {}),
      };
      rows = await Review.find(withSearch(filter, ["review_id", "booking_id", "comment"], search)).sort({ reviewed_at: -1 }).lean();
      fields = ["review_id", "booking_id", "rating", "comment", "reviewed_at", "record_source"];
      applicableFilters = new Set(["from", "to", "area", "category", "record_source", "search"]);
    } else if (type === "availability") {
      const providerFilter = {
        ...(filters.area ? { areas_served: filters.area } : {}),
        ...(filters.category ? { category: filters.category } : {}),
      };
      const qualifiedProviderIds = await Provider.find(providerFilter).distinct("provider_id");
      const matchingProviderIds = search
        ? await Provider.find({ ...providerFilter, $or: ["provider_id", "provider_name", "category", "areas_served"].map((field) => ({ [field]: searchExpression })) }).distinct("provider_id")
        : qualifiedProviderIds;
      const availabilityFilter = {
        ...(filters.from || filters.to ? { date: { ...(filters.from ? { $gte: filters.from.toISOString().slice(0, 10) } : {}), ...(filters.to ? { $lte: filters.to.toISOString().slice(0, 10) } : {}) } } : {}),
        ...(recordSource ? { record_source: recordSource } : {}),
        $or: [
          { provider_id: { $in: matchingProviderIds } },
          ...(search ? [{ slot: searchExpression, provider_id: { $in: qualifiedProviderIds } }] : []),
        ],
      };
      rows = await ProviderAvailability.find(availabilityFilter).populate("provider_id", "provider_id provider_name service_id category areas_served").sort({ date: 1, slot: 1 }).lean();
      const serviceIds = [...new Set(rows.map((slot) => slot.provider_id?.service_id).filter(Boolean))];
      const services = await Service.find({ service_id: { $in: serviceIds } }).select("service_id service_name").lean();
      const serviceById = new Map(services.map((service) => [service.service_id, service.service_name]));
      rows = rows.map((slot) => ({
        provider_id: slot.provider_id?.provider_id || "",
        provider_name: slot.provider_id?.provider_name || "",
        service_id: slot.provider_id?.service_id || "",
        service_name: serviceById.get(slot.provider_id?.service_id) || "",
        category: slot.provider_id?.category || "",
        areas_served: slot.provider_id?.areas_served || "",
        date: slot.date,
        slot: slot.slot,
        record_source: slot.record_source,
      }));
      fields = ["provider_id", "provider_name", "service_id", "service_name", "category", "areas_served", "date", "slot", "record_source"];
      applicableFilters = new Set(["from", "to", "area", "category", "record_source", "search"]);
    } else if (type === "revenue") {
      rows = await getRevenueRows(filters, search, recordSource);
      fields = ["period", "record_source", "payment_method", "payment_count", "amount_pkr", "success_status_available"];
      applicableFilters = new Set(["from", "to", "area", "category", "record_source", "search"]);
    } else {
      const quality = await getDataQualityRows(search);
      rows = quality.rows;
      fields = ["record_type", "dataset", "cleaning_report_generated_at", "reason", "occurrences", "source_count", "cleaned_count", "rejected_count", "duplicate_count", "missing_fields", "corrected_values", "orphan_relationships"];
      applicableFilters = new Set(["search"]);
    }
  } catch (error) {
    return next(error);
  }

  const generatedAt = new Date();
  const filterLabel = reportFilterLabel(req.query, applicableFilters);
  rows = rows.map((row) => ({ ...row, report_generated_at: generatedAt.toISOString(), applied_filters: filterLabel }));
  if (format === "pdf") return sendPdf(res, type, reportTitles[type], rows, ["report_generated_at", "applied_filters", ...fields], generatedAt, filterLabel, next);
  return sendCsv(res, type, reportTitles[type], rows, fields, generatedAt, filterLabel);
}

export { exportAdminReport };
