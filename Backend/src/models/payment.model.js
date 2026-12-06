import mongoose from "mongoose";

const paymentSchema = new mongoose.Schema({
  _id: { type: String, required: true },
  payment_id: { type: String, required: true, unique: true },
  booking_id: { type: String, ref: "Booking", required: true, index: true },
  method: { type: String, required: true, trim: true },
  amount_pkr: { type: Number, required: true, min: 0 },
  paid_at: { type: Date, required: true },
  is_flagged_fraud: { type: Boolean, required: true, default: false },
  record_source: { type: String, enum: ["dataset"], default: "dataset" },
}, { timestamps: false, collection: "payments" });

export default mongoose.model("Payment", paymentSchema);
