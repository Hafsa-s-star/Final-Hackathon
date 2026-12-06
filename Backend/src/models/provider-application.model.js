import mongoose from "mongoose";

const providerApplicationSchema = new mongoose.Schema({
  account: { type: mongoose.Schema.Types.ObjectId, ref: "user", required: true, unique: true },
  applicationType: { type: String, enum: ["new_provider", "existing_profile_claim"], required: true },
  claimedProviderId: { type: String, ref: "Provider", default: null },
  providerName: { type: String, required: true, trim: true, maxlength: 120 },
  serviceIds: [{ type: String, ref: "Service", required: true }],
  areasServed: [{ type: String, required: true, trim: true }],
  yearsExperience: { type: Number, required: true, min: 0, max: 60 },
  phone: { type: String, required: true, trim: true, maxlength: 30 },
  documents: [{
    fileId: { type: String, default: null },
    filePath: { type: String, default: null },
    publicId: { type: String, default: null },
    name: { type: String, required: true },
    resourceType: { type: String, enum: ["image", "raw"], default: "image" },
    format: { type: String, default: "bin" },
  }],
  status: { type: String, enum: ["pending", "approved", "rejected"], default: "pending", index: true },
  submittedAt: { type: Date, default: Date.now, required: true },
  reviewedBy: { type: mongoose.Schema.Types.ObjectId, ref: "user", default: null },
  reviewedAt: { type: Date, default: null },
  decisionNote: { type: String, trim: true, maxlength: 500, default: "" },
  providerIds: [{ type: String, ref: "Provider" }],
}, { timestamps: true, collection: "provider_applications" });

export default mongoose.model("ProviderApplication", providerApplicationSchema);
