import mongoose from "mongoose";
import Booking from "../models/booking.model.js";
import Provider from "../models/provider.model.js";
import Review from "../models/review.model.js";
import userModel from "../models/users.model.js";
import { notifyAccounts } from "../services/notifications.service.js";
import { publishToAccount, publishToAdmins } from "../services/event-hub.js";
import { getProviderReviewStats, withProviderRating } from "../services/provider-ratings.service.js";
import { nextSequence } from "../utils/next-sequence.js";
import { pageMetadata, parsePagination } from "../utils/booking-query.js";

async function listProviderReviews(req, res, next) {
  try {
    const pagination = parsePagination(req.query);
    if (!pagination) return res.status(400).json({ message: "Page and limit must be positive whole numbers." });
    const providerExists = await Provider.exists({ provider_id: req.params.providerId });
    if (!providerExists) return res.status(404).json({ message: "Provider profile not found." });
    const [result = { metadata: [], reviews: [] }] = await Review.aggregate([
      { $lookup: { from: "bookings", localField: "booking_id", foreignField: "booking_id", as: "booking" } },
      { $unwind: "$booking" },
      { $match: { "booking.provider_id": req.params.providerId } },
      { $sort: { reviewed_at: -1, review_id: 1 } },
      {
        $facet: {
          metadata: [{ $count: "total" }],
          reviews: [
            { $skip: pagination.skip },
            { $limit: pagination.limit },
            { $lookup: { from: "services", localField: "booking.service_id", foreignField: "service_id", as: "service" } },
            { $unwind: { path: "$service", preserveNullAndEmptyArrays: true } },
            {
              $project: {
                _id: 0,
                review_id: 1,
                rating: 1,
                comment: 1,
                reviewed_at: 1,
                record_source: 1,
                service_name: "$service.service_name",
              },
            },
          ],
        },
      },
    ]);
    const total = result.metadata[0]?.total || 0;
    return res.json({
      reviews: result.reviews,
      pagination: pageMetadata(total, pagination.page, pagination.limit),
    });
  } catch (error) {
    return next(error);
  }
}

async function submitBookingReview(req, res, next) {
  const rating = Number(req.body?.rating);
  const comment = typeof req.body?.comment === "string" ? req.body.comment.trim() : "";
  if (!Number.isInteger(rating) || rating < 1 || rating > 5) {
    return res.status(400).json({ message: "Rating must be a whole number from 1 to 5." });
  }
  if (comment.length < 3 || comment.length > 1200) {
    return res.status(400).json({ message: "Review comments must be 3 to 1200 characters." });
  }
  if (!req.user.customer_id) {
    return res.status(409).json({ message: "Your customer profile is not linked." });
  }

  const session = await mongoose.startSession();
  let review;
  let booking;
  try {
    await session.withTransaction(async () => {
      booking = await Booking.findOne({ booking_id: req.params.bookingId }).session(session);
      if (!booking || booking.customer_id !== req.user.customer_id) {
        const error = new Error("Completed booking not found for this customer.");
        error.status = 404;
        throw error;
      }
      if (booking.status !== "Completed") {
        const error = new Error("You can review a booking only after it is completed.");
        error.status = 409;
        throw error;
      }
      if (await Review.exists({ booking_id: booking.booking_id }).session(session)) {
        const error = new Error("This booking already has a review.");
        error.status = 409;
        throw error;
      }
      const sequence = await nextSequence("applicationReview", session);
      const reviewId = `APP-R-${String(sequence).padStart(6, "0")}`;
      [review] = await Review.create([{
        _id: reviewId,
        review_id: reviewId,
        booking_id: booking.booking_id,
        rating,
        comment,
        reviewed_at: new Date(),
        record_source: "application",
      }], { session });
    });

    const [providerAccounts, provider] = await Promise.all([
      userModel.find({ provider_ids: booking.provider_id }).select("_id").lean(),
      Provider.findOne({ provider_id: booking.provider_id }).lean(),
    ]);
    await notifyAccounts(req, providerAccounts.map((account) => account._id), {
      type: "review_received",
      title: "New customer review",
      message: `A completed ${booking.booking_id} booking received a ${rating}-star review.`,
      booking_id: booking.booking_id,
    });
    for (const account of providerAccounts) {
      publishToAccount(account._id, "reviews:updated", {
        provider_id: booking.provider_id,
        review_id: review.review_id,
        rating,
      });
    }
    publishToAdmins("admin:dashboard-refresh", { reason: "review-created" });
    const ratingStats = await getProviderReviewStats([booking.provider_id]);
    return res.status(201).json({
      review,
      providerRating: provider ? withProviderRating(provider, ratingStats) : null,
    });
  } catch (error) {
    if (error.code === 11000) return res.status(409).json({ message: "This booking already has a review." });
    if (error.status) return res.status(error.status).json({ message: error.message });
    return next(error);
  } finally {
    await session.endSession();
  }
}

export { listProviderReviews, submitBookingReview };
