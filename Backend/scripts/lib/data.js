import { createHash } from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parse } from "csv-parse/sync";

const moduleDirectory = path.dirname(fileURLToPath(import.meta.url));
export const projectRoot = path.resolve(moduleDirectory, "../../..");
export const archiveRoot = path.resolve(
  process.env.SAHULAT_DATA_ROOT || path.join(projectRoot, "data", "source", "Sahulat_Data_Pack"),
);
export const cleanRoot = path.join(archiveRoot, "clean");
export const messyRoot = path.join(archiveRoot, "messy");
export const outputRoot = path.join(projectRoot, "data", "cleaned-messy");
export const rejectedRoot = path.join(outputRoot, "rejected");
export const reportJsonPath = path.join(projectRoot, "data", "cleaning-report.json");
export const reportMarkdownPath = path.join(projectRoot, "data", "cleaning-report.md");

export async function readCsv(filePath) {
  const contents = await fs.readFile(filePath, "utf8");
  return parse(contents, { columns: true, bom: true, skip_empty_lines: true, relax_column_count: false });
}

export function stringifyCsv(rows, columns) {
  const escape = (value) => {
    const text = value === null || value === undefined ? "" : String(value);
    return /[",\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
  };
  return `${[columns, ...rows.map((row) => columns.map((column) => row[column] ?? ""))]
    .map((row) => row.map(escape).join(","))
    .join("\r\n")}\r\n`;
}

export function normalizeWhitespace(value) {
  return typeof value === "string" ? value.trim() : value;
}

export function normalizedEmail(value) {
  return typeof value === "string" && value.trim() ? value.trim().toLowerCase() : null;
}

export function parseDate(value, { dateOnly = false } = {}) {
  if (value instanceof Date && !Number.isNaN(value.getTime())) return value;
  if (typeof value !== "string" || !value.trim()) return null;
  const input = value.trim();
  let match = input.match(/^(\d{4})-(\d{2})-(\d{2})(?:[ T](\d{2}):(\d{2})(?::(\d{2}))?)?$/);
  if (match) {
    const [, year, month, day, hour = "00", minute = "00", second = "00"] = match;
    const parsed = new Date(Date.UTC(+year, +month - 1, +day, +hour, +minute, +second));
    return Number.isNaN(parsed.getTime()) ? null : parsed;
  }
  match = input.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})(?:[ T](\d{1,2}):(\d{2})(?::(\d{2}))?)?$/);
  if (match) {
    const [, day, month, year, hour = "00", minute = "00", second = "00"] = match;
    const parsed = new Date(Date.UTC(+year, +month - 1, +day, +hour, +minute, +second));
    if (parsed.getUTCDate() !== +day || parsed.getUTCMonth() !== +month - 1) return null;
    return parsed;
  }
  const parsed = new Date(input);
  if (Number.isNaN(parsed.getTime())) return null;
  if (dateOnly) return new Date(Date.UTC(parsed.getUTCFullYear(), parsed.getUTCMonth(), parsed.getUTCDate()));
  return parsed;
}

export function parsePkr(value) {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value !== "string") return null;
  const input = value.trim().replaceAll(",", "");
  const match = input.match(/^([+-]?(?:\d+(?:\.\d+)?|\.\d+))\s*(?:PKR)?$/i);
  if (!match) return null;
  const amount = Number(match[1]);
  return Number.isFinite(amount) ? amount : null;
}

export function normalizeArea(value) {
  const original = normalizeWhitespace(value);
  if (typeof original !== "string" || !original) return original;
  const aliases = new Map([
    ["korangi", "Korangi"],
    ["fb area", "FB Area"],
    ["dha", "DHA"],
    ["malir", "Malir"],
    ["gulistan-e-johar", "Gulistan-e-Johar"],
    ["gulistan e johar", "Gulistan-e-Johar"],
    ["north nazimabad", "North Nazimabad"],
    ["clifton", "Clifton"],
    ["lyari", "Lyari"],
    ["pechs", "PECHS"],
    ["saddar", "Saddar"],
    ["gulshan-e-iqbal", "Gulshan-e-Iqbal"],
    ["gulshan e iqbal", "Gulshan-e-Iqbal"],
    ["nazimabad", "Nazimabad"],
  ]);
  return aliases.get(original.toLowerCase()) || original;
}

export function normalizeStatus(value) {
  if (typeof value !== "string") return value;
  const statuses = new Map([
    ["pending", "Pending"],
    ["requested", "Requested"],
    ["accepted", "Accepted"],
    ["on the way", "On the way"],
    ["in progress", "In Progress"],
    ["completed", "Completed"],
    ["cancelled", "Cancelled"],
    ["no-show", "No-show"],
    ["no show", "No-show"],
  ]);
  return statuses.get(value.trim().toLowerCase()) || value.trim();
}

export function normalizePaymentMethod(value) {
  if (typeof value !== "string") return value;
  const normalized = value.trim().toLowerCase().replace(/\s+/g, " ");
  if (normalized === "jazz cash" || normalized === "jazzcash") return "JazzCash";
  const knownMethods = new Map([
    ["easypaisa", "Easypaisa"],
    ["card", "Card"],
    ["cash on service", "Cash on Service"],
    ["raast", "Raast"],
    ["sahulat wallet", "Sahulat Wallet"],
  ]);
  return knownMethods.get(normalized) || value.trim();
}

export function stableHash(value) {
  return createHash("sha256").update(JSON.stringify(value)).digest("hex");
}

export async function writeJson(filePath, value) {
  await fs.mkdir(path.dirname(filePath), { recursive: true });
  await fs.writeFile(filePath, `${JSON.stringify(value, null, 2)}\n`, "utf8");
}

export async function writeMarkdown(filePath, text) {
  await fs.mkdir(path.dirname(filePath), { recursive: true });
  await fs.writeFile(filePath, `${text.trim()}\n`, "utf8");
}

export async function writeCsv(filePath, rows, columns) {
  await fs.mkdir(path.dirname(filePath), { recursive: true });
  await fs.writeFile(filePath, stringifyCsv(rows, columns), "utf8");
}

export async function loadCanonicalIds() {
  const [customers, providers, services, bookings] = await Promise.all([
    readCsv(path.join(cleanRoot, "customers.csv")),
    readCsv(path.join(cleanRoot, "providers.csv")),
    readCsv(path.join(cleanRoot, "services.csv")),
    readCsv(path.join(cleanRoot, "bookings.csv")),
  ]);
  return {
    customers: new Set(customers.map((row) => row.customer_id)),
    providers: new Set(providers.map((row) => row.provider_id)),
    services: new Set(services.map((row) => row.service_id)),
    bookings: new Set(bookings.map((row) => row.booking_id)),
  };
}

export function cleanReportMarkdown(report) {
  const lines = [
    "# Sahulat Data Quality Report",
    "",
    `Generated: ${report.generatedAt}`,
    "",
    "## Canonical dataset",
    "",
    "| Collection | Source file | Original rows | Unique IDs | Missing fields |",
    "|---|---|---:|---:|---:|",
  ];
  for (const [name, details] of Object.entries(report.canonical.datasets)) {
    lines.push(`| ${name} | ${details.sourceFile} | ${details.originalCount} | ${details.uniquePrimaryIds} | ${details.missingFieldCount} |`);
  }
  lines.push("", "## Relationships", "", "| Reference | Orphan records |", "|---|---:|");
  for (const [relationship, orphanCount] of Object.entries(report.canonical.relationships)) {
    lines.push(`| ${relationship} | ${orphanCount} |`);
  }
  const enrichment = report.canonical.providerReconciliation;
  lines.push(
    "",
    "## Provider enrichment reconciliation",
    "",
    `- providers.csv: ${enrichment.csvProviderCount} records; providers.json: ${enrichment.jsonProviderCount} records.`,
    `- ID mismatches: ${enrichment.idMismatchCount}; service-name mismatches: ${enrichment.serviceNameMismatchCount}; category mismatches: ${enrichment.categoryMismatchCount}; price mismatches: ${enrichment.priceMismatchCount}.`,
    `- Reconciliation: ${enrichment.matches ? "matched; JSON enrichment agrees with services.csv." : "mismatch; import is blocked until reconciled."}`,
    "",
    "## Canonical field ranges and categories",
    "",
  );
  for (const [dataset, details] of Object.entries(report.canonical.datasets)) {
    lines.push(`### ${dataset}`, "");
    for (const [field, info] of Object.entries(details.columns)) {
      if (info.min !== undefined || info.max !== undefined) {
        lines.push(`- ${field} (${info.type}): ${info.min} to ${info.max}`);
      }
      if (info.values?.length) lines.push(`- ${field} values: ${info.values.join(", ")}`);
    }
    lines.push("");
  }
  lines.push("## Workbook inspection", "");
  for (const workbook of report.canonical.workbookInspection) {
    lines.push(`- ${workbook.sourceFile}: ${workbook.records} records, ${workbook.columns.length} columns (${workbook.columns.join(", ")}). ${workbook.note}`);
  }
  lines.push(
    "",
    "## Messy dataset cleaning",
    "",
    "| Dataset | Original rows | Cleaned rows | Rejected rows | Duplicate rows | Corrections |",
    "|---|---:|---:|---:|---:|---:|",
  );
  for (const [name, details] of Object.entries(report.messy.datasets)) {
    lines.push(`| ${name} | ${details.originalCount} | ${details.cleanedCount} | ${details.rejectedCount} | ${details.duplicateRecords} | ${details.corrections.length} |`);
  }
  lines.push(
    "",
    "## Finding and correction ledger",
    "",
    "Every corrected field and rejected row is retained in `cleaning-report.json`; rejected source rows are also written under `data/cleaned-messy/rejected/`.",
    "",
  );
  for (const [name, details] of Object.entries(report.messy.datasets)) {
    lines.push(`### ${name}`, "", `- Original rows: ${details.originalCount}`, `- Cleaned rows: ${details.cleanedCount}`, `- Rejected rows: ${details.rejectedCount}`, `- Duplicate records: ${details.duplicateRecords}`, `- Field corrections: ${details.corrections.length}`);
    for (const [finding, count] of Object.entries(details.findings || {})) {
      lines.push(`- Finding · ${finding}: ${count}`);
    }
    if (details.warnings?.length) lines.push(`- Warnings requiring review: ${details.warnings.length} (details in JSON)`);
    for (const correction of details.corrections.slice(0, 100)) {
      lines.push(`- ${correction.recordId} · ${correction.field}: ${JSON.stringify(correction.from)} → ${JSON.stringify(correction.to)} (${correction.reason})`);
    }
    if (details.corrections.length > 100) lines.push(`- … ${details.corrections.length - 100} further corrections are listed in the JSON report.`);
    for (const rejected of details.rejectedRecords) {
      lines.push(`- Rejected ${rejected.recordId}: ${rejected.reasons.join(", ")}`);
    }
    lines.push("");
  }
  lines.push(
    "## Handling policy",
    "",
    "- Missing customer email is left blank; no synthetic address is generated.",
    "- Missing, negative, or extreme booking prices are rejected for review, not imputed.",
    "- Duplicate rows are logged with the chosen source row; conflicting duplicate customer IDs use the clean canonical row when available.",
    "- Orphan booking references are rejected with their original ID and reason.",
    "- The original files under `data/source/Sahulat_Data_Pack/` are never modified.",
  );
  return lines.join("\n");
}
