import mongoose from "mongoose";

const bookingSchema = new mongoose.Schema({
  _id: { type: String, required: true },
  booking_id: { type: String, required: true, unique: true },
  customer_id: { type: String, ref: "Customer", required: true, index: true },
  provider_id: { type: String, ref: "Provider", required: true, index: true },
  service_id: { type: String, ref: "Service", required: true },
  area: { type: String, required: true, trim: true },
  booked_at: { type: Date, required: true },
  scheduled_for: { type: Date, required: true },
  status: {
    type: String,
    enum: ["Pending", "Requested", "Accepted", "On the way", "In Progress", "Completed", "Cancelled", "No-show"],
    required: true,
    index: true,
  },
  quoted_price_pkr: { type: Number, min: 0, default: null },
  channel: { type: String, required: true, trim: true },
  service_address: { type: String, trim: true, maxlength: 300, default: null },
  notes: { type: String, trim: true, maxlength: 1000, default: null },
  quote_confirmed_at: { type: Date, default: null },
  quote_confirmed_by: { type: mongoose.Schema.Types.ObjectId, ref: "user", default: null },
  payment_status: { type: String, enum: ["unpaid", "paid"], default: "unpaid" },
  slot_reserved: { type: Boolean, default: false },
  public_tracking_token: { type: String, default: null, select: false },
  record_source: { type: String, enum: ["dataset", "application"], required: true },
}, { timestamps: false, collection: "bookings" });

bookingSchema.index({ customer_id: 1, booked_at: -1 });
bookingSchema.index({ provider_id: 1, booked_at: -1 });
bookingSchema.index(
  { provider_id: 1, scheduled_for: 1 },
  { unique: true, partialFilterExpression: { slot_reserved: true } },
);
bookingSchema.index(
  { public_tracking_token: 1 },
  { unique: true, partialFilterExpression: { public_tracking_token: { $type: "string" } } },
);
export default mongoose.model("Booking", bookingSchema);
