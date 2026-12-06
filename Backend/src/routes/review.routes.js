import express from "express";
import { listProviderReviews, submitBookingReview } from "../controllers/review.controller.js";
import { authenticateToken, requireRole } from "../middlewares/auth.middleware.js";

const router = express.Router();

router.get("/providers/:providerId/reviews", listProviderReviews);
router.post(
  "/bookings/:bookingId/reviews",
  authenticateToken,
  requireRole("customer"),
  submitBookingReview,
);

export default router;
