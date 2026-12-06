import mongoose from "mongoose";

const paymentTransactionSchema = new mongoose.Schema({
  account: { type: mongoose.Schema.Types.ObjectId, ref: "user", required: true, index: true },
  booking_id: { type: String, ref: "Booking", default: null },
  type: { type: String, enum: ["wallet_top_up", "booking_payment"], required: true },
  amount_pkr: { type: Number, required: true, min: 1 },
  idempotencyKey: { type: String, required: true, maxlength: 120 },
  receiptNumber: { type: String, default: null },
}, { timestamps: true, collection: "payment_transactions" });

paymentTransactionSchema.index({ account: 1, idempotencyKey: 1 }, { unique: true });
paymentTransactionSchema.index(
  { booking_id: 1, type: 1 },
  { unique: true, partialFilterExpression: { type: "booking_payment", booking_id: { $type: "string" } } },
);
export default mongoose.model("PaymentTransaction", paymentTransactionSchema);
