import Booking from "../models/booking.model.js";
import BookingLookup from "../models/booking-lookup.model.js";
import SupportRequest from "../models/support-request.model.js";
import { publishToAdmins } from "../services/event-hub.js";
import { escapeRegex, pageMetadata, parsePagination } from "../utils/booking-query.js";

const supportStatuses = new Set(["Open", "In Progress", "Resolved", "Escalated"]);

async function listSupportRequests(req, res, next) {
  try {
    const pagination = parsePagination(req.query, 10);
    if (!pagination) return res.status(400).json({ message: "Page and limit must be positive whole numbers." });
    const bookingId = typeof req.query.bookingId === "string" ? req.query.bookingId.trim() : "";
    const email = typeof req.query.email === "string" ? req.query.email.trim().toLowerCase() : "";
    const subject = typeof req.query.subject === "string" ? req.query.subject.trim() : "";
    const status = typeof req.query.status === "string" ? req.query.status.trim() : "";
    const search = typeof req.query.search === "string" ? req.query.search.trim() : "";
    if ([bookingId, email, subject, search].some((value) => value.length > 254)) {
      return res.status(400).json({ message: "Support search filters must be 254 characters or fewer." });
    }
    if (status && !supportStatuses.has(status)) {
      return res.status(400).json({ message: "Choose a valid support request status." });
    }
    const conditions = [];
    if (bookingId) conditions.push({ booking_id: new RegExp(`^${escapeRegex(bookingId)}$`, "i") });
    if (email) conditions.push({ email: new RegExp(`^${escapeRegex(email)}$`, "i") });
    if (subject) conditions.push({ subject: new RegExp(`^${escapeRegex(subject)}$`, "i") });
    if (status) conditions.push({ status });
    if (search) {
      const expression = new RegExp(escapeRegex(search), "i");
      conditions.push({ $or: ["booking_id", "email", "subject", "customer_name"].map((field) => ({ [field]: expression })) });
    }
    const filter = conditions.length ? { $and: conditions } : {};
    const [records, total, subjects] = await Promise.all([
      SupportRequest.find(filter).populate("status_history.changed_by", "username")
        .sort({ request_date: -1, support_request_id: 1 })
        .skip(pagination.skip).limit(pagination.limit).lean(),
      SupportRequest.countDocuments(filter),
      SupportRequest.distinct("subject"),
    ]);
    const bookingIds = [...new Set(records.map((record) => record.linked_booking_id).filter(Boolean))];
    const [lookups, applicationBookings] = await Promise.all([
      BookingLookup.find({ booking_id: { $in: bookingIds } }).lean(),
      Booking.find({ booking_id: { $in: bookingIds }, record_source: "application" })
        .populate("service_id", "service_name").lean(),
    ]);
    const lookupById = new Map(lookups.map((record) => [record.booking_id, record]));
    const applicationById = new Map(applicationBookings.map((record) => [record.booking_id, record]));
    const requests = records.map((record) => {
      const lookup = lookupById.get(record.linked_booking_id);
      const applicationBooking = applicationById.get(record.linked_booking_id);
      const linkedBooking = lookup ? {
        booking_id: lookup.booking_id,
        customer_id: lookup.customer_id,
        provider_id: lookup.provider_id,
        service_id: lookup.service_id,
        area: lookup.area,
        booked_at: lookup.booked_at,
        scheduled_for: lookup.scheduled_for,
        status: lookup.status,
        quoted_price_pkr: lookup.quoted_price_pkr,
        channel: lookup.channel,
        service_name: lookup.service_name,
        refund_eligible: lookup.refund_eligible,
        record_source: "dataset",
      } : applicationBooking ? {
        booking_id: applicationBooking.booking_id,
        customer_id: applicationBooking.customer_id,
        provider_id: applicationBooking.provider_id,
        service_id: applicationBooking.service_id?.service_id || applicationBooking.service_id,
        area: applicationBooking.area,
        booked_at: applicationBooking.booked_at,
        scheduled_for: applicationBooking.scheduled_for,
        status: applicationBooking.status,
        quoted_price_pkr: applicationBooking.quoted_price_pkr,
        channel: applicationBooking.channel,
        service_name: applicationBooking.service_id?.service_name || null,
        refund_eligible: null,
        record_source: "application",
      } : null;
      return {
        support_request_id: record.support_request_id,
        customer_name: record.customer_name,
        email: record.email,
        booking_id: record.booking_id,
        linked_booking_id: record.linked_booking_id,
        linkedBooking,
        subject: record.subject,
        message: record.message,
        request_date: record.request_date,
        status: record.status,
        status_history: record.status_history.map((entry) => ({
          previous_status: entry.previous_status,
          new_status: entry.new_status,
          changed_by: entry.changed_by?.username || null,
          changed_at: entry.changed_at,
        })),
        record_source: record.record_source,
      };
    });
    return res.json({
      requests,
      subjects: subjects.sort((left, right) => left.localeCompare(right)),
      pagination: pageMetadata(total, pagination.page, pagination.limit),
    });
  } catch (error) {
    return next(error);
  }
}

async function updateSupportRequestStatus(req, res, next) {
  const nextStatus = req.body?.status;
  if (!supportStatuses.has(nextStatus)) {
    return res.status(400).json({ message: "Choose Open, In Progress, Resolved, or Escalated." });
  }
  try {
    const request = await SupportRequest.findOne({ support_request_id: req.params.supportRequestId });
    if (!request) return res.status(404).json({ message: "Support request not found." });
    if (request.status !== nextStatus) {
      request.status_history.push({
        previous_status: request.status,
        new_status: nextStatus,
        changed_by: req.user._id,
        changed_at: new Date(),
      });
      request.status = nextStatus;
      await request.save();
      publishToAdmins("admin:dashboard-refresh", { reason: "support-request-updated" });
    }
    return res.json({
      support_request_id: request.support_request_id,
      status: request.status,
      status_history: request.status_history,
    });
  } catch (error) {
    return next(error);
  }
}

export { listSupportRequests, updateSupportRequestStatus };
