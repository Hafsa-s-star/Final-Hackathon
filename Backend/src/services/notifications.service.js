import Notification from "../models/notification.model.js";
import { publishToAccount } from "./event-hub.js";

export async function notifyUser(req, accountId, payload) {
  const notification = await Notification.create({
    account: accountId,
    type: payload.type,
    title: payload.title,
    message: payload.message,
    booking_id: payload.booking_id ?? null,
  });
  publishToAccount(accountId, "notification:new", {
    _id: String(notification._id),
    type: notification.type,
    title: notification.title,
    message: notification.message,
    booking_id: notification.booking_id,
    readAt: notification.readAt,
    createdAt: notification.createdAt,
  });
  return notification;
}

export async function notifyAccounts(req, accountIds, payload) {
  const uniqueAccountIds = [...new Set(accountIds.map(String))];
  return Promise.all(uniqueAccountIds.map((accountId) => notifyUser(req, accountId, payload)));
}
