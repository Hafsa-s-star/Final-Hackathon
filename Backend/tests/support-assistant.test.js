import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import { test } from "node:test";
import { cleanRoot } from "../scripts/lib/data.js";
import {
  extractBookingId,
  getPolicySection,
  getPolicyTopic,
  isUrgentSafetyQuestion,
  needsBookingVerification,
} from "../src/services/support-assistant.service.js";

const policies = await fs.readFile(path.join(cleanRoot, "sahulat_policies_faq.md"), "utf8");

test("policy answers use the exact supplied FAQ section text", () => {
  const refunds = getPolicySection(policies, "Refunds");
  assert.ok(refunds.includes("Full refund if the provider does not arrive within 60 minutes of the booked slot (No-show)."));
  assert.ok(refunds.includes("Partial refund (up to 50%) if work is left incomplete, after review by support within 48 hours."));
  assert.equal(getPolicyTopic("How long do Raast refunds take?"), "Refunds");
  assert.equal(getPolicySection(policies, "Unknown policy"), null);
});

test("assistant distinguishes personal booking questions from general policy questions", () => {
  assert.equal(needsBookingVerification("How do refunds work?", null), false);
  assert.equal(needsBookingVerification("Am I eligible for a refund?", null), true);
  assert.equal(needsBookingVerification("Can I get a refund for my booking?", null), true);
  assert.equal(needsBookingVerification("I was charged more than the quote.", null), true);
  assert.equal(needsBookingVerification("What is the status?", "B000042"), true);
  assert.equal(extractBookingId("Please check booking B000042 for me."), "B000042");
});

test("only urgent safety concerns are escalated", () => {
  assert.equal(isUrgentSafetyQuestion("My provider threatened me at home"), true);
  assert.equal(isUrgentSafetyQuestion("Urgent: I feel unsafe during a home visit"), true);
  assert.equal(isUrgentSafetyQuestion("This refund is urgent"), false);
});
