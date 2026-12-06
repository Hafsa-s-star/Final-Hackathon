import mongoose from "mongoose";

const customerSchema = new mongoose.Schema({
  _id: { type: String, required: true },
  customer_id: { type: String, required: true, unique: true },
  full_name: { type: String, required: true, trim: true },
  gender: { type: String, default: null },
  email: { type: String, lowercase: true, trim: true, default: null },
  phone: { type: String, trim: true, default: null },
  area: { type: String, trim: true, default: null },
  city: { type: String, trim: true, default: null },
  signup_date: { type: Date, default: null },
  preferred_language: { type: String, default: null },
  record_source: { type: String, enum: ["dataset", "application"], required: true },
}, { timestamps: false, collection: "customers" });

customerSchema.index({ email: 1 }, {
  unique: true,
  partialFilterExpression: { email: { $type: "string" } },
});
export default mongoose.model("Customer", customerSchema);
