import express from "express";
import {
  applyAsProvider,
  createBooking,
  getCatalog,
  getProviderAvailability,
  getProviderSummary,
  getProviders,
  listMyBookings,
  setBookingQuote,
  confirmBookingQuote,
  updateAvailability,
  updateBookingStatus,
} from "../controllers/marketplace.controller.js";
import Booking from "../models/booking.model.js";
import {
  authenticateToken,
  requireApprovedProvider,
  requireBookingOwnership,
  requireProviderOwnership,
  requireRole,
} from "../middlewares/auth.middleware.js";
import upload from "../middlewares/upload.middleware.js";

const router = express.Router();

router.get("/services", getCatalog);
router.get("/providers", getProviders);
router.get("/providers/:providerId/availability", getProviderAvailability);
router.post("/provider/application", authenticateToken, upload.array("documents", 2), applyAsProvider);
router.put("/provider/:providerId/availability", authenticateToken, requireRole("provider"), requireApprovedProvider, requireProviderOwnership, updateAvailability);
router.get("/provider/summary", authenticateToken, requireRole("provider"), requireApprovedProvider, getProviderSummary);
router.get("/bookings", authenticateToken, requireRole("customer", "provider"), listMyBookings);
router.post("/bookings", authenticateToken, requireRole("customer"), createBooking);
router.patch("/bookings/:bookingId/status", authenticateToken, requireRole("customer", "provider", "admin"), requireBookingOwnership(Booking), updateBookingStatus);
router.patch("/bookings/:bookingId/quote", authenticateToken, requireRole("provider"), requireApprovedProvider, requireBookingOwnership(Booking), setBookingQuote);
router.post("/bookings/:bookingId/quote/confirm", authenticateToken, requireRole("customer"), requireBookingOwnership(Booking), confirmBookingQuote);

export default router;
