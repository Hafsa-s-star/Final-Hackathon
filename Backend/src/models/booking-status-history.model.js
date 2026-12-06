import mongoose from "mongoose";

const bookingStatusHistorySchema = new mongoose.Schema({
  booking_id: { type: String, ref: "Booking", required: true, index: true },
  previousStatus: { type: String, default: null },
  newStatus: { type: String, required: true },
  changedBy: { type: mongoose.Schema.Types.ObjectId, ref: "user", required: true },
  changedAt: { type: Date, required: true, default: Date.now },
}, { timestamps: false, collection: "booking_status_history" });

bookingStatusHistorySchema.index({ booking_id: 1, changedAt: 1 });
bookingStatusHistorySchema.pre("save", function rejectHistoryUpdate() {
  if (!this.isNew) throw new Error("Booking status history is immutable.");
});
bookingStatusHistorySchema.pre(
  ["updateOne", "updateMany", "replaceOne", "findOneAndUpdate", "findOneAndReplace", "deleteOne", "deleteMany", "findOneAndDelete"],
  function rejectHistoryMutation() {
    throw new Error("Booking status history is immutable.");
  },
);
export default mongoose.model("BookingStatusHistory", bookingStatusHistorySchema);
