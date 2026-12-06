import mongoose from "mongoose";

const notificationSchema = new mongoose.Schema({
  account: { type: mongoose.Schema.Types.ObjectId, ref: "user", required: true, index: true },
  type: { type: String, required: true },
  title: { type: String, required: true, maxlength: 120 },
  message: { type: String, required: true, maxlength: 500 },
  booking_id: { type: String, ref: "Booking", default: null },
  readAt: { type: Date, default: null },
}, { timestamps: true, collection: "notifications" });

notificationSchema.index({ account: 1, createdAt: -1 });
export default mongoose.model("Notification", notificationSchema);
