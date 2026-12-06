import mongoose from "mongoose";

const providerSchema = new mongoose.Schema({
  _id: { type: String, required: true },
  provider_id: { type: String, required: true, unique: true },
  provider_name: { type: String, required: true, trim: true },
  service_id: { type: String, ref: "Service", required: true },
  category: { type: String, required: true, trim: true },
  areas_served: { type: String, required: true, trim: true },
  rating_avg: { type: Number, min: 0, max: 5, default: null },
  years_experience: { type: Number, min: 0, required: true },
  verified: { type: Boolean, required: true, default: false },
  joined_date: { type: Date, default: null },
  record_source: { type: String, enum: ["dataset", "application"], required: true },
}, { timestamps: false, collection: "providers" });

providerSchema.index({ category: 1, areas_served: 1, verified: 1 });
export default mongoose.model("Provider", providerSchema);
