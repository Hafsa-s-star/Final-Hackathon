import mongoose from "mongoose";
import { randomBytes } from "node:crypto";
import Booking from "../models/booking.model.js";
import BookingStatusHistory from "../models/booking-status-history.model.js";
import Customer from "../models/customer.model.js";
import Provider from "../models/provider.model.js";
import ProviderApplication from "../models/provider-application.model.js";
import ProviderAvailability from "../models/provider-availability.model.js";
import Service from "../models/service.model.js";
import Payment from "../models/payment.model.js";
import PaymentTransaction from "../models/payment-transaction.model.js";
import Review from "../models/review.model.js";
import userModel from "../models/users.model.js";
import { nextSequence } from "../utils/next-sequence.js";
import { escapeRegex, pageMetadata, parsePagination } from "../utils/booking-query.js";
import { notifyAccounts, notifyUser } from "../services/notifications.service.js";
import { createPublicTrackingUrl } from "../utils/public-tracking.js";
import { publishToAccount, publishToAdmins } from "../services/event-hub.js";
import { getProviderReviewStats, withProviderRating } from "../services/provider-ratings.service.js";
import uploadDocument from "../../services/storage.service.js";

const transitions = {
  Requested: ["Accepted", "Cancelled"],
  Accepted: ["On the way", "Cancelled"],
  "On the way": ["In Progress"],
  "In Progress": ["Completed"],
  Completed: [],
  Cancelled: [],
};
const bookingStatuses = new Set(["Pending", "Requested", "Accepted", "On the way", "In Progress", "Completed", "Cancelled", "No-show"]);
const populatedBooking = [
  { path: "customer_id", select: "customer_id full_name" },
  { path: "provider_id", select: "provider_id provider_name areas_served verified" },
  { path: "service_id", select: "service_id category service_name min_price_pkr max_price_pkr" },
];

function normalizeAreaKey(value) {
  const normalized = String(value ?? "").trim().toLowerCase().replace(/\s+/g, " ");
  const aliases = new Map([
    ["gulistan e johar", "gulistan-e-johar"],
    ["gulshan e iqbal", "gulshan-e-iqbal"],
    ["fb area", "fb area"],
  ]);
  return aliases.get(normalized) || normalized;
}

function servesArea(provider, area) {
  const requested = normalizeAreaKey(area);
  return String(provider.areas_served || "")
    .split(/[,;|]/)
    .map(normalizeAreaKey)
    .some((served) => served === requested);
}

function validDateOnly(value) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [year, month, day] = value.split("-").map(Number);
  const parsed = new Date(Date.UTC(year, month - 1, day));
  return parsed.getUTCFullYear() === year && parsed.getUTCMonth() === month - 1 && parsed.getUTCDate() === day;
}

function karachiDateTime(date, slot) {
  return new Date(`${date}T${slot}:00+05:00`);
}

function karachiDate(date = new Date()) {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Karachi",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);
}

function karachiTime(date) {
  return new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Karachi",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).format(date);
}

function parseList(value) {
  if (Array.isArray(value)) return value.map((item) => String(item).trim()).filter(Boolean);
  if (typeof value !== "string" || !value.trim()) return [];
  try {
    const parsed = JSON.parse(value);
    if (Array.isArray(parsed)) return parsed.map((item) => String(item).trim()).filter(Boolean);
  } catch {
    return value.split(",").map((item) => item.trim()).filter(Boolean);
  }
  return [];
}

function validDocumentFile(file) {
  const buffer = file.buffer;
  if (!Buffer.isBuffer(buffer)) return false;
  if (file.mimetype === "application/pdf") return buffer.subarray(0, 5).toString() === "%PDF-";
  if (file.mimetype === "image/png") return buffer.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
  if (file.mimetype === "image/jpeg") return buffer.length >= 3 && buffer[0] === 255 && buffer[1] === 216 && buffer[2] === 255;
  return false;
}

function mapHistory(history) {
  return history.map((entry) => ({
    previousStatus: entry.previousStatus,
    newStatus: entry.newStatus,
    changedBy: entry.changedBy ? {
      username: entry.changedBy.username || "",
      role: entry.changedBy.role || "",
    } : null,
    timestamp: entry.changedAt,
  }));
}

async function serializeBookings(bookings, { includeTrackingUrl = false } = {}) {
  if (!bookings.length) return [];
  const ids = bookings.map((booking) => booking.booking_id);
  const [history, datasetPayments, appPayments, reviews] = await Promise.all([
    BookingStatusHistory.find({ booking_id: { $in: ids } })
      .populate("changedBy", "username role")
      .sort({ changedAt: 1 }).lean(),
    Payment.find({ booking_id: { $in: ids } }).select("booking_id paid_at").lean(),
    PaymentTransaction.find({ booking_id: { $in: ids }, type: "booking_payment" })
      .select("booking_id receiptNumber").lean(),
    Review.find({ booking_id: { $in: ids } }).select("booking_id review_id rating comment reviewed_at").lean(),
  ]);
  const historyByBooking = new Map();
  for (const entry of history) {
    const entries = historyByBooking.get(entry.booking_id) || [];
    entries.push(entry);
    historyByBooking.set(entry.booking_id, entries);
  }
  const paidBookingIds = new Set([
    ...datasetPayments.map((payment) => payment.booking_id),
    ...appPayments.map((payment) => payment.booking_id),
  ]);
  const receipts = new Map(appPayments.map((payment) => [payment.booking_id, payment.receiptNumber]));
  const reviewsByBooking = new Map(reviews.map((review) => [review.booking_id, review]));

  return bookings.map((booking) => {
    const customer = booking.customer_id;
    const provider = booking.provider_id;
    const service = booking.service_id;
    const bookingHistory = historyByBooking.get(booking.booking_id) || [];
    return {
      _id: booking._id,
      booking_id: booking.booking_id,
      trackingNumber: booking.booking_id,
      customer_id: typeof customer === "object" ? customer.customer_id : customer,
      provider_id: typeof provider === "object" ? provider.provider_id : provider,
      service_id: typeof service === "object" ? service.service_id : service,
      service: typeof service === "object" ? service.service_name : booking.service_id,
      serviceName: typeof service === "object" ? service.service_name : "Service",
      serviceCategory: typeof service === "object" ? service.category : "",
      customer: typeof customer === "object" ? { username: customer.full_name } : null,
      provider: typeof provider === "object" ? { username: provider.provider_name, verified: provider.verified } : null,
      area: booking.area,
      scheduledAt: booking.scheduled_for,
      booked_at: booking.booked_at,
      status: booking.status,
      amount: booking.quoted_price_pkr,
      quoted_price_pkr: booking.quoted_price_pkr,
      channel: booking.channel,
      quote_confirmed_at: booking.quote_confirmed_at,
      service_address: booking.service_address,
      notes: booking.notes,
      statusHistory: mapHistory(bookingHistory),
      review: reviewsByBooking.get(booking.booking_id) || null,
      paymentStatus: booking.payment_status === "paid" || paidBookingIds.has(booking.booking_id) ? "paid" : "unpaid",
      receiptNumber: receipts.get(booking.booking_id) || null,
      record_source: booking.record_source,
      ...(includeTrackingUrl && booking.record_source === "application" && booking.public_tracking_token
        ? { publicTrackingUrl: createPublicTrackingUrl(booking.public_tracking_token) }
        : {}),
    };
  });
}

async function getCatalog(_req, res, next) {
  try {
    const services = await Service.find().sort({ category: 1, service_name: 1 }).lean();
    return res.json({ services });
  } catch (error) {
    return next(error);
  }
}

async function getProviders(req, res, next) {
  try {
    const filter = {};
    const category = typeof req.query.category === "string" ? req.query.category.trim() : "";
    const serviceId = typeof req.query.serviceId === "string" ? req.query.serviceId.trim() : "";
    const area = typeof req.query.area === "string" ? req.query.area.trim() : "";
    const verifiedOnly = req.query.verified === "true";
    if (category) filter.category = category;
    if (serviceId) filter.service_id = serviceId;
    if (area) filter.areas_served = new RegExp(area.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i");
    if (verifiedOnly) filter.verified = true;
    const providers = await Provider.find(filter)
      .populate("service_id", "service_id category service_name min_price_pkr max_price_pkr")
      .sort({ verified: -1, rating_avg: -1, provider_name: 1 })
      .limit(200)
      .lean();
    const ratingStats = await getProviderReviewStats(providers.map((provider) => provider.provider_id));
    const serializedProviders = providers.map((provider) => ({
      provider_id: provider.provider_id,
      provider_name: provider.provider_name,
      category: provider.category,
      service_id: provider.service_id?.service_id || provider.service_id,
      service: provider.service_id || null,
      service_name: provider.service_id?.service_name || "",
      min_price_pkr: provider.service_id?.min_price_pkr ?? null,
      max_price_pkr: provider.service_id?.max_price_pkr ?? null,
      ...withProviderRating(provider, ratingStats),
      imported_rating_avg: provider.rating_avg,
      years_experience: provider.years_experience,
      areas_served: provider.areas_served,
      verified: provider.verified === true,
      record_source: provider.record_source,
    })).sort((left, right) => Number(right.verified) - Number(left.verified)
      || (right.rating_avg || 0) - (left.rating_avg || 0)
      || left.provider_name.localeCompare(right.provider_name));
    return res.json({
      providers: serializedProviders,
    });
  } catch (error) {
    return next(error);
  }
}

async function getProviderAvailability(req, res, next) {
  try {
    const { providerId } = req.params;
    const date = typeof req.query.date === "string" ? req.query.date : "";
    if (!validDateOnly(date)) return res.status(400).json({ message: "Choose a valid appointment date." });
    if (date < karachiDate()) return res.status(400).json({ message: "Availability can only be checked for today or a future date." });
    const provider = await Provider.findOne({ provider_id: providerId, verified: true }).select("provider_id");
    if (!provider) return res.status(404).json({ message: "Verified provider profile not found." });

    const start = karachiDateTime(date, "00:00");
    const end = new Date(start.getTime() + 24 * 60 * 60 * 1000);
    const [availability, bookings] = await Promise.all([
      ProviderAvailability.find({ provider_id: providerId, date }).sort({ slot: 1 }).lean(),
      Booking.find({
        provider_id: providerId,
        record_source: "application",
        slot_reserved: true,
        scheduled_for: { $gte: start, $lt: end },
      }).select("scheduled_for").lean(),
    ]);
    const reservedSlots = new Set(bookings.map((booking) => karachiTime(booking.scheduled_for)));
    const slots = availability
      .filter(({ slot }) => karachiDateTime(date, slot).getTime() > Date.now() && !reservedSlots.has(slot))
      .map(({ slot }) => slot);
    return res.json({ provider_id: providerId, date, slots });
  } catch (error) {
    return next(error);
  }
}

async function applyAsProvider(req, res, next) {
  try {
    if (req.user.role === "admin") return res.status(403).json({ message: "Administrator accounts cannot apply as providers." });
    // Email verification gate removed per auth flow update; authenticated customer/provider accounts can apply directly.
    const serviceIds = [...new Set(parseList(req.body.serviceIds ?? req.body.categories))];
    const areasServed = [...new Set(parseList(req.body.areasServed ?? req.body.area))];
    const yearsExperience = Number(req.body.yearsExperience);
    const phone = typeof req.body.phone === "string" ? req.body.phone.trim() : "";
    const applicationType = req.body.applicationType === "existing_profile_claim" ? "existing_profile_claim" : "new_provider";
    const claimedProviderId = typeof req.body.claimedProviderId === "string" ? req.body.claimedProviderId.trim() : "";
    const providerName = typeof req.body.providerName === "string" ? req.body.providerName.trim() : req.user.username;

    if (!serviceIds.length || !areasServed.length || areasServed.some((area) => area.length < 2 || area.length > 100)) {
      return res.status(400).json({ message: "Select service categories and enter valid service areas." });
    }
    if (!Number.isInteger(yearsExperience) || yearsExperience < 0 || yearsExperience > 60) {
      return res.status(400).json({ message: "Experience must be a whole number from 0 to 60." });
    }
    if (phone.length < 7 || phone.length > 30 || providerName.length < 2 || providerName.length > 120) {
      return res.status(400).json({ message: "Enter a valid provider name and phone number." });
    }
    if (!req.files?.length) return res.status(400).json({ message: "Upload at least one verification document." });
    if (req.files.length > 2) return res.status(400).json({ message: "Upload no more than two verification documents." });
    if (req.files.some((file) => !validDocumentFile(file))) {
      return res.status(400).json({ message: "Uploaded document content must match its PDF, JPG or PNG file type." });
    }
    if (applicationType === "existing_profile_claim" && !claimedProviderId) {
      return res.status(400).json({ message: "A provider profile ID is required for a profile claim." });
    }
    if (applicationType === "new_provider" && claimedProviderId) {
      return res.status(400).json({ message: "Choose either a new profile or an existing profile claim." });
    }

    const services = await Service.find({ service_id: { $in: serviceIds } }).select("service_id").lean();
    if (services.length !== serviceIds.length) return res.status(400).json({ message: "One or more selected services are not in the Sahulat catalogue." });
    if (applicationType === "existing_profile_claim") {
      const claimed = await Provider.findOne({ provider_id: claimedProviderId }).select("provider_id service_id provider_name").lean();
      if (!claimed) return res.status(404).json({ message: "The imported provider profile was not found." });
      if (!serviceIds.includes(claimed.service_id)) return res.status(400).json({ message: "The selected services must include the claimed provider profile service." });
      const alreadyLinked = await userModel.findOne({ provider_ids: claimedProviderId, _id: { $ne: req.user._id } }).select("_id");
      const otherClaim = await ProviderApplication.findOne({ claimedProviderId, status: "pending", account: { $ne: req.user._id } }).select("_id");
      if (alreadyLinked || otherClaim) return res.status(409).json({ message: "That provider profile is already linked or under review." });
    }

    const documents = await Promise.all(req.files.map(uploadDocument));
    const applicationData = {
      account: req.user._id,
      applicationType,
      claimedProviderId: applicationType === "existing_profile_claim" ? claimedProviderId : null,
      providerName,
      serviceIds,
      areasServed,
      yearsExperience,
      phone,
      documents,
      status: "pending",
      submittedAt: new Date(),
      reviewedBy: null,
      reviewedAt: null,
      decisionNote: "",
      providerIds: [],
    };
    const application = await ProviderApplication.findOne({ account: req.user._id });
    if (application && application.status !== "rejected") {
      return res.status(409).json({ message: "An active provider application already exists for this account." });
    }
    if (application) Object.assign(application, applicationData);
    else {
      const created = new ProviderApplication(applicationData);
      await created.save();
      await userModel.updateOne({ _id: req.user._id }, {
        $set: { providerStatus: "pending", phone },
      });
      publishToAdmins("admin:dashboard-refresh", { reason: "provider-application-submitted" });
      return res.status(202).json({ message: "Application submitted for review.", application: created });
    }
    await application.save();
    await userModel.updateOne({ _id: req.user._id }, {
      $set: { role: "provider", providerStatus: "pending", phone },
    });
    publishToAdmins("admin:dashboard-refresh", { reason: "provider-application-resubmitted" });
    return res.status(202).json({ message: "Application resubmitted for review.", application });
  } catch (error) {
    return next(error);
  }
}

async function updateAvailability(req, res, next) {
  try {
    const providerId = req.params.providerId;
    const date = typeof req.body.date === "string" ? req.body.date : "";
    const slots = req.body.slots;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !Array.isArray(slots) || slots.length > 24) {
      return res.status(400).json({ message: "Provide a valid date and up to 24 time slots." });
    }
    if (date < karachiDate()) return res.status(400).json({ message: "Availability must be for today or a future date." });
    const normalizedSlots = [...new Set(slots.map((slot) => String(slot).trim()))];
    if (normalizedSlots.some((slot) => !/^([01]\d|2[0-3]):[0-5]\d$/.test(slot))) {
      return res.status(400).json({ message: "Time slots must use 24-hour HH:MM format." });
    }
    const provider = await Provider.findOne({ provider_id: providerId, verified: true }).select("provider_id");
    if (!provider) return res.status(404).json({ message: "Verified provider profile not found." });

    await ProviderAvailability.deleteMany({
      provider_id: providerId,
      date,
      record_source: "application",
      slot: { $nin: normalizedSlots },
    });
    for (const slot of normalizedSlots) {
      await ProviderAvailability.updateOne(
        { provider_id: providerId, date, slot },
        { $setOnInsert: { provider_id: providerId, date, slot, record_source: "application" } },
        { upsert: true },
      );
    }
    const availability = await ProviderAvailability.find({ provider_id: providerId, date }).sort({ slot: 1 }).lean();
    return res.json({ provider_id: providerId, date, slots: availability.map((entry) => entry.slot) });
  } catch (error) {
    return next(error);
  }
}

async function createBooking(req, res, next) {
  try {
    const {
      provider_id: providerId,
      service_id: serviceId,
      area,
      service_address: address,
      scheduled_date: scheduledDateValue,
      slot,
      notes = "",
    } = req.body ?? {};
    if (!req.user.customer_id) return res.status(409).json({ message: "Your customer profile is not linked. Verify your email and try again." });
    if (typeof providerId !== "string" || typeof serviceId !== "string") {
      return res.status(400).json({ message: "Select a provider and service from the Sahulat directory." });
    }
    if (typeof area !== "string" || area.trim().length < 2 || area.trim().length > 100) {
      return res.status(400).json({ message: "Enter a valid Karachi service area." });
    }
    if (typeof address !== "string" || address.trim().length < 5 || address.trim().length > 300) {
      return res.status(400).json({ message: "Enter a valid service address." });
    }
    if (!validDateOnly(scheduledDateValue) || typeof slot !== "string" || !/^([01]\d|2[0-3]):[0-5]\d$/.test(slot)) {
      return res.status(400).json({ message: "Choose an available appointment date and time slot." });
    }
    const scheduledDate = karachiDateTime(scheduledDateValue, slot);
    if (scheduledDate.getTime() < Date.now()) {
      return res.status(400).json({ message: "Choose a future appointment time." });
    }
    if (typeof notes !== "string" || notes.length > 1000) return res.status(400).json({ message: "Notes must be 1000 characters or fewer." });
    const [service, provider] = await Promise.all([
      Service.findOne({ service_id: serviceId }).lean(),
      Provider.findOne({ provider_id: providerId, service_id: serviceId, verified: true }).lean(),
    ]);
    if (!service) return res.status(404).json({ message: "Service not found in the Sahulat catalogue." });
    if (!provider || !servesArea(provider, area)) {
      return res.status(404).json({ message: "Choose a verified provider who serves your selected area." });
    }

    const session = await mongoose.startSession();
    let booking;
    try {
      await session.withTransaction(async () => {
        const availableSlot = await ProviderAvailability.findOne({
          provider_id: provider.provider_id,
          date: scheduledDateValue,
          slot,
        }).session(session);
        if (!availableSlot) {
          const error = new Error("That appointment slot is no longer available.");
          error.status = 409;
          throw error;
        }
        const reserved = await Booking.exists({
          provider_id: provider.provider_id,
          scheduled_for: scheduledDate,
          slot_reserved: true,
        }).session(session);
        if (reserved) {
          const error = new Error("That appointment slot is already booked.");
          error.status = 409;
          throw error;
        }
        let bookingId;
        let sequence;
        do {
          sequence = await nextSequence("booking", session);
          bookingId = `SH-${new Date().getFullYear()}-${String(sequence).padStart(4, "0")}`;
        } while (await Booking.exists({ booking_id: bookingId }).session(session));
        [booking] = await Booking.create([{
          _id: bookingId,
          booking_id: bookingId,
          customer_id: req.user.customer_id,
          provider_id: provider.provider_id,
          service_id: service.service_id,
          area: area.trim(),
          booked_at: new Date(),
          scheduled_for: scheduledDate,
          status: "Requested",
          quoted_price_pkr: null,
          channel: "Web",
          service_address: address.trim(),
          notes: notes.trim(),
          slot_reserved: true,
          public_tracking_token: randomBytes(32).toString("base64url"),
          record_source: "application",
        }], { session });
        await BookingStatusHistory.create([{
          booking_id: booking.booking_id,
          previousStatus: null,
          newStatus: "Requested",
          changedBy: req.user._id,
        }], { session });
      });
    } finally {
      await session.endSession();
    }
    publishToAdmins("admin:dashboard-refresh", { reason: "booking-created" });
    const providerAccounts = await userModel.find({ provider_ids: provider.provider_id }).select("_id").lean();
    await notifyAccounts(req, providerAccounts.map((account) => account._id), {
      type: "booking_requested",
      title: "New service request",
      message: `A customer requested ${service.service_name} in ${area.trim()}.`,
      booking_id: booking.booking_id,
    });
    const createdBooking = await Booking.findById(booking._id)
      .select("+public_tracking_token")
      .populate(populatedBooking);
    return res.status(201).json({
      booking: (await serializeBookings([createdBooking], { includeTrackingUrl: true }))[0],
    });
  } catch (error) {
    if (error.status) return res.status(error.status).json({ message: error.message });
    if (error.code === 11000) return res.status(409).json({ message: "That appointment slot was just booked. Select another available time." });
    return next(error);
  }
}

async function listMyBookings(req, res, next) {
  try {
    const pagination = parsePagination(req.query, 10);
    if (!pagination) return res.status(400).json({ message: "Page and limit must be positive whole numbers." });
    const conditions = [];
    if (req.user.role === "provider") conditions.push({ provider_id: { $in: req.user.provider_ids || [] } });
    else if (!req.user.customer_id) return res.json({ bookings: [], pagination: pageMetadata(0, pagination.page, pagination.limit) });
    else conditions.push({ customer_id: req.user.customer_id });

    const status = typeof req.query.status === "string" ? req.query.status.trim() : "";
    const area = typeof req.query.area === "string" ? req.query.area.trim() : "";
    const category = typeof req.query.category === "string" ? req.query.category.trim() : "";
    const search = typeof req.query.search === "string" ? req.query.search.trim() : "";
    if (status && !bookingStatuses.has(status)) return res.status(400).json({ message: "Choose a valid booking status filter." });
    if (search.length > 100 || area.length > 100 || category.length > 100) {
      return res.status(400).json({ message: "Search and filter values must be 100 characters or fewer." });
    }
    if (status) conditions.push({ status });
    if (area) conditions.push({ area: new RegExp(escapeRegex(area), "i") });
    if (category) {
      const services = await Service.find({
        $or: [
          { category: new RegExp(escapeRegex(category), "i") },
          { service_name: new RegExp(escapeRegex(category), "i") },
        ],
      }).select("service_id").lean();
      conditions.push({ service_id: { $in: services.map((service) => service.service_id) } });
    }
    if (search) {
      const expression = new RegExp(escapeRegex(search), "i");
      conditions.push({
        $or: ["booking_id", "customer_id", "provider_id", "service_id", "area", "channel"]
          .map((field) => ({ [field]: expression })),
      });
    }
    const filter = conditions.length === 1 ? conditions[0] : { $and: conditions };
    let recordsQuery = Booking.find(filter);
    if (req.user.role === "customer") recordsQuery = recordsQuery.select("+public_tracking_token");
    const [records, total] = await Promise.all([
      recordsQuery.populate(populatedBooking).sort({ booked_at: -1 }).skip(pagination.skip).limit(pagination.limit).lean(),
      Booking.countDocuments(filter),
    ]);
    return res.json({
      bookings: await serializeBookings(records, { includeTrackingUrl: req.user.role === "customer" }),
      pagination: pageMetadata(total, pagination.page, pagination.limit),
    });
  } catch (error) {
    return next(error);
  }
}

async function updateBookingStatus(req, res, next) {
  const { status } = req.body ?? {};
  if (!Object.prototype.hasOwnProperty.call(transitions, status)) {
    return res.status(400).json({ message: "Choose a valid booking status." });
  }
  const session = await mongoose.startSession();
  let booking;
  try {
    await session.withTransaction(async () => {
      booking = await Booking.findOne({ booking_id: req.params.bookingId }).session(session);
      if (!booking) {
        const error = new Error("Booking not found.");
        error.status = 404;
        throw error;
      }
      if (booking.record_source !== "application") {
        const error = new Error("Imported historical bookings are read-only.");
        error.status = 409;
        throw error;
      }
      if (req.user.role === "customer" && (booking.customer_id !== req.user.customer_id || status !== "Cancelled")) {
        const error = new Error("Customers can only cancel their own bookings.");
        error.status = 403;
        throw error;
      }
      if (req.user.role === "provider" && !(req.user.provider_ids || []).includes(booking.provider_id)) {
        const error = new Error("You can only manage bookings assigned to your provider profile.");
        error.status = 403;
        throw error;
      }
      if (req.user.role === "provider") {
        const provider = await Provider.findOne({ provider_id: booking.provider_id, verified: true }).session(session);
        if (!provider) {
          const error = new Error("Only verified provider profiles can update bookings.");
          error.status = 403;
          throw error;
        }
      }
      if (!transitions[booking.status]?.includes(status)) {
        const error = new Error(`Cannot change a ${booking.status} booking to ${status}.`);
        error.status = 409;
        throw error;
      }
      if (status === "Cancelled" && booking.payment_status === "paid") {
        const error = new Error("Paid bookings cannot be cancelled online. Contact support to ask about refund eligibility.");
        error.status = 409;
        throw error;
      }
      const previousStatus = booking.status;
      booking.status = status;
      if (status === "Cancelled") booking.slot_reserved = false;
      await booking.save({ session });
      await BookingStatusHistory.create([{
        booking_id: booking.booking_id,
        previousStatus,
        newStatus: status,
        changedBy: req.user._id,
      }], { session });
    });
    publishToAdmins("admin:dashboard-refresh", { reason: "booking-status-updated" });
    const [customerAccount, providerAccounts, service] = await Promise.all([
      userModel.findOne({ customer_id: booking.customer_id }).select("_id").lean(),
      userModel.find({ provider_ids: booking.provider_id }).select("_id").lean(),
      Service.findOne({ service_id: booking.service_id }).select("service_name").lean(),
    ]);
    const recipients = [
      ...(customerAccount ? [customerAccount._id] : []),
      ...providerAccounts.map((account) => account._id),
    ].filter((accountId) => String(accountId) !== String(req.user._id));
    await notifyAccounts(req, recipients, {
      type: "booking_status",
      title: "Booking update",
      message: `${service?.service_name || "Your service"} booking ${booking.booking_id} is now ${status.toLowerCase()}.`,
      booking_id: booking.booking_id,
    });
    if (customerAccount) {
      publishToAccount(customerAccount._id, "booking:updated", { booking_id: booking.booking_id, status });
    }
    for (const account of providerAccounts) {
      publishToAccount(account._id, "booking:updated", { booking_id: booking.booking_id, status });
    }
    const populated = await Booking.findOne({ booking_id: booking.booking_id }).populate(populatedBooking).lean();
    return res.json({ booking: (await serializeBookings([populated]))[0] });
  } catch (error) {
    if (error.status) return res.status(error.status).json({ message: error.message });
    return next(error);
  } finally {
    await session.endSession();
  }
}

async function setBookingQuote(req, res, next) {
  try {
    const quote = Number(req.body?.quoted_price_pkr);
    if (!Number.isSafeInteger(quote) || quote < 0) return res.status(400).json({ message: "Enter a valid whole-PKR quote." });
    const booking = await Booking.findOne({ booking_id: req.params.bookingId });
    if (!booking) return res.status(404).json({ message: "Booking not found." });
    if (booking.record_source !== "application") return res.status(409).json({ message: "Imported historical bookings are read-only." });
    if (req.user.role !== "provider" || !(req.user.provider_ids || []).includes(booking.provider_id)) {
      return res.status(403).json({ message: "Only the assigned provider can submit a quote." });
    }
    if (booking.status !== "Accepted") return res.status(409).json({ message: "A quote can only be submitted after accepting the booking." });
    if (booking.quote_confirmed_at) return res.status(409).json({ message: "A customer-confirmed quote cannot be changed." });
    const service = await Service.findOne({ service_id: booking.service_id }).lean();
    if (!service || quote < service.min_price_pkr || quote > service.max_price_pkr) {
      return res.status(400).json({ message: "The quote must be within the service catalogue price range." });
    }
    booking.quoted_price_pkr = quote;
    booking.quote_confirmed_at = null;
    booking.quote_confirmed_by = null;
    await booking.save();
    const account = await userModel.findOne({ customer_id: booking.customer_id }).select("_id").lean();
    if (account) await notifyUser(req, account._id, {
      type: "booking_quote",
      title: "Service quote received",
      message: `Your provider quoted PKR ${quote.toLocaleString("en-PK")}. Confirm it to enable wallet payment.`,
      booking_id: booking.booking_id,
    });
    return res.json({ booking: (await serializeBookings([await Booking.findById(booking._id).populate(populatedBooking)]))[0] });
  } catch (error) {
    return next(error);
  }
}

async function confirmBookingQuote(req, res, next) {
  try {
    const booking = await Booking.findOne({ booking_id: req.params.bookingId });
    if (!booking || booking.customer_id !== req.user.customer_id) {
      return res.status(404).json({ message: "Booking not found." });
    }
    if (booking.record_source !== "application") return res.status(409).json({ message: "Imported historical bookings are read-only." });
    if (booking.status === "Cancelled" || booking.quoted_price_pkr === null || booking.quoted_price_pkr === undefined) {
      return res.status(409).json({ message: "There is no active provider quote to confirm." });
    }
    if (booking.quote_confirmed_at) return res.json({ message: "Quote already confirmed.", booking_id: booking.booking_id });
    booking.quote_confirmed_at = new Date();
    booking.quote_confirmed_by = req.user._id;
    await booking.save();
    return res.json({ message: "Quote confirmed.", booking_id: booking.booking_id });
  } catch (error) {
    return next(error);
  }
}

async function getProviderSummary(req, res, next) {
  try {
    const ids = req.user.provider_ids || [];
    const [profiles, records] = await Promise.all([
      Provider.find({ provider_id: { $in: ids } }).populate("service_id", "service_name category").lean(),
      Booking.find({ provider_id: { $in: ids } }).populate(populatedBooking).sort({ booked_at: -1 }).limit(100).lean(),
    ]);
    const bookings = await serializeBookings(records);
    const completedBookingIds = records.filter((booking) => booking.status === "Completed").map((booking) => booking.booking_id);
    const [completedPayments, importedPayments] = await Promise.all([
      PaymentTransaction.find({
        booking_id: { $in: completedBookingIds },
        type: "booking_payment",
      }).select("booking_id amount_pkr").lean(),
      Payment.find({ booking_id: { $in: completedBookingIds } }).select("amount_pkr").lean(),
    ]);
    const earnings = [...completedPayments, ...importedPayments]
      .reduce((total, transaction) => total + (transaction.amount_pkr || 0), 0);
    return res.json({
      profiles: profiles.map((profile) => ({
        provider_id: profile.provider_id,
        provider_name: profile.provider_name,
        verified: profile.verified,
        service: profile.service_id?.service_name || "",
      })),
      jobs: bookings,
      earnings,
      completedJobs: completedBookingIds.length,
    });
  } catch (error) {
    return next(error);
  }
}

export {
  getCatalog,
  getProviders,
  getProviderAvailability,
  applyAsProvider,
  updateAvailability,
  createBooking,
  listMyBookings,
  updateBookingStatus,
  setBookingQuote,
  confirmBookingQuote,
  getProviderSummary,
};
