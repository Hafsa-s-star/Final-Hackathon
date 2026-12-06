import mongoose from "mongoose";
import { randomBytes } from "node:crypto";
import Booking from "../models/booking.model.js";
import PaymentTransaction from "../models/payment-transaction.model.js";
import Wallet from "../models/wallet.model.js";
import { nextSequence } from "../utils/next-sequence.js";
import { notifyUser } from "../services/notifications.service.js";
import { publishToAdmins } from "../services/event-hub.js";
import { createPublicTrackingUrl } from "../utils/public-tracking.js";

function getIdempotencyKey(req) {
  const key = req.get("Idempotency-Key")?.trim();
  return key && /^[A-Za-z0-9._:-]{1,120}$/.test(key) ? key : null;
}

function replayMatches(transaction, { type, amount, bookingId }) {
  return transaction.type === type
    && transaction.amount_pkr === amount
    && (transaction.booking_id || null) === (bookingId || null);
}

async function findExisting(accountId, key, expected) {
  const transaction = await PaymentTransaction.findOne({ account: accountId, idempotencyKey: key }).lean();
  if (!transaction) return null;
  if (!replayMatches(transaction, expected)) {
    const error = new Error("This idempotency key was already used for a different request.");
    error.status = 409;
    throw error;
  }
  return transaction;
}

async function getWallet(req, res, next) {
  try {
    const wallet = await Wallet.findOneAndUpdate(
      { account: req.user._id },
      { $setOnInsert: { account: req.user._id, balance_pkr: 0 } },
      { upsert: true, new: true, setDefaultsOnInsert: true },
    );
    const transactions = await PaymentTransaction.find({ account: req.user._id })
      .sort({ createdAt: -1 }).limit(50).lean();
    return res.json({ balance: wallet.balance_pkr, transactions });
  } catch (error) {
    return next(error);
  }
}

async function topUpWallet(req, res, next) {
  const amount = Number(req.body?.amount_pkr ?? req.body?.amount);
  const idempotencyKey = getIdempotencyKey(req);
  if (!idempotencyKey) return res.status(400).json({ message: "Provide a valid Idempotency-Key header." });
  if (!Number.isSafeInteger(amount) || amount < 100 || amount > 100000) {
    return res.status(400).json({ message: "Top-up must be an amount from PKR 100 to PKR 100,000." });
  }
  const expected = { type: "wallet_top_up", amount, bookingId: null };
  try {
    const existing = await findExisting(req.user._id, idempotencyKey, expected);
    if (existing) {
      const wallet = await Wallet.findOne({ account: req.user._id }).lean();
      return res.json({ balance: wallet?.balance_pkr || 0, transaction: existing, replayed: true });
    }
  } catch (error) {
    return res.status(error.status).json({ message: error.message });
  }

  const session = await mongoose.startSession();
  let transaction;
  let wallet;
  try {
    await session.withTransaction(async () => {
      wallet = await Wallet.findOneAndUpdate(
        { account: req.user._id },
        { $inc: { balance_pkr: amount }, $setOnInsert: { account: req.user._id } },
        { upsert: true, new: true, setDefaultsOnInsert: true, session },
      );
      [transaction] = await PaymentTransaction.create([{
        account: req.user._id,
        type: "wallet_top_up",
        amount_pkr: amount,
        idempotencyKey,
      }], { session });
    });
    return res.status(201).json({ balance: wallet.balance_pkr, transaction });
  } catch (error) {
    if (error.code === 11000) {
      try {
        const existing = await findExisting(req.user._id, idempotencyKey, expected);
        const currentWallet = await Wallet.findOne({ account: req.user._id }).lean();
        return res.json({ balance: currentWallet?.balance_pkr || 0, transaction: existing, replayed: true });
      } catch (duplicateError) {
        return res.status(duplicateError.status || 409).json({ message: duplicateError.message });
      }
    }
    return next(error);
  } finally {
    await session.endSession();
  }
}

async function payForBooking(req, res, next) {
  const idempotencyKey = getIdempotencyKey(req);
  if (!idempotencyKey) return res.status(400).json({ message: "Provide a valid Idempotency-Key header." });
  const bookingId = req.params.bookingId;
  const booking = await Booking.findOne({ booking_id: bookingId, customer_id: req.user.customer_id })
    .select("+public_tracking_token");
  if (!booking) return res.status(404).json({ message: "Booking not found or you do not own it." });
  if (booking.record_source !== "application") return res.status(409).json({ message: "Imported historical bookings cannot be paid through the Sahulat Wallet." });
  if (booking.status === "Cancelled") return res.status(409).json({ message: "Cancelled bookings cannot be paid." });
  if (!booking.quote_confirmed_at || booking.quote_confirmed_by?.toString() !== req.user._id.toString()) {
    return res.status(409).json({ message: "Confirm the provider's quote before paying." });
  }
  if (!Number.isSafeInteger(booking.quoted_price_pkr) || booking.quoted_price_pkr < 0) {
    return res.status(409).json({ message: "This booking does not have a payable quote." });
  }
  const expected = {
    type: "booking_payment",
    amount: booking.quoted_price_pkr,
    bookingId,
  };
  try {
    const existing = await findExisting(req.user._id, idempotencyKey, expected);
    if (existing) {
      return res.json({
        transaction: existing,
        receiptNumber: existing.receiptNumber,
        publicTrackingUrl: createPublicTrackingUrl(booking.public_tracking_token),
        replayed: true,
      });
    }
  } catch (error) {
    return res.status(error.status).json({ message: error.message });
  }

  const session = await mongoose.startSession();
  let transaction;
  try {
    await session.withTransaction(async () => {
      const currentBooking = await Booking.findOne({
        booking_id: bookingId,
        customer_id: req.user.customer_id,
        record_source: "application",
        status: { $ne: "Cancelled" },
        quote_confirmed_at: { $ne: null },
        quote_confirmed_by: req.user._id,
        quoted_price_pkr: expected.amount,
      }).select("+public_tracking_token").session(session);
      if (!currentBooking) {
        const error = new Error("The confirmed booking quote changed or is no longer payable.");
        error.status = 409;
        throw error;
      }
      if (currentBooking.payment_status === "paid") {
        const error = new Error("This booking has already been paid.");
        error.status = 409;
        throw error;
      }
      const wallet = await Wallet.findOneAndUpdate(
        { account: req.user._id, balance_pkr: { $gte: expected.amount } },
        { $inc: { balance_pkr: -expected.amount } },
        { new: true, session },
      );
      if (!wallet) {
        const error = new Error("Your Sahulat Wallet does not have enough balance.");
        error.status = 402;
        throw error;
      }
      currentBooking.payment_status = "paid";
      if (!currentBooking.public_tracking_token) {
        currentBooking.public_tracking_token = randomBytes(32).toString("base64url");
      }
      booking.public_tracking_token = currentBooking.public_tracking_token;
      await currentBooking.save({ session });
      const sequence = await nextSequence("receipt", session);
      const receiptNumber = `SH-R-${new Date().getFullYear()}-${String(sequence).padStart(6, "0")}`;
      [transaction] = await PaymentTransaction.create([{
        account: req.user._id,
        booking_id: bookingId,
        type: "booking_payment",
        amount_pkr: expected.amount,
        idempotencyKey,
        receiptNumber,
      }], { session });
    });
    publishToAdmins("admin:dashboard-refresh", { reason: "booking-payment-recorded" });
    await notifyUser(req, req.user._id, {
      type: "payment_receipt",
      title: "Payment received",
      message: `Payment complete. Your receipt is ${transaction.receiptNumber}.`,
      booking_id: bookingId,
    });
    const wallet = await Wallet.findOne({ account: req.user._id }).select("balance_pkr").lean();
    return res.status(201).json({
      transaction,
      receiptNumber: transaction.receiptNumber,
      publicTrackingUrl: createPublicTrackingUrl(booking.public_tracking_token),
      balance: wallet?.balance_pkr ?? 0,
    });
  } catch (error) {
    if (error.code === 11000) {
      try {
        const existing = await findExisting(req.user._id, idempotencyKey, expected);
        if (existing) {
          return res.json({
            transaction: existing,
            receiptNumber: existing.receiptNumber,
            publicTrackingUrl: createPublicTrackingUrl(booking.public_tracking_token),
            replayed: true,
          });
        }
        const alreadyPaid = await PaymentTransaction.findOne({ booking_id: bookingId, type: "booking_payment" }).lean();
        if (alreadyPaid) return res.status(409).json({ message: "This booking has already been paid." });
        return res.status(409).json({ message: "This payment request conflicted with another transaction." });
      } catch (duplicateError) {
        return res.status(duplicateError.status || 409).json({ message: duplicateError.message });
      }
    }
    if (error.status) return res.status(error.status).json({ message: error.message });
    return next(error);
  } finally {
    await session.endSession();
  }
}

async function getReceipt(req, res, next) {
  try {
    const transaction = await PaymentTransaction.findOne({
      account: req.user._id,
      receiptNumber: req.params.receiptNumber,
      type: "booking_payment",
    }).lean();
    if (!transaction) return res.status(404).json({ message: "Receipt not found for this account." });
    const booking = await Booking.findOne({
      booking_id: transaction.booking_id,
      customer_id: req.user.customer_id,
      record_source: "application",
    }).select("+public_tracking_token").lean();
    if (!booking?.public_tracking_token) return res.status(404).json({ message: "Receipt not found for this account." });
    return res.json({
      receipt: transaction,
      publicTrackingUrl: createPublicTrackingUrl(booking.public_tracking_token),
    });
  } catch (error) {
    return next(error);
  }
}

export { getWallet, topUpWallet, payForBooking, getReceipt };
