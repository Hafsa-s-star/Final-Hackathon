import mongoose from "mongoose";

const walletSchema = new mongoose.Schema({
  account: { type: mongoose.Schema.Types.ObjectId, ref: "user", required: true, unique: true },
  balance_pkr: { type: Number, min: 0, default: 0, required: true },
}, { timestamps: true, collection: "wallets" });

export default mongoose.model("Wallet", walletSchema);
