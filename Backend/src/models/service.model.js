import mongoose from "mongoose";

const serviceSchema = new mongoose.Schema({
  _id: { type: String, required: true },
  service_id: { type: String, required: true, unique: true },
  category: { type: String, required: true, trim: true },
  service_name: { type: String, required: true, trim: true },
  min_price_pkr: { type: Number, required: true, min: 0 },
  max_price_pkr: { type: Number, required: true, min: 0 },
  record_source: { type: String, enum: ["dataset", "application"], default: "dataset" },
}, { timestamps: false, collection: "services" });

export default mongoose.model("Service", serviceSchema);
