import express from "express";
import { getReceipt, getWallet, payForBooking, topUpWallet } from "../controllers/wallet.controller.js";
import { authenticateToken, requireBookingOwnership, requireRole } from "../middlewares/auth.middleware.js";
import Booking from "../models/booking.model.js";

const router = express.Router();
router.use(authenticateToken, requireRole("customer"));
router.get("/", getWallet);
router.post("/top-up", topUpWallet);
router.post("/pay/:bookingId", requireBookingOwnership(Booking), payForBooking);
router.get("/receipt/:receiptNumber", getReceipt);

export default router;
