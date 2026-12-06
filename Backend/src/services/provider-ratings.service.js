import Review from "../models/review.model.js";

export async function getProviderReviewStats(providerIds) {
  if (!providerIds.length) return new Map();
  const groupedReviews = await Review.aggregate([
    { $lookup: { from: "bookings", localField: "booking_id", foreignField: "booking_id", as: "booking" } },
    { $unwind: "$booking" },
    { $match: { "booking.provider_id": { $in: providerIds } } },
    { $sort: { reviewed_at: -1 } },
    {
      $group: {
        _id: "$booking.provider_id",
        averageRating: { $avg: "$rating" },
        reviewCount: { $sum: 1 },
        recentReviews: {
          $push: {
            review_id: "$review_id",
            rating: "$rating",
            comment: "$comment",
            reviewed_at: "$reviewed_at",
          },
        },
      },
    },
    {
      $project: {
        averageRating: 1,
        reviewCount: 1,
        recentReviews: { $slice: ["$recentReviews", 2] },
      },
    },
  ]);
  return new Map(groupedReviews.map((item) => [item._id, item]));
}

export function withProviderRating(provider, reviewStats) {
  const calculated = reviewStats.get(provider.provider_id);
  return {
    rating_avg: calculated?.reviewCount ? calculated.averageRating : provider.rating_avg,
    rating_count: calculated?.reviewCount || 0,
    rating_source: calculated?.reviewCount ? "reviews" : "imported_provider_snapshot",
    recent_reviews: calculated?.recentReviews || [],
  };
}
