import "dotenv/config";
import bcrypt from "bcryptjs";
import mongoose from "mongoose";
import connectDB from "../src/db/db.js";
import userModel from "../src/models/users.model.js";

const adminUsername = "sahulat";
const adminEmail = "sahulat@gmail.com";

async function seedAdmin() {
  const password = process.env.ADMIN_SEED_PASSWORD;
  if (typeof password !== "string" || password.length < 8 || password.length > 128 || password.toLowerCase() === "sahulat") {
    throw new Error("Set ADMIN_SEED_PASSWORD to an 8–128 character password (and not 'sahulat') before seeding.");
  }

  await connectDB();
  try {
    const existing = await userModel.findOne({
      $or: [{ username: adminUsername }, { email: adminEmail }],
    }).select("_id username email role");
    if (existing) {
      if (existing.username !== adminUsername || existing.email !== adminEmail || existing.role !== "admin") {
        throw new Error("The requested admin username or email is already assigned to another account.");
      }
      console.log("Admin account already exists; no account or password changes were made.");
      return;
    }

    await userModel.create({
      username: adminUsername,
      email: adminEmail,
      password: await bcrypt.hash(password, 12),
      role: "admin",
      emailVerified: true,
    });
    console.log("Created the Sahulat admin account. Password was read from ADMIN_SEED_PASSWORD and was not logged.");
  } finally {
    await mongoose.disconnect();
  }
}

seedAdmin().catch((error) => {
  console.error("Could not seed admin account:", error.message);
  process.exitCode = 1;
});
