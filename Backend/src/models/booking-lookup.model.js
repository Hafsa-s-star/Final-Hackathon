import mongoose from "mongoose";

const bookingLookupSchema = new mongoose.Schema({
  _id: { type: String, required: true },
  booking_id: { type: String, required: true, unique: true },
  customer_id: { type: String, ref: "Customer", required: true },
  provider_id: { type: String, ref: "Provider", required: true },
  service_id: { type: String, ref: "Service", required: true },
  area: { type: String, required: true },
  booked_at: { type: Date, required: true },
  scheduled_for: { type: Date, required: true },
  status: { type: String, required: true },
  quoted_price_pkr: { type: Number, required: true },
  channel: { type: String, required: true },
  service_name: { type: String, required: true },
  refund_eligible: { type: String, enum: ["Yes", "No"], required: true },
  record_source: { type: String, enum: ["dataset"], required: true },
}, { timestamps: false, collection: "booking_lookups" });

bookingLookupSchema.index({ customer_id: 1, booking_id: 1 });
export default mongoose.model("BookingLookup", bookingLookupSchema);
