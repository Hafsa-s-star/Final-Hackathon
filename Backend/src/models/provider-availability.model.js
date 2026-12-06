import mongoose from "mongoose";

const providerAvailabilitySchema = new mongoose.Schema({
  provider_id: { type: String, ref: "Provider", required: true },
  date: { type: String, required: true, match: /^\d{4}-\d{2}-\d{2}$/ },
  slot: { type: String, required: true, trim: true },
  record_source: { type: String, enum: ["dataset", "application"], default: "dataset" },
}, { timestamps: false, collection: "provider_availability" });

providerAvailabilitySchema.index({ provider_id: 1, date: 1, slot: 1 }, { unique: true });
export default mongoose.model("ProviderAvailability", providerAvailabilitySchema);
