import mongoose from "mongoose";

const reviewSchema = new mongoose.Schema({
  _id: { type: String, required: true },
  review_id: { type: String, required: true, unique: true },
  booking_id: { type: String, ref: "Booking", required: true, unique: true },
  rating: { type: Number, required: true, min: 1, max: 5 },
  comment: { type: String, required: true },
  reviewed_at: { type: Date, required: true },
  record_source: { type: String, enum: ["dataset", "application"], default: "dataset" },
}, { timestamps: false, collection: "reviews" });

reviewSchema.pre("save", function rejectReviewUpdate() {
  if (!this.isNew) throw new Error("Reviews are immutable.");
});
reviewSchema.pre(
  ["updateOne", "updateMany", "replaceOne", "findOneAndUpdate", "findOneAndReplace", "deleteOne", "deleteMany", "findOneAndDelete"],
  function rejectReviewMutation() {
    throw new Error("Reviews are immutable.");
  },
);

export default mongoose.model("Review", reviewSchema);
