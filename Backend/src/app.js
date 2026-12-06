import cors from "cors";
import cookieParser from "cookie-parser";
import express from "express";
import authRoutes from "./routes/auth.routes.js";
import marketplaceRoutes from "./routes/marketplace.routes.js";
import walletRoutes from "./routes/wallet.routes.js";
import notificationRoutes from "./routes/notification.routes.js";
import adminRoutes from "./routes/admin.routes.js";
import reviewRoutes from "./routes/review.routes.js";
import publicTrackingRoutes from "./routes/public-tracking.routes.js";
import supportRoutes from "./routes/support.routes.js";
import realtimeRoutes from "./routes/realtime.routes.js";
import connectDB from "./db/db.js";

const app = express();
const allowedOrigin = (process.env.FRONTEND_ORIGIN || "http://localhost:5173")
  .trim()
  .replace(/\/+$/, "");

app.use(cors({ origin: allowedOrigin, credentials: true }));
app.use(express.json({ limit: "16kb" }));
app.use(cookieParser());
app.use((req, res, next) => {
  if (["POST", "PUT", "PATCH", "DELETE"].includes(req.method) && req.headers.origin && req.headers.origin !== allowedOrigin) {
    return res.status(403).json({ message: "Request origin is not allowed." });
  }
  return next();
});

app.get("/api/health", (_req, res) => res.json({ status: "ok" }));
if (process.env.VERCEL) {
  app.use(async (_req, _res, next) => {
    try {
      await connectDB();
      return next();
    } catch (error) {
      return next(error);
    }
  });
}
app.use("/api/public", publicTrackingRoutes);
app.use("/api/realtime", realtimeRoutes);
app.use("/api/support", supportRoutes);
app.use("/api/auth", authRoutes);
app.use("/api", marketplaceRoutes);
app.use("/api/wallet", walletRoutes);
app.use("/api/notifications", notificationRoutes);
app.use("/api/admin", adminRoutes);
app.use("/api", reviewRoutes);

app.use("/api", (_req, res) => {
  res.status(404).json({ message: "API endpoint not found." });
});

app.use((error, _req, res, _next) => {
  console.error(error);
  if (error instanceof Error && error.name === "MulterError") {
    return res.status(error.code === "LIMIT_FILE_SIZE" ? 413 : 400)
      .json({ message: error.code === "LIMIT_FILE_SIZE" ? "Each document must be 5 MB or smaller." : error.message });
  }
  if (error.status && error.status < 500) {
    return res.status(error.status).json({ message: error.message });
  }
  if (error.type === "entity.parse.failed") {
    return res.status(400).json({ message: "Request body must be valid JSON." });
  }
  if (error.type === "entity.too.large") {
    return res.status(413).json({ message: "Request body is too large." });
  }
  if (error.name === "ValidationError") {
    return res.status(400).json({ message: "Invalid request data." });
  }
  if (error.message?.startsWith("Only PDF, JPG and PNG")) {
    return res.status(400).json({ message: error.message });
  }
  return res.status(500).json({ message: "Internal server error." });
});

export default app;
