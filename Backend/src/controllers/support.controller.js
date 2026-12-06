import { randomBytes } from "node:crypto";
import Booking from "../models/booking.model.js";
import BookingLookup from "../models/booking-lookup.model.js";
import Customer from "../models/customer.model.js";
import SupportPolicy from "../models/support-policy.model.js";
import SupportRequest from "../models/support-request.model.js";
import { publishToAdmins } from "../services/event-hub.js";
import {
  extractBookingId,
  getPolicySection,
  getPolicyTopic,
  isUrgentSafetyQuestion,
  needsBookingVerification,
} from "../services/support-assistant.service.js";

const policyKey = "sahulat-policies-faq";
const supportedTopics = [
  "Refunds",
  "Cancellations & rescheduling",
  "Pricing",
  "Payments",
  "Safety",
  "Support hours & escalation",
];

async function getSupportPolicies(_req, res, next) {
  try {
    const policy = await SupportPolicy.findById(policyKey).select("source_file content loaded_at").lean();
    if (!policy) return res.status(503).json({ message: "Official Sahulat policies have not been imported yet." });
    return res.json({
      sourceFile: policy.source_file,
      content: policy.content,
      loadedAt: policy.loaded_at,
    });
  } catch (error) {
    return next(error);
  }
}

async function verifyCustomerBooking(bookingId, customerId) {
  if (!bookingId || !customerId) return null;
  const lookup = await BookingLookup.findOne({ booking_id: bookingId }).lean();
  if (lookup) {
    if (lookup.customer_id !== customerId) return null;
    return {
      bookingId: lookup.booking_id,
      service: lookup.service_name,
      area: lookup.area,
      scheduledFor: lookup.scheduled_for,
      status: lookup.status,
      quotedPricePkr: lookup.quoted_price_pkr,
      channel: lookup.channel,
      refundEligibleLabel: lookup.refund_eligible,
      source: "supplied booking lookup",
    };
  }
  const booking = await Booking.findOne({
    booking_id: bookingId,
    customer_id: customerId,
    record_source: "application",
  }).populate("service_id", "service_name").lean();
  if (!booking) return null;
  return {
    bookingId: booking.booking_id,
    service: booking.service_id?.service_name || null,
    area: booking.area,
    scheduledFor: booking.scheduled_for,
    status: booking.status,
    quotedPricePkr: booking.quoted_price_pkr,
    channel: booking.channel,
    refundEligibleLabel: null,
    source: "Sahulat application booking",
  };
}

function formatBookingDate(value) {
  if (!value) return "Unavailable";
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Karachi",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(value);
}

function bookingSummary(booking) {
  return [
    `Verified booking ${booking.bookingId} from the ${booking.source}:`,
    `Service: ${booking.service || "Unavailable"}.`,
    `Status: ${booking.status}.`,
    `Scheduled date: ${formatBookingDate(booking.scheduledFor)}.`,
    `Area: ${booking.area}.`,
  ].join(" ");
}

async function createSafetyEscalation(req, question, bookingId, verifiedBooking) {
  const [customer, suffix] = await Promise.all([
    req.user.customer_id
      ? Customer.findOne({ customer_id: req.user.customer_id }).select("full_name").lean()
      : null,
    Promise.resolve(randomBytes(12).toString("hex")),
  ]);
  const requestId = `APP-SR-${suffix}`;
  const createdAt = new Date();
  await SupportRequest.create({
    _id: requestId,
    support_request_id: requestId,
    customer_name: customer?.full_name || req.user.username,
    email: req.user.email,
    booking_id: bookingId,
    linked_booking_id: verifiedBooking?.bookingId || null,
    subject: "Urgent safety escalation",
    message: question,
    request_date: createdAt,
    status: "Escalated",
    status_history: [{
      previous_status: null,
      new_status: "Escalated",
      changed_by: req.user._id,
      changed_at: createdAt,
    }],
    record_source: "application",
  });
  publishToAdmins("admin:dashboard-refresh", { reason: "support-safety-escalated", supportRequestId: requestId });
  return requestId;
}

async function answerSupportQuestion(req, res, next) {
  const question = typeof req.body?.question === "string" ? req.body.question.trim() : "";
  const suppliedBookingId = typeof req.body?.bookingId === "string" ? req.body.bookingId.trim() : "";
  if (!question || question.length > 1000) {
    return res.status(400).json({ message: "Enter a support question of 1 to 1000 characters." });
  }
  if (suppliedBookingId.length > 32) {
    return res.status(400).json({ message: "Booking ID must be 32 characters or fewer." });
  }

  try {
    const policy = await SupportPolicy.findById(policyKey).select("source_file content").lean();
    if (!policy) return res.status(503).json({ message: "Official Sahulat policies have not been imported yet." });
    const bookingId = suppliedBookingId || extractBookingId(question);
    const topic = getPolicyTopic(question);
    const policyText = topic ? getPolicySection(policy.content, topic) : null;
    const verify = needsBookingVerification(question, bookingId);
    let booking = null;
    if (verify && bookingId && /^B\d{6}$|^SH-\d{4}-\d{4,}$/i.test(bookingId)) {
      booking = await verifyCustomerBooking(bookingId, req.user.customer_id);
    }

    if (isUrgentSafetyQuestion(question)) {
      const requestId = await createSafetyEscalation(req, question, bookingId || null, booking);
      const escalationPolicy = getPolicySection(policy.content, "Support hours & escalation");
      const safetyPolicy = getPolicySection(policy.content, "Safety");
      return res.json({
        answer: `This safety concern has been escalated immediately as support request ${requestId}.\n\n${safetyPolicy || ""}\n${escalationPolicy || ""}`.trim(),
        bookingVerified: Boolean(booking),
        booking,
        escalated: true,
        supportRequestId: requestId,
        sourceFile: policy.source_file,
      });
    }

    if (verify && !booking) {
      const requestForId = bookingId
        ? "I couldn't verify that booking for your Sahulat account from the supplied booking lookup or your application bookings."
        : "Please provide your booking ID before I give booking-specific information.";
      return res.json({
        answer: `${requestForId}${policyText ? `\n\nGeneral policy — ${topic}:\n${policyText}` : ""}`,
        bookingVerified: false,
        booking: null,
        escalated: false,
        sourceFile: policy.source_file,
      });
    }

    const answerParts = [];
    if (booking) answerParts.push(bookingSummary(booking));
    if (booking && topic === "Refunds") {
      if (booking.refundEligibleLabel) {
        answerParts.push(`The lookup row's refund_eligible label is "${booking.refundEligibleLabel}". This supplied dataset label is not a live refund approval.`);
      } else {
        answerParts.push("The supplied booking lookup has no refund_eligible label for this application booking, so I cannot determine booking-specific refund eligibility.");
      }
    }
    if (policyText) answerParts.push(`Official policy — ${topic}:\n${policyText}`);
    if (!answerParts.length) {
      answerParts.push(`I couldn't find an answer in the supplied policy document. Available topics are: ${supportedTopics.join(", ")}.`);
    }
    return res.json({
      answer: answerParts.join("\n\n"),
      topic,
      bookingVerified: Boolean(booking),
      booking,
      escalated: false,
      sourceFile: policy.source_file,
    });
  } catch (error) {
    return next(error);
  }
}

export { answerSupportQuestion, getSupportPolicies };
