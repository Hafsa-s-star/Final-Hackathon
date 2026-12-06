import express from "express";
import { getAnalytics, getApplicationDocument, getOverview, getPendingProviders, listAdminBookings, listCustomers, listPayments, listProviders, listUsers, reviewProvider } from "../controllers/admin.controller.js";
import { authenticateToken, requireRole } from "../middlewares/auth.middleware.js";
import { listSupportRequests, updateSupportRequestStatus } from "../controllers/admin-support.controller.js";
import { downloadDataQualityCsv, getDataQualityReport } from "../controllers/admin-data-quality.controller.js";
import { exportAdminReport } from "../controllers/admin-report-export.controller.js";

const router = express.Router();
router.use(authenticateToken, requireRole("admin"));
router.get("/overview", getOverview);
router.get("/analytics", getAnalytics);
router.get("/bookings", listAdminBookings);
router.get("/users", listUsers);
router.get("/customers", listCustomers);
router.get("/providers", listProviders);
router.get("/payments", listPayments);
router.get("/data-quality/report", getDataQualityReport);
router.get("/data-quality/download/:dataset/:kind", downloadDataQualityCsv);
router.get("/support/requests", listSupportRequests);
router.patch("/support/requests/:supportRequestId/status", updateSupportRequestStatus);
router.get("/export", exportAdminReport);
router.get("/applications/pending", getPendingProviders);
router.get("/applications/:applicationId/documents/:documentIndex", getApplicationDocument);
router.patch("/applications/:applicationId/review", reviewProvider);

export default router;
