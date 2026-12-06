import mongoose from "mongoose";
import Booking from "../models/booking.model.js";
import Customer from "../models/customer.model.js";
import Payment from "../models/payment.model.js";
import PaymentTransaction from "../models/payment-transaction.model.js";
import Provider from "../models/provider.model.js";
import ProviderApplication from "../models/provider-application.model.js";
import Service from "../models/service.model.js";
import Review from "../models/review.model.js";
import userModel from "../models/users.model.js";
import { nextSequence } from "../utils/next-sequence.js";
import { notifyUser } from "../services/notifications.service.js";
import { createDocumentDownloadUrl } from "../../services/storage.service.js";
import { escapeRegex, pageMetadata, parsePagination } from "../utils/booking-query.js";
import { publishToAdmins } from "../services/event-hub.js";
import { getProviderReviewStats, withProviderRating } from "../services/provider-ratings.service.js";

const bookingStatuses = new Set(["Pending", "Requested", "Accepted", "On the way", "In Progress", "Completed", "Cancelled", "No-show"]);

const bookingPopulate = [
  { path: "customer_id", select: "customer_id full_name" },
  { path: "provider_id", select: "provider_id provider_name verified" },
  { path: "service_id", select: "service_id category service_name" },
];
export function getAnalyticsFilters(query) {
  const filters = {};
  for (const [parameter, operator] of [["from", "$gte"], ["to", "$lte"]]) {
    const value = query[parameter];
    if (value === undefined || value === null || value === "") continue;
    if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
      return { error: `${parameter} must use YYYY-MM-DD format.` };
    }
    const date = new Date(`${value}T00:00:00.000Z`);
    if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== value) {
      return { error: `${parameter} must be a valid calendar date.` };
    }
    if (parameter === "to") date.setUTCHours(23, 59, 59, 999);
    filters[operator] = date;
  }
  if (filters.$gte && filters.$lte && filters.$gte > filters.$lte) {
    return { error: "from must be earlier than or equal to to." };
  }
  for (const parameter of ["area", "category"]) {
    const value = typeof query[parameter] === "string" ? query[parameter].trim() : "";
    if (value.length > 100) return { error: `${parameter} must be 100 characters or fewer.` };
    if (value) filters[parameter] = new RegExp(escapeRegex(value), "i");
  }
  return { filters };
}

function dateMatch(field, range) {
  return Object.keys(range).length ? { [field]: range } : {};
}

export function bookingAnalyticsPipeline({ range, area, category, historicalOnly = false }) {
  const pipeline = [];
  const match = { ...dateMatch("booked_at", range) };
  if (area) match.area = area;
  if (historicalOnly) match.record_source = "dataset";
  pipeline.push({ $match: match });
  pipeline.push({ $lookup: { from: "services", localField: "service_id", foreignField: "service_id", as: "service" } });
  pipeline.push({ $unwind: { path: "$service", preserveNullAndEmptyArrays: true } });
  if (category) pipeline.push({ $match: { "service.category": category } });
  return pipeline;
}

async function getAnalytics(req, res, next) {
  try {
    const parsed = getAnalyticsFilters(req.query);
    if (parsed.error) return res.status(400).json({ message: parsed.error });
    const { from, to, area, category } = parsed.filters;
    const range = {};
    if (from) range.$gte = from;
    if (to) range.$lte = to;

    const customerMatch = { ...dateMatch("signup_date", range) };
    if (area) customerMatch.area = area;
    const providerMatch = { ...dateMatch("joined_date", range) };
    if (area) providerMatch.areas_served = area;
    if (category) providerMatch.category = category;
    const serviceMatch = category ? { category } : {};
    const datasetCustomerMatch = { ...customerMatch, record_source: "dataset" };
    const datasetProviderMatch = { ...providerMatch, record_source: "dataset" };
    const bookingPipeline = bookingAnalyticsPipeline({ range, area, category, historicalOnly: true });
    const appBookingPipeline = bookingAnalyticsPipeline({ range, area, category })
      .concat([{ $match: { record_source: "application" } }]);

    const paymentPipeline = [
      { $match: { record_source: "dataset", ...dateMatch("paid_at", range) } },
      { $lookup: { from: "bookings", localField: "booking_id", foreignField: "booking_id", as: "booking" } },
      { $unwind: "$booking" },
      ...(area ? [{ $match: { "booking.area": area } }] : []),
      { $lookup: { from: "services", localField: "booking.service_id", foreignField: "service_id", as: "service" } },
      { $unwind: { path: "$service", preserveNullAndEmptyArrays: true } },
      ...(category ? [{ $match: { "service.category": category } }] : []),
    ];
    const reviewPipeline = [
      { $match: dateMatch("reviewed_at", range) },
      { $lookup: { from: "bookings", localField: "booking_id", foreignField: "booking_id", as: "booking" } },
      { $unwind: "$booking" },
      ...(area ? [{ $match: { "booking.area": area } }] : []),
      { $lookup: { from: "services", localField: "booking.service_id", foreignField: "service_id", as: "service" } },
      { $unwind: { path: "$service", preserveNullAndEmptyArrays: true } },
      ...(category ? [{ $match: { "service.category": category } }] : []),
    ];
    const appTransactionPipeline = [
      { $match: { type: "booking_payment", ...dateMatch("createdAt", range) } },
      ...(area || category ? [
        { $lookup: { from: "bookings", localField: "booking_id", foreignField: "booking_id", as: "booking" } },
        { $unwind: "$booking" },
        ...(area ? [{ $match: { "booking.area": area } }] : []),
        ...(category ? [
          { $lookup: { from: "services", localField: "booking.service_id", foreignField: "service_id", as: "service" } },
          { $unwind: "$service" },
          { $match: { "service.category": category } },
        ] : []),
      ] : []),
    ];
    const monthFormat = "%Y-%m";

    const [
      customerTotal,
      importedCustomerTotal,
      applicationCustomerTotal,
      customersByArea,
      customersByLanguage,
      customerRegistrationTrend,
      providerTotal,
      importedProviderTotal,
      applicationProviderTotal,
      verifiedProviders,
      providersByCategory,
      providersByArea,
      providerRating,
      providersByExperience,
      services,
      servicePriceRange,
      serviceCategories,
      popularServices,
      historicalBookingMetrics,
      applicationBookingCount,
      historicalBookingsByStatus,
      historicalBookingsByCategory,
      historicalBookingsByArea,
      historicalBookingsByChannel,
      historicalBookingTrend,
      historicalNoShows,
      historicalPaymentSummary,
      paymentsByMethod,
      paymentTrend,
      appTransactionSummary,
      reviewSummary,
      reviewsByRating,
      reviewLanguages,
      availableAreas,
      availableCategories,
    ] = await Promise.all([
      Customer.countDocuments(customerMatch),
      Customer.countDocuments({ ...customerMatch, record_source: "dataset" }),
      Customer.countDocuments({ ...customerMatch, record_source: "application" }),
      Customer.aggregate([{ $match: datasetCustomerMatch }, { $group: { _id: "$area", count: { $sum: 1 } } }, { $sort: { count: -1, _id: 1 } }]),
      Customer.aggregate([{ $match: datasetCustomerMatch }, { $group: { _id: "$preferred_language", count: { $sum: 1 } } }, { $sort: { count: -1 } }]),
      Customer.aggregate([{ $match: datasetCustomerMatch }, { $group: { _id: { $dateToString: { format: monthFormat, date: "$signup_date", timezone: "Asia/Karachi" } }, count: { $sum: 1 } } }, { $sort: { _id: 1 } }]),
      Provider.countDocuments(providerMatch),
      Provider.countDocuments({ ...providerMatch, record_source: "dataset" }),
      Provider.countDocuments({ ...providerMatch, record_source: "application" }),
      Provider.countDocuments({ ...providerMatch, verified: true }),
      Provider.aggregate([{ $match: datasetProviderMatch }, { $group: { _id: "$category", count: { $sum: 1 } } }, { $sort: { count: -1, _id: 1 } }]),
      Provider.aggregate([{ $match: datasetProviderMatch }, { $project: { areas: { $map: { input: { $split: [{ $ifNull: ["$areas_served", ""] }, ","] }, as: "area", in: { $trim: { input: "$$area" } } } } } }, { $unwind: "$areas" }, { $match: { areas: { $ne: "" } } }, { $group: { _id: "$areas", count: { $sum: 1 } } }, { $sort: { count: -1, _id: 1 } }]),
      Review.aggregate([...reviewPipeline, { $group: { _id: "$booking.provider_id", average: { $avg: "$rating" } } }, { $group: { _id: null, average: { $avg: "$average" }, ratedProviders: { $sum: 1 } } }]),
      Provider.aggregate([{ $match: datasetProviderMatch }, { $bucket: { groupBy: "$years_experience", boundaries: [0, 1, 3, 6, 11, 21, 101], default: "101+", output: { count: { $sum: 1 } } } }, { $sort: { _id: 1 } }]),
      Service.aggregate([{ $match: serviceMatch }, { $project: { service_id: 1, category: 1, service_name: 1, min_price_pkr: 1, max_price_pkr: 1 } }, { $sort: { category: 1, service_name: 1 } }]),
      Service.aggregate([{ $match: serviceMatch }, { $group: { _id: null, minimum: { $min: "$min_price_pkr" }, maximum: { $max: "$max_price_pkr" } } }]),
      Service.aggregate([{ $match: serviceMatch }, { $group: { _id: "$category", count: { $sum: 1 }, minPrice: { $min: "$min_price_pkr" }, maxPrice: { $max: "$max_price_pkr" } } }, { $sort: { count: -1, _id: 1 } }]),
      Booking.aggregate([...bookingAnalyticsPipeline({ range, area, category, historicalOnly: true }), { $group: { _id: { service_id: "$service_id", service_name: "$service.service_name", category: "$service.category" }, bookingCount: { $sum: 1 } } }, { $sort: { bookingCount: -1 } }, { $limit: 10 }]),
      Booking.aggregate([...bookingPipeline, { $group: { _id: "$record_source", count: { $sum: 1 } } }]),
      Booking.aggregate([...appBookingPipeline, { $count: "count" }]),
      Booking.aggregate([...bookingPipeline, { $group: { _id: "$status", count: { $sum: 1 } } }, { $sort: { count: -1, _id: 1 } }]),
      Booking.aggregate([...bookingPipeline, { $group: { _id: "$service.category", count: { $sum: 1 } } }, { $sort: { count: -1, _id: 1 } }]),
      Booking.aggregate([...bookingPipeline, { $group: { _id: "$area", count: { $sum: 1 } } }, { $sort: { count: -1, _id: 1 } }]),
      Booking.aggregate([...bookingPipeline, { $group: { _id: "$channel", count: { $sum: 1 } } }, { $sort: { count: -1, _id: 1 } }]),
      Booking.aggregate([...bookingPipeline, { $group: { _id: { $dateToString: { format: monthFormat, date: "$booked_at", timezone: "Asia/Karachi" } }, count: { $sum: 1 } } }, { $sort: { _id: 1 } }]),
      Booking.countDocuments({ ...dateMatch("booked_at", range), ...(area ? { area } : {}), ...(category ? { service_id: { $in: (await Service.find({ category }).distinct("service_id")) } } : {}), record_source: "dataset", status: "No-show" }),
      Payment.aggregate([...paymentPipeline, { $group: { _id: null, count: { $sum: 1 }, amount: { $sum: "$amount_pkr" }, flaggedCount: { $sum: { $cond: ["$is_flagged_fraud", 1, 0] } } } }]),
      Payment.aggregate([...paymentPipeline, { $group: { _id: "$method", count: { $sum: 1 }, amount: { $sum: "$amount_pkr" } } }, { $sort: { amount: -1, _id: 1 } }]),
      Payment.aggregate([...paymentPipeline, { $group: { _id: { $dateToString: { format: monthFormat, date: "$paid_at", timezone: "Asia/Karachi" } }, amount: { $sum: "$amount_pkr" }, count: { $sum: 1 } } }, { $sort: { _id: 1 } }]),
      PaymentTransaction.aggregate([...appTransactionPipeline, { $group: { _id: null, count: { $sum: 1 }, amount: { $sum: "$amount_pkr" } } }]),
      Review.aggregate([...reviewPipeline, { $group: { _id: null, average: { $avg: "$rating" }, count: { $sum: 1 }, historicalCount: { $sum: { $cond: [{ $eq: ["$record_source", "dataset"] }, 1, 0] } }, applicationCount: { $sum: { $cond: [{ $eq: ["$record_source", "application"] }, 1, 0] } } } }]),
      Review.aggregate([...reviewPipeline, { $group: { _id: "$rating", count: { $sum: 1 } } }, { $sort: { _id: 1 } }]),
      Review.aggregate([...reviewPipeline, { $project: { language: { $cond: [{ $regexMatch: { input: "$comment", regex: "\\b(hai|hain|bohat|acha|achi|shukriya|kaam|kar|kiya|tha|thi|nahi|nahin|bilkul)\\b", options: "i" } }, "Roman Urdu", "English" ] } } }, { $group: { _id: "$language", count: { $sum: 1 } } }, { $sort: { _id: 1 } }]),
      Customer.distinct("area"),
      Service.distinct("category"),
    ]);

    const historicalPayment = historicalPaymentSummary[0] || { count: 0, amount: 0, flaggedCount: 0 };
    const review = reviewSummary[0] || { average: null, count: 0 };
    return res.json({
      filters: { from: from?.toISOString().slice(0, 10) || null, to: to?.toISOString().slice(0, 10) || null, area: req.query.area || "", category: req.query.category || "" },
      customers: { total: customerTotal, importedTotal: importedCustomerTotal, applicationTotal: applicationCustomerTotal, byArea: customersByArea, byLanguage: customersByLanguage, registrationsByMonth: customerRegistrationTrend },
      providers: { total: providerTotal, importedTotal: importedProviderTotal, applicationTotal: applicationProviderTotal, verified: verifiedProviders, byCategory: providersByCategory, byArea: providersByArea, averageRating: providerRating[0]?.average ?? null, ratedProviderCount: providerRating[0]?.ratedProviders ?? 0, experienceDistribution: providersByExperience },
      services: { total: services.length, priceRange: servicePriceRange[0] || { minimum: null, maximum: null }, records: services, categories: serviceCategories, popular: popularServices.map(({ _id, bookingCount }) => ({ service_id: _id.service_id, service_name: _id.service_name, category: _id.category, bookingCount })) },
      bookings: {
        historicalTotal: historicalBookingMetrics.reduce((sum, item) => sum + item.count, 0),
        applicationTotal: applicationBookingCount[0]?.count || 0,
        byStatus: historicalBookingsByStatus, byCategory: historicalBookingsByCategory, byArea: historicalBookingsByArea,
        byChannel: historicalBookingsByChannel, byMonth: historicalBookingTrend, historicalNoShows,
      },
      payments: {
        historicalCount: historicalPayment.count, historicalAmount: historicalPayment.amount, flaggedHistoricalCount: historicalPayment.flaggedCount,
        byMethod: paymentsByMethod, byMonth: paymentTrend,
        historicalSuccessStatusAvailable: false,
        historicalSuccessStatistics: null,
        applicationTransactions: appTransactionSummary[0] || { count: 0, amount: 0 },
      },
      reviews: { averageRating: review.average, count: review.count, historicalCount: review.historicalCount || 0, applicationCount: review.applicationCount || 0, byRating: reviewsByRating, commentLanguages: reviewLanguages },
      options: { areas: availableAreas.filter(Boolean).sort(), categories: availableCategories.filter(Boolean).sort() },
    });
  } catch (error) {
    return next(error);
  }
}

async function getOverview(_req, res, next) {
  try {
    const [
      customers,
      providers,
      pendingProviders,
      bookings,
      sourceRevenue,
      walletRevenue,
      statusCounts,
      historicalPayments,
      flaggedHistoricalPayments,
    ] = await Promise.all([
      Customer.countDocuments(),
      Provider.countDocuments({ verified: true }),
      ProviderApplication.countDocuments({ status: "pending" }),
      Booking.countDocuments(),
      Payment.aggregate([{ $group: { _id: null, total: { $sum: "$amount_pkr" } } }]),
      PaymentTransaction.aggregate([
        { $match: { type: "booking_payment" } },
        { $group: { _id: null, total: { $sum: "$amount_pkr" } } },
      ]),
      Booking.aggregate([{ $group: { _id: "$status", count: { $sum: 1 } } }]),
      Payment.countDocuments({ record_source: "dataset" }),
      Payment.countDocuments({ record_source: "dataset", is_flagged_fraud: true }),
    ]);
    return res.json({
      stats: {
        customers,
        providers,
        pendingProviders,
        bookings,
        historicalPayments,
        flaggedHistoricalPayments,
        simulatedRevenue: (sourceRevenue[0]?.total || 0) + (walletRevenue[0]?.total || 0),
      },
      statusCounts: Object.fromEntries(statusCounts.map(({ _id, count }) => [_id, count])),
    });
  } catch (error) {
    return next(error);
  }
}

async function listAdminBookings(req, res, next) {
  try {
    const pagination = parsePagination(req.query, 25);
    if (!pagination) return res.status(400).json({ message: "Page and limit must be positive whole numbers." });
    const conditions = [];
    const status = typeof req.query.status === "string" ? req.query.status.trim() : "";
    const area = typeof req.query.area === "string" ? req.query.area.trim() : "";
    const category = typeof req.query.category === "string" ? req.query.category.trim() : "";
    const search = typeof req.query.search === "string" ? req.query.search.trim() : "";
    const recordSource = typeof req.query.record_source === "string" ? req.query.record_source.trim() : "";
    if (status && !bookingStatuses.has(status)) return res.status(400).json({ message: "Choose a valid booking status filter." });
    if (recordSource && !["dataset", "application"].includes(recordSource)) return res.status(400).json({ message: "Choose a valid booking source filter." });
    if (search.length > 100 || area.length > 100 || category.length > 100) {
      return res.status(400).json({ message: "Search and filter values must be 100 characters or fewer." });
    }
    const parsed = getAnalyticsFilters(req.query);
    if (parsed.error) return res.status(400).json({ message: parsed.error });
    const { from, to } = parsed.filters;
    if (from || to) conditions.push({ booked_at: { ...(from ? { $gte: from } : {}), ...(to ? { $lte: to } : {}) } });
    if (status) conditions.push({ status });
    if (area) conditions.push({ area: new RegExp(escapeRegex(area), "i") });
    if (recordSource) conditions.push({ record_source: recordSource });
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
    const filter = conditions.length ? { $and: conditions } : {};
    const [records, total] = await Promise.all([
      Booking.find(filter).populate(bookingPopulate).sort({ booked_at: -1 }).skip(pagination.skip).limit(pagination.limit).lean(),
      Booking.countDocuments(filter),
    ]);
    const bookings = records.map((booking) => ({
      _id: booking._id,
      trackingNumber: booking.booking_id,
      booking_id: booking.booking_id,
      serviceName: booking.service_id?.service_name || "Service",
      category: booking.service_id?.category || "",
      customer: booking.customer_id ? { username: booking.customer_id.full_name } : null,
      provider: booking.provider_id ? { username: booking.provider_id.provider_name, verified: booking.provider_id.verified } : null,
      area: booking.area,
      status: booking.status,
      amount: booking.quoted_price_pkr,
      channel: booking.channel,
      booked_at: booking.booked_at,
      scheduled_for: booking.scheduled_for,
      record_source: booking.record_source,
    }));
    return res.json({ bookings, pagination: pageMetadata(total, pagination.page, pagination.limit) });
  } catch (error) {
    return next(error);
  }
}

async function listUsers(req, res, next) {
  try {
    const role = ["customer", "provider"].includes(req.query.role) ? req.query.role : "";
    const [customers, providers, accounts] = await Promise.all([
      role === "provider" ? [] : Customer.find().select("customer_id full_name area city preferred_language record_source").sort({ full_name: 1 }).limit(500).lean(),
      role === "customer" ? [] : Provider.find().select("provider_id provider_name service_id category areas_served verified rating_avg years_experience record_source").populate("service_id", "service_name min_price_pkr max_price_pkr").sort({ provider_name: 1 }).limit(500).lean(),
      userModel.find(role ? { role } : { role: { $in: ["customer", "provider"] } })
        .select("username role customer_id provider_ids providerStatus emailVerified createdAt")
        .sort({ createdAt: -1 }).limit(200).lean(),
    ]);
    return res.json({
      customers,
      providers: providers.map((provider) => ({
        ...provider,
        service: provider.service_id,
        service_id: provider.service_id?.service_id || provider.service_id,
      })),
      accounts,
    });
  } catch (error) {
    return next(error);
  }
}

async function listCustomers(req, res, next) {
  try {
    const pagination = parsePagination(req.query, 25);
    if (!pagination) return res.status(400).json({ message: "Page and limit must be positive whole numbers." });
    const parsed = getAnalyticsFilters(req.query);
    if (parsed.error) return res.status(400).json({ message: parsed.error });
    const search = typeof req.query.search === "string" ? req.query.search.trim() : "";
    const area = typeof req.query.area === "string" ? req.query.area.trim() : "";
    if (search.length > 100 || area.length > 100) return res.status(400).json({ message: "Search and area filters must be 100 characters or fewer." });
    const filter = dateMatch("signup_date", {
      ...(parsed.filters.from ? { $gte: parsed.filters.from } : {}),
      ...(parsed.filters.to ? { $lte: parsed.filters.to } : {}),
    });
    if (search) {
      const expression = new RegExp(escapeRegex(search), "i");
      filter.$or = ["customer_id", "full_name", "email", "phone", "city"].map((field) => ({ [field]: expression }));
    }
    if (area) filter.area = new RegExp(escapeRegex(area), "i");
    const [customers, total] = await Promise.all([
      Customer.find(filter).select("customer_id full_name gender email phone area city signup_date preferred_language record_source").sort({ signup_date: -1 }).skip(pagination.skip).limit(pagination.limit).lean(),
      Customer.countDocuments(filter),
    ]);
    return res.json({ customers, pagination: pageMetadata(total, pagination.page, pagination.limit) });
  } catch (error) {
    return next(error);
  }
}

async function listProviders(req, res, next) {
  try {
    const pagination = parsePagination(req.query, 25);
    if (!pagination) return res.status(400).json({ message: "Page and limit must be positive whole numbers." });
    const parsed = getAnalyticsFilters(req.query);
    if (parsed.error) return res.status(400).json({ message: parsed.error });
    const search = typeof req.query.search === "string" ? req.query.search.trim() : "";
    const area = typeof req.query.area === "string" ? req.query.area.trim() : "";
    const category = typeof req.query.category === "string" ? req.query.category.trim() : "";
    if ([search, area, category].some((value) => value.length > 100)) return res.status(400).json({ message: "Search and filter values must be 100 characters or fewer." });
    const filter = dateMatch("joined_date", {
      ...(parsed.filters.from ? { $gte: parsed.filters.from } : {}),
      ...(parsed.filters.to ? { $lte: parsed.filters.to } : {}),
    });
    if (search) {
      const expression = new RegExp(escapeRegex(search), "i");
      filter.$or = ["provider_id", "provider_name", "category", "areas_served"].map((field) => ({ [field]: expression }));
    }
    if (area) filter.areas_served = new RegExp(escapeRegex(area), "i");
    if (category) filter.category = new RegExp(escapeRegex(category), "i");
    if (req.query.verified === "true" || req.query.verified === "false") filter.verified = req.query.verified === "true";
    const [providers, total] = await Promise.all([
      Provider.find(filter).select("provider_id provider_name service_id category areas_served rating_avg years_experience verified joined_date record_source").populate("service_id", "service_name min_price_pkr max_price_pkr").sort({ provider_name: 1 }).skip(pagination.skip).limit(pagination.limit).lean(),
      Provider.countDocuments(filter),
    ]);
    const ratingStats = await getProviderReviewStats(providers.map((provider) => provider.provider_id));
    return res.json({
      providers: providers.map((provider) => ({
        ...provider,
        ...withProviderRating(provider, ratingStats),
        imported_rating_avg: provider.rating_avg,
        service: provider.service_id,
        service_id: provider.service_id?.service_id || provider.service_id,
      })),
      pagination: pageMetadata(total, pagination.page, pagination.limit),
    });
  } catch (error) {
    return next(error);
  }
}

async function listPayments(req, res, next) {
  try {
    const pagination = parsePagination(req.query, 25);
    if (!pagination) return res.status(400).json({ message: "Page and limit must be positive whole numbers." });
    const parsed = getAnalyticsFilters(req.query);
    if (parsed.error) return res.status(400).json({ message: parsed.error });
    const { from, to, area, category } = parsed.filters;
    const source = req.query.source || "historical";
    if (!["historical", "application"].includes(source)) return res.status(400).json({ message: "Choose historical or application payment source." });
    const search = typeof req.query.search === "string" ? req.query.search.trim() : "";
    if (search.length > 100) return res.status(400).json({ message: "Payment search must be 100 characters or fewer." });
    const query = { record_source: "dataset" };
    if (from || to) query.paid_at = { ...(from ? { $gte: from } : {}), ...(to ? { $lte: to } : {}) };
    if (typeof req.query.method === "string" && req.query.method.trim()) query.method = new RegExp(escapeRegex(req.query.method.trim()), "i");
    if (req.query.flagged === "true" || req.query.flagged === "false") query.is_flagged_fraud = req.query.flagged === "true";
    if (search) query.$or = ["payment_id", "booking_id", "method"].map((field) => ({ [field]: new RegExp(escapeRegex(search), "i") }));
    if (area || category) {
      const bookingFilter = area ? { area } : {};
      if (category) {
        const serviceIds = await Service.find({ category }).distinct("service_id");
        bookingFilter.service_id = { $in: serviceIds };
      }
      const bookingIds = await Booking.find(bookingFilter).distinct("booking_id");
      query.booking_id = { $in: bookingIds };
    }
    const appQuery = {
      type: "booking_payment",
      ...(from || to ? { createdAt: { ...(from ? { $gte: from } : {}), ...(to ? { $lte: to } : {}) } } : {}),
      ...(query.booking_id ? { booking_id: query.booking_id } : {}),
      ...(search ? { $or: ["booking_id", "receiptNumber"].map((field) => ({ [field]: new RegExp(escapeRegex(search), "i") })) } : {}),
    };
    const [payments, total, applicationPayments, applicationCount] = await Promise.all([
      Payment.find(query).sort({ paid_at: -1 }).skip(pagination.skip).limit(pagination.limit).populate("booking_id", "booking_id customer_id provider_id service_id area booked_at status").lean(),
      Payment.countDocuments(query),
      PaymentTransaction.find(appQuery).sort({ createdAt: -1 }).skip(pagination.skip).limit(pagination.limit).populate("account", "username").lean(),
      PaymentTransaction.countDocuments(appQuery),
    ]);
    return res.json({
      source,
      payments: source === "historical" ? payments : applicationPayments,
      pagination: pageMetadata(source === "historical" ? total : applicationCount, pagination.page, pagination.limit),
      historicalSuccessStatusAvailable: false,
    });
  } catch (error) {
    return next(error);
  }
}

async function getPendingProviders(_req, res, next) {
  try {
    const [applications, total] = await Promise.all([
      ProviderApplication.find({ status: "pending" })
      .populate("account", "username email")
      .populate("serviceIds", "service_id category service_name")
      .populate("claimedProviderId", "provider_id provider_name verified")
      .sort({ submittedAt: 1 })
      .limit(100)
      .lean(),
      ProviderApplication.countDocuments({ status: "pending" }),
    ]);
    return res.json({
      total,
      applications: applications.map((application) => ({
        ...application,
        documents: application.documents.map((document, index) => ({ index, name: document.name })),
      })),
    });
  } catch (error) {
    return next(error);
  }
}

async function getApplicationDocument(req, res, next) {
  try {
    if (!mongoose.isValidObjectId(req.params.applicationId)) {
      return res.status(400).json({ message: "Invalid provider application ID." });
    }
    const index = Number(req.params.documentIndex);
    if (!Number.isInteger(index) || index < 0) return res.status(400).json({ message: "Invalid document index." });
    const application = await ProviderApplication.findById(req.params.applicationId).select("documents").lean();
    const document = application?.documents[index];
    if (!document) return res.status(404).json({ message: "Verification document not found." });
    const url = createDocumentDownloadUrl(document);
    return res.json({ url, expiresInSeconds: 60 });
  } catch (error) {
    return next(error);
  }
}

async function reviewProvider(req, res, next) {
  if (!mongoose.isValidObjectId(req.params.applicationId)) {
    return res.status(400).json({ message: "Invalid provider application ID." });
  }
  const { decision, decisionNote = "" } = req.body ?? {};
  if (!["approved", "rejected"].includes(decision)) {
    return res.status(400).json({ message: "Decision must be approved or rejected." });
  }
  if (typeof decisionNote !== "string" || decisionNote.length > 500) {
    return res.status(400).json({ message: "Decision note must be 500 characters or fewer." });
  }

  const session = await mongoose.startSession();
  let application;
  let accountId;
  try {
    await session.withTransaction(async () => {
      application = await ProviderApplication.findById(req.params.applicationId).session(session);
      if (!application || application.status !== "pending") {
        const error = new Error("Pending provider application not found.");
        error.status = 404;
        throw error;
      }
      if (String(application.account) === String(req.user._id)) {
        const error = new Error("Administrators cannot approve or reject their own provider applications.");
        error.status = 403;
        throw error;
      }
      const account = await userModel.findById(application.account).session(session);
      if (!account) {
        const error = new Error("Applicant account no longer exists.");
        error.status = 409;
        throw error;
      }
      accountId = account._id;

      let providerIds = [];
      if (decision === "approved" && application.applicationType === "existing_profile_claim") {
        const provider = await Provider.findOne({ provider_id: application.claimedProviderId }).session(session);
        if (!provider) {
          const error = new Error("The claimed provider profile no longer exists.");
          error.status = 409;
          throw error;
        }
        const otherAccount = await userModel.findOne({
          provider_ids: provider.provider_id,
          _id: { $ne: account._id },
        }).session(session).select("_id");
        if (otherAccount) {
          const error = new Error("The claimed provider profile is already linked to another account.");
          error.status = 409;
          throw error;
        }
        providerIds = [provider.provider_id];
      } else if (decision === "approved") {
        const services = await Service.find({ service_id: { $in: application.serviceIds } }).session(session).lean();
        if (services.length !== application.serviceIds.length) {
          const error = new Error("One or more selected services are no longer available.");
          error.status = 409;
          throw error;
        }
        for (const service of services) {
          const sequence = await nextSequence("applicationProvider", session);
          const providerId = `APP-P-${String(sequence).padStart(6, "0")}`;
          await Provider.create([{
            _id: providerId,
            provider_id: providerId,
            provider_name: application.providerName,
            service_id: service.service_id,
            category: service.category,
            areas_served: application.areasServed.join(", "),
            rating_avg: null,
            years_experience: application.yearsExperience,
            verified: true,
            joined_date: new Date(),
            record_source: "application",
          }], { session });
          providerIds.push(providerId);
        }
      }

      application.status = decision;
      application.reviewedBy = req.user._id;
      application.reviewedAt = new Date();
      application.decisionNote = decisionNote.trim();
      application.providerIds = providerIds;
      await application.save({ session });

      account.providerStatus = decision;
      if (decision === "approved") account.role = "provider";
      if (decision === "approved") account.provider_ids = [...new Set([...(account.provider_ids || []), ...providerIds])];
      else account.provider_ids = [];
      account.phone = application.phone;
      await account.save({ session });
    });

    publishToAdmins("admin:dashboard-refresh", { reason: "provider-application-reviewed" });
    await notifyUser(req, accountId, {
      type: "provider_review",
      title: decision === "approved" ? "Provider application approved" : "Provider application update",
      message: decision === "approved"
        ? "Your application is approved. Your provider profile is available in Sahulat."
        : `Your application was not approved.${decisionNote.trim() ? ` ${decisionNote.trim()}` : ""}`,
    });
    return res.json({ application });
  } catch (error) {
    if (error.status) return res.status(error.status).json({ message: error.message });
    return next(error);
  } finally {
    await session.endSession();
  }
}

export { getOverview, getAnalytics, listAdminBookings, listUsers, listCustomers, listProviders, listPayments, getPendingProviders, getApplicationDocument, reviewProvider };
