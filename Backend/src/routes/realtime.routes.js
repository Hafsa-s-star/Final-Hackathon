import express from "express";
import { authenticateToken } from "../middlewares/auth.middleware.js";
import { subscribeRealtimeClient } from "../services/event-hub.js";

const router = express.Router();

router.get("/events", authenticateToken, (req, res) => {
  res.status(200).set({
    "Content-Type": "text/event-stream; charset=utf-8",
    "Cache-Control": "no-cache, no-transform",
    Connection: "keep-alive",
    "X-Accel-Buffering": "no",
  });
  res.flushHeaders();
  res.write("retry: 3000\n\n");

  const unsubscribe = subscribeRealtimeClient(req.user, res);
  const heartbeat = setInterval(() => {
    if (!res.destroyed && !res.writableEnded) res.write(": heartbeat\n\n");
  }, 25000);
  heartbeat.unref();

  res.on("close", () => {
    clearInterval(heartbeat);
    unsubscribe();
  });
});

export default router;
