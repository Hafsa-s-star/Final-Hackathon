import mongoose from "mongoose";

const supportPolicySchema = new mongoose.Schema({
  _id: { type: String, required: true },
  source_file: { type: String, required: true },
  content: { type: String, required: true },
  content_sha256: { type: String, required: true },
  loaded_at: { type: Date, required: true },
}, { timestamps: false, collection: "support_policies" });

export default mongoose.model("SupportPolicy", supportPolicySchema);
