import express from "express";
import { getPublicBookingTracking } from "../controllers/public-tracking.controller.js";

const router = express.Router();

router.get("/tracking/:token", getPublicBookingTracking);

export default router;
