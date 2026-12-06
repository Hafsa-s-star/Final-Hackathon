import express from "express";
import { answerSupportQuestion, getSupportPolicies } from "../controllers/support.controller.js";
import { authenticateToken, requireRole } from "../middlewares/auth.middleware.js";

const router = express.Router();

router.get("/policies", getSupportPolicies);
router.post("/assistant", authenticateToken, requireRole("customer"), answerSupportQuestion);

export default router;
