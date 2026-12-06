import mongoose from "mongoose";
import Notification from "../models/notification.model.js";
import { publishToAccount } from "../services/event-hub.js";
import { pageMetadata, parsePagination } from "../utils/booking-query.js";

async function listNotifications(req, res, next) {
  try {
    const pagination = parsePagination(req.query, 20);
    if (!pagination) return res.status(400).json({ message: "Page and limit must be positive whole numbers." });
    const filter = { account: req.user._id };
    if (req.query.unreadOnly === "true") filter.readAt = null;
    else if (req.query.unreadOnly !== undefined && req.query.unreadOnly !== "false") {
      return res.status(400).json({ message: "unreadOnly must be true or false." });
    }
    const [notifications, total, unreadCount] = await Promise.all([
      Notification.find(filter).sort({ createdAt: -1, _id: -1 }).skip(pagination.skip).limit(pagination.limit).lean(),
      Notification.countDocuments(filter),
      Notification.countDocuments({ account: req.user._id, readAt: null }),
    ]);
    return res.json({
      notifications,
      unreadCount,
      pagination: pageMetadata(total, pagination.page, pagination.limit),
    });
  } catch (error) {
    return next(error);
  }
}

async function markRead(req, res, next) {
  try {
    if (!mongoose.isValidObjectId(req.params.notificationId)) {
      return res.status(400).json({ message: "Invalid notification ID." });
    }
    const notification = await Notification.findOneAndUpdate(
      { _id: req.params.notificationId, account: req.user._id, readAt: null },
      { $set: { readAt: new Date() } },
      { new: true },
    );
    if (!notification) {
      const existing = await Notification.findOne({ _id: req.params.notificationId, account: req.user._id });
      if (!existing) return res.status(404).json({ message: "Notification not found." });
      return res.json({ notification: existing });
    }
    publishToAccount(req.user._id, "notification:read", {
      notificationId: String(notification._id),
      readAt: notification.readAt,
    });
    return res.json({ notification });
  } catch (error) {
    return next(error);
  }
}

async function markAllRead(req, res, next) {
  try {
    const readAt = new Date();
    const result = await Notification.updateMany(
      { account: req.user._id, readAt: null },
      { $set: { readAt } },
    );
    if (result.modifiedCount) {
      publishToAccount(req.user._id, "notification:read-all", {
        readAt,
        markedReadCount: result.modifiedCount,
      });
    }
    return res.json({ markedReadCount: result.modifiedCount, readAt });
  } catch (error) {
    return next(error);
  }
}

export { listNotifications, markRead, markAllRead };
