import mongoose from "mongoose";

const statusHistorySchema = new mongoose.Schema({
  previous_status: { type: String, default: null },
  new_status: { type: String, required: true },
  changed_by: { type: mongoose.Schema.Types.ObjectId, ref: "user", default: null },
  changed_at: { type: Date, required: true },
}, { _id: false });

const supportRequestSchema = new mongoose.Schema({
  _id: { type: String, required: true },
  support_request_id: { type: String, required: true, unique: true },
  customer_name: { type: String, required: true },
  email: { type: String, required: true, index: true },
  booking_id: { type: String, default: null, index: true },
  linked_booking_id: { type: String, ref: "Booking", default: null },
  subject: { type: String, required: true, index: true },
  message: { type: String, required: true },
  request_date: { type: Date, required: true, index: true },
  status: {
    type: String,
    enum: ["Open", "In Progress", "Resolved", "Escalated"],
    default: "Open",
    required: true,
    index: true,
  },
  status_history: { type: [statusHistorySchema], default: [] },
  record_source: { type: String, enum: ["dataset", "application"], required: true },
}, { timestamps: true, collection: "support_requests" });

supportRequestSchema.index({ record_source: 1, request_date: -1 });
export default mongoose.model("SupportRequest", supportRequestSchema);
