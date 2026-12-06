import mongoose from "mongoose";

const idempotencyRecordSchema = new mongoose.Schema({
  account: { type: mongoose.Schema.Types.ObjectId, ref: "user", required: true },
  key: { type: String, required: true, maxlength: 120 },
  requestHash: { type: String, required: true },
  response: { type: mongoose.Schema.Types.Mixed, required: true },
}, { timestamps: true, collection: "idempotency_records" });

idempotencyRecordSchema.index({ account: 1, key: 1 }, { unique: true });
export default mongoose.model("IdempotencyRecord", idempotencyRecordSchema);
