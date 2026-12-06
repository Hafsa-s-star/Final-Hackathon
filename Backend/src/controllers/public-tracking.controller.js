import Booking from "../models/booking.model.js";
import Service from "../models/service.model.js";

async function getPublicBookingTracking(req, res, next) {
  const { token } = req.params;
  if (!/^[A-Za-z0-9_-]{43}$/.test(token)) {
    return res.status(404).json({ message: "Public tracking link not found." });
  }

  try {
    const booking = await Booking.findOne({
      public_tracking_token: token,
      record_source: "application",
    }).select("booking_id service_id status scheduled_for").lean();
    if (!booking) return res.status(404).json({ message: "Public tracking link not found." });

    const service = await Service.findOne({ service_id: booking.service_id }).select("service_name").lean();
    if (!service) return res.status(404).json({ message: "Public tracking link not found." });

    return res.json({
      trackingNumber: booking.booking_id,
      service: service.service_name,
      status: booking.status,
      scheduledDate: new Intl.DateTimeFormat("en-CA", {
        timeZone: "Asia/Karachi",
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
      }).format(booking.scheduled_for),
    });
  } catch (error) {
    return next(error);
  }
}

export { getPublicBookingTracking };
