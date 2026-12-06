import mongoose from "mongoose";

const userSchema = new mongoose.Schema(
  {
    username: {
      type: String,
      required: true,
      unique: true,
      trim: true,
      minlength: 2,
      maxlength: 30,
    },
    email: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
    },
    password: {
      type: String,
      required: true,
      select: false,
    },
    role: {
      type: String,
      enum: ["customer", "provider", "admin"],
      default: "customer",
      required: true,
    },
    emailVerified: { type: Boolean, default: false, required: true },
    verificationTokenHash: { type: String, select: false, default: null },
    verificationExpiresAt: { type: Date, select: false, default: null },
    customer_id: { type: String, ref: "Customer", default: null },
    provider_ids: { type: [String], ref: "Provider", default: [] },
    phone: { type: String, trim: true, maxlength: 30, default: "" },
    area: { type: String, trim: true, maxlength: 100, default: "" },
    providerStatus: {
      type: String,
      enum: ["not_applied", "pending", "approved", "rejected"],
      default: "not_applied",
    },
  },
  { timestamps: true, collection: "users" },
);

userSchema.index({ customer_id: 1 }, {
  unique: true,
  partialFilterExpression: { customer_id: { $type: "string" } },
});

const userModel = mongoose.model("user", userSchema);
export default userModel;
