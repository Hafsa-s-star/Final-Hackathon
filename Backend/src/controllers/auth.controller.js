import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import userModel from "../models/users.model.js";
import Customer from "../models/customer.model.js";
import { getJwtSecret } from "../middlewares/auth.middleware.js";
import { nextSequence } from "../utils/next-sequence.js";
import { sendVerificationEmail } from "../services/email.service.js";

const cookieOptions = {
  httpOnly: true,
  sameSite: process.env.NODE_ENV === "production" ? "none" : "lax",
  secure: process.env.NODE_ENV === "production",
  maxAge: 7 * 24 * 60 * 60 * 1000,
};

function publicUser(user) {
  return {
    _id: user._id,
    username: user.username,
    email: user.email,
    role: user.role,
    customer_id: user.customer_id,
    provider_ids: user.provider_ids,
    providerStatus: user.providerStatus,
    phone: user.phone,
    area: user.area,
    createdAt: user.createdAt,
  };
}

function createToken(user) {
  return jwt.sign({ id: user._id }, getJwtSecret(), { expiresIn: "7d" });
}

function createVerificationToken() {
  const token = randomBytes(32).toString("hex");
  return {
    token,
    tokenHash: createHash("sha256").update(token).digest("hex"),
    expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
  };
}

function verificationUrl(token) {
  const appUrl = process.env.PUBLIC_APP_URL || process.env.FRONTEND_ORIGIN || "http://localhost:5173";
  const url = new URL("/", appUrl);
  url.searchParams.set("verifyToken", token);
  return url.toString();
}

function inviteCodeIsValid(provided) {
  const expected = process.env.ADMIN_INVITE_CODE;
  if (typeof provided !== "string" || !expected) return false;
  const providedBuffer = Buffer.from(provided);
  const expectedBuffer = Buffer.from(expected);
  return providedBuffer.length === expectedBuffer.length && timingSafeEqual(providedBuffer, expectedBuffer);
}

async function linkCustomerProfile(user) {
  let profile = await Customer.findOne({ email: user.email });
  if (profile) {
    const linkedAccount = await userModel.findOne({
      customer_id: profile.customer_id,
      _id: { $ne: user._id },
    }).select("_id");
    if (linkedAccount) {
      const error = new Error("This customer profile is already linked to another account.");
      error.status = 409;
      throw error;
    }
  } else {
    const sequence = await nextSequence("applicationCustomer");
    const customerId = `APP-C-${String(sequence).padStart(6, "0")}`;
    profile = await Customer.create({
      _id: customerId,
      customer_id: customerId,
      full_name: user.username,
      email: user.email,
      signup_date: new Date(),
      preferred_language: "en",
      record_source: "application",
    });
  }
  user.customer_id = profile.customer_id;
  await user.save();
}

async function registerUser(req, res, next) {
  try {
    const body = req.body ?? {};
    const username = typeof body.username === "string" ? body.username.trim() : "";
    const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
    const password = body.password;
    const role = body.role;

    if (!username || username.length < 2 || username.length > 30) {
      return res.status(400).json({ message: "Username must be 2–30 characters." });
    }
    if (!email || email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return res.status(400).json({ message: "Enter a valid email address." });
    }
    if (typeof password !== "string" || password.length < 8 || password.length > 128) {
      return res.status(400).json({ message: "Password must be 8–128 characters." });
    }
    if (!["customer", "provider", "admin"].includes(role)) {
      return res.status(400).json({ message: "Choose customer, provider, or invite-only admin registration." });
    }
    if (role === "admin" && !inviteCodeIsValid(body.inviteCode)) {
      return res.status(403).json({ message: "A valid admin invite code is required." });
    }

    const verification = createVerificationToken();
    const user = await userModel.create({
      username,
      email,
      password: await bcrypt.hash(password, 12),
      role,
      emailVerified: false,
      verificationTokenHash: verification.tokenHash,
      verificationExpiresAt: verification.expiresAt,
      providerStatus: "not_applied",
    });
    if (user.role === "customer") {
      try {
        await linkCustomerProfile(user);
      } catch (linkError) {
        await userModel.deleteOne({ _id: user._id });
        throw linkError;
      }
    }
    const link = verificationUrl(verification.token);
    const sent = await sendVerificationEmail(email, link);
    return res.status(201).json({
      message: sent
        ? "Account created. Check your email and open the verification link before signing in."
        : "Account created. Open the development verification link before signing in.",
      ...(sent || process.env.NODE_ENV === "production" ? {} : { verificationUrl: link }),
    });
  } catch (error) {
    if (error.code === 11000) {
      return res.status(409).json({ message: "That username or email is already in use." });
    }
    if (error.status) {
      return res.status(error.status).json({ message: error.message });
    }
    return next(error);
  }
}

async function loginUser(req, res, next) {
  try {
    const body = req.body ?? {};
    const identifier = typeof body.identifier === "string" ? body.identifier.trim() : "";
    const password = body.password;
    if (!identifier || typeof password !== "string" || password.length > 128) {
      return res.status(400).json({ message: "Enter your username or email and password." });
    }

    const escaped = identifier.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const user = await userModel.findOne({
      $or: [
        { username: new RegExp(`^${escaped}$`, "i") },
        { email: identifier.toLowerCase() },
      ],
    }).select("+password");
    if (!user || !(await bcrypt.compare(password, user.password))) {
      return res.status(401).json({ message: "Incorrect username/email or password." });
    }
    if (!user.emailVerified) {
      return res.status(403).json({ message: "Verify your email address before signing in. You can request a new verification link." });
    }
    if (user.role === "customer" && !user.customer_id) {
      await linkCustomerProfile(user);
    }
    res.cookie("token", createToken(user), cookieOptions);
    return res.json({ user: publicUser(user) });
  } catch (error) {
    if (error.status) {
      return res.status(error.status).json({ message: error.message });
    }
    return next(error);
  }
}

async function verifyEmail(req, res, next) {
  try {
    const token = typeof req.query.token === "string" ? req.query.token : "";
    if (!/^[a-f0-9]{64}$/i.test(token)) {
      return res.status(400).json({ message: "This verification link is invalid or has expired." });
    }
    const tokenHash = createHash("sha256").update(token).digest("hex");
    const user = await userModel.findOne({
      verificationTokenHash: tokenHash,
      verificationExpiresAt: { $gt: new Date() },
      emailVerified: false,
    }).select("+verificationTokenHash +verificationExpiresAt");
    if (!user) {
      return res.status(400).json({ message: "This verification link is invalid or has expired." });
    }

    user.emailVerified = true;
    user.verificationTokenHash = null;
    user.verificationExpiresAt = null;
    await user.save();
    res.cookie("token", createToken(user), cookieOptions);
    return res.json({ message: "Email verified successfully.", user: publicUser(user) });
  } catch (error) {
    return next(error);
  }
}

async function resendVerificationEmail(req, res, next) {
  try {
    const email = typeof req.body?.email === "string" ? req.body.email.trim().toLowerCase() : "";
    if (!email || email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return res.status(400).json({ message: "Enter a valid email address." });
    }
    const user = await userModel.findOne({ email, emailVerified: false })
      .select("+verificationTokenHash +verificationExpiresAt");
    if (!user) {
      return res.json({ message: "If this account needs verification, a new link will be sent." });
    }

    const verification = createVerificationToken();
    user.verificationTokenHash = verification.tokenHash;
    user.verificationExpiresAt = verification.expiresAt;
    await user.save();
    const link = verificationUrl(verification.token);
    const sent = await sendVerificationEmail(email, link);
    return res.json({
      message: sent
        ? "If this account needs verification, a new link will be sent."
        : "A new development verification link is ready.",
      ...(sent || process.env.NODE_ENV === "production" ? {} : { verificationUrl: link }),
    });
  } catch (error) {
    return next(error);
  }
}

async function getCurrentUser(req, res, next) {
  try {
    return res.json({ user: publicUser(req.user) });
  } catch (error) {
    return next(error);
  }
}

function logoutUser(_req, res) {
  res.clearCookie("token", {
    httpOnly: true,
    sameSite: process.env.NODE_ENV === "production" ? "none" : "lax",
    secure: process.env.NODE_ENV === "production",
  });
  return res.json({ message: "Signed out." });
}

export { registerUser, loginUser, getCurrentUser, logoutUser, verifyEmail, resendVerificationEmail };
