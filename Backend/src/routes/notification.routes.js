import express from "express";
import { listNotifications, markAllRead, markRead } from "../controllers/notification.controller.js";
import { authenticateToken } from "../middlewares/auth.middleware.js";

const router = express.Router();
router.use(authenticateToken);
router.get("/", listNotifications);
router.patch("/read-all", markAllRead);
router.patch("/:notificationId/read", markRead);

export default router;
