import jwt from "jsonwebtoken";
import userModel from "../models/users.model.js";

export function getJwtSecret() {
    const secret = process.env.JWT_SECRET;
    if (!secret || secret.length < 32) {
        throw new Error("JWT_SECRET must be configured with at least 32 characters.");
    }
    return secret;
}

export async function authenticateToken(req, res, next) {
    const bearerToken = req.get("authorization")?.match(/^Bearer\s+(.+)$/i)?.[1];
    const token = bearerToken || req.cookies?.token;

    if (!token) {
        return res.status(401).json({ message: "Authentication is required." });
    }

    try {
        const payload = jwt.verify(token, getJwtSecret());
        const user = await userModel.findById(payload.id)
            .select("_id username email role emailVerified customer_id provider_ids providerStatus phone area");
        if (!user) {
            return res.status(401).json({ message: "Session user no longer exists." });
        }
        req.user = user;
        return next();
    } catch (err) {
        if (err.message?.startsWith("JWT_SECRET")) {
            return next(err);
        }
        if (err.name === "JsonWebTokenError" || err.name === "TokenExpiredError") {
            return res.status(401).json({ message: "Invalid or expired session." });
        }
        return next(err);
    }
}
export function requireRole(...roles) {
    return function roleGuard(req, res, next) {
        if (!req.user || !roles.includes(req.user.role)) {
            return res.status(403).json({ message: "You do not have permission to perform this action." });
        }
        return next();
    }
}

export function requireVerifiedEmail(req, res, next) {
    if (!req.user?.emailVerified) {
        return res.status(403).json({ message: "Verify your email address to continue." });
    }
    return next();
}

export function requireApprovedProvider(req, res, next) {
    if (req.user?.role !== "provider" || req.user.providerStatus !== "approved") {
        return res.status(403).json({ message: "An approved provider account is required." });
    }
    return next();
}

export function requireBookingOwnership(Booking) {
    return async function bookingOwnership(req, res, next) {
        try {
            const booking = await Booking.findOne({ booking_id: req.params.bookingId });
            if (!booking) return res.status(404).json({ message: "Booking not found." });
            if (req.user.role === "admin") {
                req.booking = booking;
                return next();
            }
            if (req.user.role === "customer" && String(booking.customer_id) === String(req.user.customer_id)) {
                req.booking = booking;
                return next();
            }
            if (req.user.role === "provider" && (req.user.provider_ids || []).includes(String(booking.provider_id))) {
                req.booking = booking;
                return next();
            }
            return res.status(403).json({ message: "You do not own this booking." });
        } catch (error) {
            return next(error);
        }
    };
}

export function requireProviderOwnership(req, res, next) {
    if (req.user?.role === "admin") return next();
    if (req.user?.role !== "provider" || !(req.user.provider_ids || []).includes(String(req.params.providerId))) {
        return res.status(403).json({ message: "You do not own this provider profile." });
    }
    return next();
}
