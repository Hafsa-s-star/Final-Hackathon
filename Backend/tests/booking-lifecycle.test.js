import "dotenv/config";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { after, test } from "node:test";
import bcrypt from "bcryptjs";
import { createServer } from "node:http";
import mongoose from "mongoose";

const configuredUri = process.env.MONGODB_URI;
if (!configuredUri) throw new Error("MONGODB_URI is required to run booking lifecycle tests.");
const dedicatedTestUri = process.env.BOOKING_TEST_MONGODB_URI;
const testUrl = new URL(dedicatedTestUri || configuredUri);
const databaseName = decodeURIComponent(testUrl.pathname.replace(/^\/+/, ""));
if (dedicatedTestUri && !databaseName.startsWith("sahulat_booking_test")) {
  throw new Error("BOOKING_TEST_MONGODB_URI must target a database whose name begins with sahulat_booking_test.");
}
if (!dedicatedTestUri) {
  const originalDatabase = databaseName;
  if (!testUrl.searchParams.has("authSource") && originalDatabase) {
    testUrl.searchParams.set("authSource", originalDatabase);
  }
  testUrl.pathname = `/sahulat_booking_test_${process.pid}_${Date.now()}`;
}
process.env.MONGODB_URI = testUrl.toString();

let server;
let app;
let databaseReady = false;
const eventStreams = [];

function localDateAfterDays(days) {
  const formatted = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Karachi",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
  const [year, month, day] = formatted.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1, day + days)).toISOString().slice(0, 10);
}

async function request(port, route, { cookie, method = "GET", body, headers = {} } = {}) {
  const response = await fetch(`http://127.0.0.1:${port}/api${route}`, {
    method,
    headers: {
      ...(body === undefined ? {} : { "Content-Type": "application/json" }),
      ...(cookie ? { Cookie: cookie } : {}),
      ...headers,
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  return {
    status: response.status,
    data: await response.json(),
    cookie: response.headers.get("set-cookie")?.split(";")[0],
  };
}

async function connectEventStream(port, cookie, search = "") {
  const controller = new AbortController();
  const response = await fetch(`http://127.0.0.1:${port}/api/realtime/events${search}`, {
    headers: cookie ? { Cookie: cookie } : {},
    signal: controller.signal,
  });
  if (!response.ok) throw new Error(`Realtime stream returned HTTP ${response.status}.`);

  const queues = new Map();
  const waiters = new Map();
  let streamError = null;
  const reader = response.body.getReader();
  const decoder = new TextDecoder();

  function deliver(eventName, payload) {
    const waiting = waiters.get(eventName)?.shift();
    if (waiting) {
      clearTimeout(waiting.timer);
      waiting.resolve(payload);
      return;
    }
    const queued = queues.get(eventName) || [];
    queued.push(payload);
    queues.set(eventName, queued);
  }

  async function readEvents() {
    let buffer = "";
    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) return;
        buffer += decoder.decode(value, { stream: true }).replace(/\r/g, "");
        let boundary = buffer.indexOf("\n\n");
        while (boundary !== -1) {
          const block = buffer.slice(0, boundary);
          buffer = buffer.slice(boundary + 2);
          let eventName = "message";
          const data = [];
          for (const line of block.split("\n")) {
            if (line.startsWith("event:")) eventName = line.slice(6).trim();
            if (line.startsWith("data:")) data.push(line.slice(5).trim());
          }
          if (data.length) deliver(eventName, JSON.parse(data.join("\n")));
          boundary = buffer.indexOf("\n\n");
        }
      }
    } catch (error) {
      if (!controller.signal.aborted) {
        streamError = error;
        for (const pending of waiters.values()) {
          for (const waiter of pending) {
            clearTimeout(waiter.timer);
            waiter.reject(error);
          }
        }
        waiters.clear();
      }
    }
  }
  void readEvents();

  const stream = {
    waitFor(eventName, timeoutMs = 5000) {
      const queued = queues.get(eventName);
      if (queued?.length) return Promise.resolve(queued.shift());
      if (streamError) return Promise.reject(streamError);
      return new Promise((resolve, reject) => {
        const waiting = waiters.get(eventName) || [];
        const timer = setTimeout(() => {
          const current = waiters.get(eventName) || [];
          waiters.set(eventName, current.filter((entry) => entry !== waiter));
          reject(new Error(`Timed out waiting for ${eventName}.`));
        }, timeoutMs);
        const waiter = { resolve, reject, timer };
        waiting.push(waiter);
        waiters.set(eventName, waiting);
      });
    },
    close() {
      controller.abort();
      reader.cancel().catch(() => {});
    },
  };
  eventStreams.push(stream);
  return stream;
}

after(async () => {
  for (const stream of eventStreams) stream.close();
  if (server) await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  if (databaseReady) {
    await mongoose.connection.dropDatabase();
    await mongoose.disconnect();
  }
});

test("booking lifecycle preserves imported history and completes a new booking", { timeout: 120000 }, async (context) => {
  const importResult = spawnSync(process.execPath, ["scripts/importCleanData.js"], {
    cwd: process.cwd(),
    env: process.env,
    encoding: "utf8",
  });
  const importError = `${importResult.stdout}\n${importResult.stderr}`.replace(/mongodb(?:\+srv)?:\/\/[^\s"'`]+/g, "mongodb://<redacted>");
  if (importResult.status !== 0 && /(bad auth|authentication failed|not authorized)/i.test(importError)) {
    context.skip("MongoDB credentials cannot create the isolated test database; configure BOOKING_TEST_MONGODB_URI with scratch-database access.");
    return;
  }
  assert.equal(importResult.status, 0, `Canonical dataset import into isolated test database must succeed.\n${importError}`);
  const supportImportResult = spawnSync(process.execPath, ["scripts/importSupportData.js"], {
    cwd: process.cwd(),
    env: process.env,
    encoding: "utf8",
  });
  const supportImportOutput = `${supportImportResult.stdout}\n${supportImportResult.stderr}`
    .replace(/mongodb(?:\+srv)?:\/\/[^\s"'`]+/g, "mongodb://<redacted>");
  assert.equal(supportImportResult.status, 0, `Official support datasets must import after canonical bookings.\n${supportImportOutput}`);

  await mongoose.connect(process.env.MONGODB_URI);
  databaseReady = true;
  const [
    { default: Service },
    { default: Provider },
    { default: Customer },
    { default: Booking },
    { default: Payment },
    { default: PaymentTransaction },
    { default: Wallet },
    { default: ProviderAvailability },
    { default: BookingStatusHistory },
    { default: Review },
    { default: Notification },
    { default: userModel },
    { default: BookingLookup },
    { default: SupportPolicy },
    { default: SupportRequest },
  ] = await Promise.all([
    import("../src/models/service.model.js"),
    import("../src/models/provider.model.js"),
    import("../src/models/customer.model.js"),
    import("../src/models/booking.model.js"),
    import("../src/models/payment.model.js"),
    import("../src/models/payment-transaction.model.js"),
    import("../src/models/wallet.model.js"),
    import("../src/models/provider-availability.model.js"),
    import("../src/models/booking-status-history.model.js"),
    import("../src/models/review.model.js"),
    import("../src/models/notification.model.js"),
    import("../src/models/users.model.js"),
    import("../src/models/booking-lookup.model.js"),
    import("../src/models/support-policy.model.js"),
    import("../src/models/support-request.model.js"),
  ]);
  const secondCustomerHash = await bcrypt.hash("lifecycle-other-customer-password", 4);
  await Promise.all([
    Provider.init(),
    Booking.init(),
    ProviderAvailability.init(),
    BookingStatusHistory.init(),
    Review.init(),
    BookingLookup.init(),
    SupportRequest.init(),
    SupportPolicy.init(),
  ]);
  app = (await import("../src/app.js")).default;

  const historicalNoShow = await Booking.findOne({ status: "No-show", record_source: "dataset" }).lean();
  assert.ok(historicalNoShow, "Canonical No-show history must be present.");
  assert.equal(await BookingLookup.countDocuments({ record_source: "dataset" }), 60);
  assert.equal(await SupportRequest.countDocuments({ record_source: "dataset" }), 40);
  const lookupCandidate = await BookingLookup.findOne({ customer_id: { $ne: historicalNoShow.customer_id } }).lean();
  assert.ok(lookupCandidate, "A lookup booking for a separate imported customer must exist.");
  const secondCustomerProfile = await Customer.findOne({ customer_id: lookupCandidate.customer_id }).lean();
  assert.ok(secondCustomerProfile, "A second imported customer profile is available for ownership tests.");
  const importedPolicies = await SupportPolicy.findById("sahulat-policies-faq").lean();
  assert.ok(importedPolicies.content.includes("Full refund if the provider does not arrive within 60 minutes"));
  assert.equal(await Payment.countDocuments({ record_source: "dataset" }), 5088);
  assert.equal(await Review.countDocuments({ record_source: "dataset" }), 2274);
  const karachiToday = localDateAfterDays(0);
  const [availabilityRows, datasetProviders, datasetServices, reservedBookings] = await Promise.all([
    ProviderAvailability.find({ record_source: "dataset" }).sort({ date: 1, slot: 1 }).lean(),
    Provider.find({ record_source: "dataset", verified: true }).lean(),
    Service.find().lean(),
    Booking.find({ slot_reserved: true }).select("provider_id scheduled_for").lean(),
  ]);
  assert.equal(availabilityRows.length, 3166);
  const providersById = new Map(datasetProviders.map((provider) => [provider.provider_id, provider]));
  const servicesById = new Map(datasetServices.map((serviceRecord) => [serviceRecord.service_id, serviceRecord]));
  const reservedSlots = new Set(reservedBookings.map((booking) => `${booking.provider_id}:${booking.scheduled_for.toISOString()}`));
  let bookingCandidate = null;
  for (const availabilityRecord of availabilityRows) {
    const scheduledFor = new Date(`${availabilityRecord.date}T${availabilityRecord.slot}:00+05:00`);
    const providerRecord = providersById.get(availabilityRecord.provider_id);
    const serviceRecord = providerRecord && servicesById.get(providerRecord.service_id);
    const area = providerRecord?.areas_served.split(/[,;|]/).map((servedArea) => servedArea.trim()).find(Boolean);
    if (availabilityRecord.date < karachiToday || scheduledFor <= new Date() || !providerRecord || !serviceRecord || !area) continue;
    if (reservedSlots.has(`${providerRecord.provider_id}:${scheduledFor.toISOString()}`)) continue;
    bookingCandidate = { availabilityRecord, providerRecord, serviceRecord, area };
    break;
  }
  assert.ok(bookingCandidate, "A future, unreserved slot for an imported verified provider must exist.");
  const { availabilityRecord, providerRecord, serviceRecord, area } = bookingCandidate;
  const providerId = providerRecord.provider_id;
  const service = serviceRecord;
  const scheduledDate = availabilityRecord.date;
  const slot = availabilityRecord.slot;

  const customerPassword = "lifecycle-customer-password";
  const providerPassword = "lifecycle-provider-password";
  const adminPassword = "lifecycle-admin-password";
  const [customerHash, providerHash, adminHash] = await Promise.all([
    bcrypt.hash(customerPassword, 4),
    bcrypt.hash(providerPassword, 4),
    bcrypt.hash(adminPassword, 4),
  ]);
  await userModel.create([
    {
      username: `lifecycle-customer-${process.pid}`,
      email: `lifecycle-customer-${process.pid}@example.test`,
      password: customerHash,
      role: "customer",
      emailVerified: true,
      customer_id: historicalNoShow.customer_id,
    },
    {
      username: `lifecycle-provider-${process.pid}`,
      email: `lifecycle-provider-${process.pid}@example.test`,
      password: providerHash,
      role: "provider",
      emailVerified: true,
      provider_ids: [providerId],
      providerStatus: "approved",
    },
    {
      username: `lifecycle-admin-${process.pid}`,
      email: `lifecycle-admin-${process.pid}@example.test`,
      password: adminHash,
      role: "admin",
      emailVerified: true,
    },
    {
      username: `lifecycle-other-customer-${process.pid}`,
      email: `lifecycle-other-customer-${process.pid}@example.test`,
      password: secondCustomerHash,
      role: "customer",
      emailVerified: true,
      customer_id: secondCustomerProfile.customer_id,
    },
  ]);

  server = createServer(app);
  server.listen(0, "127.0.0.1");
  await new Promise((resolve) => server.once("listening", resolve));
  const port = server.address().port;

  const customerLogin = await request(port, "/auth/login", {
    method: "POST",
    body: { identifier: `lifecycle-customer-${process.pid}@example.test`, password: customerPassword },
  });
  assert.equal(customerLogin.status, 200);
  const customerCookie = customerLogin.cookie;
  assert.ok(customerCookie);

  const providerLogin = await request(port, "/auth/login", {
    method: "POST",
    body: { identifier: `lifecycle-provider-${process.pid}@example.test`, password: providerPassword },
  });
  assert.equal(providerLogin.status, 200);
  const providerCookie = providerLogin.cookie;
  assert.ok(providerCookie);

  const adminLogin = await request(port, "/auth/login", {
    method: "POST",
    body: { identifier: `lifecycle-admin-${process.pid}@example.test`, password: adminPassword },
  });
  assert.equal(adminLogin.status, 200);
  const adminCookie = adminLogin.cookie;
  const secondCustomerLogin = await request(port, "/auth/login", {
    method: "POST",
    body: { identifier: `lifecycle-other-customer-${process.pid}@example.test`, password: "lifecycle-other-customer-password" },
  });
  assert.equal(secondCustomerLogin.status, 200);
  const publicPolicies = await request(port, "/support/policies");
  assert.equal(publicPolicies.status, 200);
  assert.equal(publicPolicies.data.content, importedPolicies.content);
  const policyAnswer = await request(port, "/support/assistant", {
    method: "POST",
    cookie: customerCookie,
    body: { question: "How do refunds work?" },
  });
  assert.equal(policyAnswer.status, 200);
  assert.ok(policyAnswer.data.answer.includes("Full refund if the provider does not arrive within 60 minutes"));
  assert.equal(policyAnswer.data.bookingVerified, false);
  const lookupAnswer = await request(port, "/support/assistant", {
    method: "POST",
    cookie: secondCustomerLogin.cookie,
    body: { question: "What is my booking status?", bookingId: lookupCandidate.booking_id },
  });
  assert.equal(lookupAnswer.status, 200);
  assert.equal(lookupAnswer.data.bookingVerified, true);
  assert.equal(lookupAnswer.data.booking.bookingId, lookupCandidate.booking_id);
  assert.equal(lookupAnswer.data.booking.source, "supplied booking lookup");
  const unownedLookupAnswer = await request(port, "/support/assistant", {
    method: "POST",
    cookie: customerCookie,
    body: { question: "What is this booking status?", bookingId: lookupCandidate.booking_id },
  });
  assert.equal(unownedLookupAnswer.data.bookingVerified, false);
  assert.equal(unownedLookupAnswer.data.booking, null);
  const safetyEscalation = await request(port, "/support/assistant", {
    method: "POST",
    cookie: customerCookie,
    body: { question: "My provider threatened me during a home visit." },
  });
  assert.equal(safetyEscalation.status, 200);
  assert.equal(safetyEscalation.data.escalated, true);
  assert.equal((await SupportRequest.findById(safetyEscalation.data.supportRequestId)).status, "Escalated");
  const adminSupportPage = await request(port, "/admin/support/requests?status=Escalated&page=1&limit=5", { cookie: adminCookie });
  assert.equal(adminSupportPage.status, 200);
  assert.equal(adminSupportPage.data.requests[0].support_request_id, safetyEscalation.data.supportRequestId);
  const supportStatusUpdate = await request(port, `/admin/support/requests/${safetyEscalation.data.supportRequestId}/status`, {
    method: "PATCH",
    cookie: adminCookie,
    body: { status: "In Progress" },
  });
  assert.equal(supportStatusUpdate.status, 200);
  assert.equal(supportStatusUpdate.data.status, "In Progress");

  const dashboard = await request(port, "/admin/analytics", { cookie: adminCookie });
  assert.equal(dashboard.status, 200);
  assert.equal(dashboard.data.customers.total, 1200);
  assert.equal(dashboard.data.providers.total, 180);
  assert.equal(dashboard.data.services.total, 17);
  assert.equal(dashboard.data.bookings.historicalTotal, 8073);
  assert.equal(dashboard.data.payments.historicalCount, 5088);
  assert.equal(dashboard.data.reviews.historicalCount, 2274);
  assert.equal(dashboard.data.payments.historicalSuccessStatusAvailable, false);
  assert.equal(dashboard.data.payments.historicalSuccessStatistics, null);
  assert.ok(Array.isArray(dashboard.data.reviews.byRating));
  const invalidDateFilter = await request(port, "/admin/analytics?from=not-a-date", { cookie: adminCookie });
  assert.equal(invalidDateFilter.status, 400);
  const paymentPage = await request(port, "/admin/payments?page=1&limit=5", { cookie: adminCookie });
  assert.equal(paymentPage.status, 200);
  assert.equal(paymentPage.data.payments.length, 5);
  assert.equal(paymentPage.data.historicalSuccessStatusAvailable, false);

  const customerEvents = await connectEventStream(
    port,
    customerCookie,
    `?account=${encodeURIComponent(adminLogin.data.user._id)}`,
  );
  const providerEvents = await connectEventStream(port, providerCookie);
  const adminEvents = await connectEventStream(port, adminCookie);
  await assert.rejects(connectEventStream(port, "token=invalid.token"), /HTTP 401/);

  const availability = await request(port, `/providers/${providerId}/availability?date=${scheduledDate}`);
  assert.equal(availability.status, 200);
  assert.ok(availability.data.slots.includes(slot));
  const outsideDatasetAvailability = await request(port, `/providers/${providerId}/availability?date=2026-12-13`);
  assert.equal(outsideDatasetAvailability.status, 200);
  assert.deepEqual(outsideDatasetAvailability.data.slots, []);

  const bookingBody = {
    provider_id: providerId,
    service_id: service.service_id,
    area,
    service_address: `10 Main Street, ${area}`,
    scheduled_date: scheduledDate,
    slot,
  };
  const providerBookingNotification = providerEvents.waitFor("notification:new");
  const adminBookingRefresh = adminEvents.waitFor("admin:dashboard-refresh");
  const createAttempts = await Promise.all([
    request(port, "/bookings", { method: "POST", cookie: customerCookie, body: bookingBody }),
    request(port, "/bookings", { method: "POST", cookie: customerCookie, body: bookingBody }),
  ]);
  assert.deepEqual(createAttempts.map((result) => result.status).sort(), [201, 409]);
  const created = createAttempts.find((result) => result.status === 201);
  const booking = created.data.booking;
  assert.match(booking.booking_id, /^SH-\d{4}-\d{4,}$/);
  assert.equal(await Booking.exists({ booking_id: booking.booking_id, record_source: "dataset" }), null);
  assert.equal(booking.record_source, "application");
  assert.equal(booking.customer_id, historicalNoShow.customer_id);
  assert.equal(booking.provider_id, providerId);
  assert.equal(booking.service_id, service.service_id);
  assert.equal(booking.area, area);
  assert.equal(booking.channel, "Web");
  assert.equal(booking.status, "Requested");
  assert.equal(booking.statusHistory[0].newStatus, "Requested");
  assert.ok(booking.publicTrackingUrl);
  const trackingUrl = new URL(booking.publicTrackingUrl);
  const trackingToken = trackingUrl.pathname.split("/").pop();
  assert.match(trackingToken, /^[A-Za-z0-9_-]{43}$/);
  const publicTracking = await request(port, `/public/tracking/${trackingToken}`);
  assert.equal(publicTracking.status, 200);
  assert.deepEqual(Object.keys(publicTracking.data).sort(), ["scheduledDate", "service", "status", "trackingNumber"]);
  assert.equal(publicTracking.data.trackingNumber, booking.booking_id);
  assert.equal(publicTracking.data.service, service.service_name);
  assert.equal(publicTracking.data.status, "Requested");
  assert.equal(publicTracking.data.scheduledDate, scheduledDate);
  assert.equal((await request(port, "/public/tracking/not-a-valid-token")).status, 404);
  assert.equal((await request(port, `/public/tracking/${historicalNoShow.booking_id}`)).status, 404);
  const prematureReview = await request(port, `/bookings/${booking.booking_id}/reviews`, {
    method: "POST",
    cookie: customerCookie,
    body: { rating: 5, comment: "Not completed yet." },
  });
  assert.equal(prematureReview.status, 409);
  const providerNotice = await providerBookingNotification;
  assert.equal(providerNotice.booking_id, booking.booking_id);
  assert.equal(providerNotice.account, undefined);
  assert.equal((await adminBookingRefresh).reason, "booking-created");
  await assert.rejects(customerEvents.waitFor("notification:new", 200), /Timed out waiting/);
  const bookingId = booking.booking_id;
  assert.ok(await Notification.findOne({ account: providerLogin.data.user._id, booking_id: bookingId }));

  const duplicateSlot = await request(port, "/bookings", { method: "POST", cookie: customerCookie, body: bookingBody });
  assert.equal(duplicateSlot.status, 409);
  const refreshedAvailability = await request(port, `/providers/${providerId}/availability?date=${scheduledDate}`);
  assert.deepEqual(refreshedAvailability.data.slots, []);

  const historyRequest = await request(port, `/bookings?page=1&limit=10&search=${encodeURIComponent(bookingId)}`, { cookie: customerCookie });
  assert.equal(historyRequest.status, 200);
  assert.equal(historyRequest.data.pagination.total, 1);
  assert.equal(historyRequest.data.bookings[0].booking_id, bookingId);

  const customerStatusNotification = customerEvents.waitFor("notification:new");
  const customerBookingUpdate = customerEvents.waitFor("booking:updated");
  const adminStatusRefresh = adminEvents.waitFor("admin:dashboard-refresh");
  const accept = await request(port, `/bookings/${bookingId}/status`, { method: "PATCH", cookie: providerCookie, body: { status: "Accepted" } });
  assert.equal(accept.status, 200);
  assert.equal((await request(port, `/public/tracking/${trackingToken}`)).data.status, "Accepted");
  assert.equal((await customerStatusNotification).booking_id, bookingId);
  assert.equal((await customerBookingUpdate).status, "Accepted");
  assert.equal((await adminStatusRefresh).reason, "booking-status-updated");
  const quote = await request(port, `/bookings/${bookingId}/quote`, {
    method: "PATCH",
    cookie: providerCookie,
    body: { quoted_price_pkr: service.min_price_pkr },
  });
  assert.equal(quote.status, 200);

  const confirmQuote = await request(port, `/bookings/${bookingId}/quote/confirm`, { method: "POST", cookie: customerCookie });
  assert.equal(confirmQuote.status, 200);
  const insufficientPayment = await request(port, `/wallet/pay/${bookingId}`, {
    method: "POST",
    cookie: customerCookie,
    headers: { "Idempotency-Key": `lifecycle-insufficient-${process.pid}` },
    body: {},
  });
  assert.equal(insufficientPayment.status, 402);
  const topUp = await request(port, "/wallet/top-up", {
    method: "POST",
    cookie: customerCookie,
    headers: { "Idempotency-Key": `lifecycle-topup-${process.pid}` },
    body: { amount_pkr: 100000 },
  });
  assert.equal(topUp.status, 201);
  const topUpRetry = await request(port, "/wallet/top-up", {
    method: "POST",
    cookie: customerCookie,
    headers: { "Idempotency-Key": `lifecycle-topup-${process.pid}` },
    body: { amount_pkr: 100000 },
  });
  assert.equal(topUpRetry.status, 200);
  assert.equal(topUpRetry.data.replayed, true);
  assert.equal(topUpRetry.data.balance, 100000);
  const paymentKey = `lifecycle-payment-${process.pid}`;
  const adminPaymentRefresh = adminEvents.waitFor("admin:dashboard-refresh");
  const payment = await request(port, `/wallet/pay/${bookingId}`, {
    method: "POST",
    cookie: customerCookie,
    headers: { "Idempotency-Key": paymentKey },
    body: {},
  });
  assert.equal(payment.status, 201);
  assert.equal(payment.data.publicTrackingUrl, booking.publicTrackingUrl);
  const receipt = await request(port, `/wallet/receipt/${payment.data.receiptNumber}`, { cookie: customerCookie });
  assert.equal(receipt.status, 200);
  assert.equal(receipt.data.publicTrackingUrl, booking.publicTrackingUrl);
  assert.equal((await adminPaymentRefresh).reason, "booking-payment-recorded");
  const paymentRetry = await request(port, `/wallet/pay/${bookingId}`, {
    method: "POST",
    cookie: customerCookie,
    headers: { "Idempotency-Key": paymentKey },
    body: {},
  });
  assert.equal(paymentRetry.status, 200);
  assert.equal(paymentRetry.data.replayed, true);
  assert.equal(paymentRetry.data.publicTrackingUrl, booking.publicTrackingUrl);
  const paidCancellation = await request(port, `/bookings/${bookingId}/status`, {
    method: "PATCH",
    cookie: customerCookie,
    body: { status: "Cancelled" },
  });
  assert.equal(paidCancellation.status, 409);
  assert.match(paidCancellation.data.message, /Paid bookings cannot be cancelled online/);
  const afterCancellationAttempt = await Booking.findOne({ booking_id: bookingId }).lean();
  assert.equal(afterCancellationAttempt.status, "Accepted");
  assert.equal(afterCancellationAttempt.payment_status, "paid");
  assert.equal(afterCancellationAttempt.slot_reserved, true);
  const duplicatePayment = await request(port, `/wallet/pay/${bookingId}`, {
    method: "POST",
    cookie: customerCookie,
    headers: { "Idempotency-Key": `lifecycle-payment-duplicate-${process.pid}` },
    body: {},
  });
  assert.equal(duplicatePayment.status, 409);
  assert.equal(await PaymentTransaction.countDocuments({ booking_id: bookingId, type: "booking_payment" }), 1);
  assert.equal((await Wallet.findOne({ account: customerLogin.data.user._id })).balance_pkr, 100000 - service.min_price_pkr);

  for (const status of ["On the way", "In Progress", "Completed"]) {
    const update = await request(port, `/bookings/${bookingId}/status`, {
      method: "PATCH",
      cookie: providerCookie,
      body: { status },
    });
    assert.equal(update.status, 200);
    assert.equal(update.data.booking.status, status);
  }

  const completed = await Booking.findOne({ booking_id: bookingId }).lean();
  assert.equal(completed.status, "Completed");
  assert.equal(completed.payment_status, "paid");
  assert.equal(completed.slot_reserved, true);
  assert.equal(await Booking.countDocuments({ record_source: "dataset" }), 8073);
  assert.equal(await Booking.countDocuments({ provider_id: providerId, scheduled_for: completed.scheduled_for, slot_reserved: true }), 1);
  const history = await BookingStatusHistory.find({ booking_id: bookingId }).sort({ changedAt: 1 }).lean();
  assert.deepEqual(history.map((entry) => entry.newStatus), ["Requested", "Accepted", "On the way", "In Progress", "Completed"]);
  await assert.rejects(
    BookingStatusHistory.updateOne({ booking_id: bookingId }, { $set: { newStatus: "Cancelled" } }),
    /immutable/,
  );
  const invalidTransition = await request(port, `/bookings/${bookingId}/status`, {
    method: "PATCH",
    cookie: providerCookie,
    body: { status: "Accepted" },
  });
  assert.equal(invalidTransition.status, 409);

  const invalidRating = await request(port, `/bookings/${bookingId}/reviews`, {
    method: "POST",
    cookie: customerCookie,
    body: { rating: 6, comment: "A rating outside the allowed range." },
  });
  assert.equal(invalidRating.status, 400);
  const otherCustomerReview = await request(port, `/bookings/${bookingId}/reviews`, {
    method: "POST",
    cookie: secondCustomerLogin.cookie,
    body: { rating: 5, comment: "This booking belongs to somebody else." },
  });
  assert.equal(otherCustomerReview.status, 404);
  const submittedReview = await request(port, `/bookings/${bookingId}/reviews`, {
    method: "POST",
    cookie: customerCookie,
    body: { rating: 4, comment: "Bohat acha kaam kiya, shukriya!" },
  });
  assert.equal(submittedReview.status, 201);
  assert.equal(submittedReview.data.review.record_source, "application");
  const duplicateReview = await request(port, `/bookings/${bookingId}/reviews`, {
    method: "POST",
    cookie: customerCookie,
    body: { rating: 5, comment: "A second review is not allowed." },
  });
  assert.equal(duplicateReview.status, 409);
  const providerReviewPage = await request(port, `/providers/${providerId}/reviews?page=1&limit=1`);
  assert.equal(providerReviewPage.status, 200);
  assert.equal(providerReviewPage.data.reviews.length, 1);
  assert.ok(providerReviewPage.data.pagination.total >= 1);
  const invalidReviewPagination = await request(port, `/providers/${providerId}/reviews?page=0&limit=1`);
  assert.equal(invalidReviewPagination.status, 400);
  const providerDirectory = await request(port, `/providers?serviceId=${service.service_id}&area=${encodeURIComponent(area)}&verified=true`);
  assert.equal(providerDirectory.status, 200);
  const directoryProfile = providerDirectory.data.providers.find((profile) => profile.provider_id === providerId);
  assert.ok(directoryProfile);
  assert.equal(directoryProfile.rating_source, "reviews");
  const actualRating = await Review.aggregate([
    { $lookup: { from: "bookings", localField: "booking_id", foreignField: "booking_id", as: "booking" } },
    { $unwind: "$booking" },
    { $match: { "booking.provider_id": providerId } },
    { $group: { _id: null, average: { $avg: "$rating" }, count: { $sum: 1 } } },
  ]);
  assert.equal(directoryProfile.rating_count, actualRating[0].count);
  assert.equal(directoryProfile.rating_avg, actualRating[0].average);
  assert.equal(directoryProfile.imported_rating_avg, providerRecord.rating_avg);
  assert.equal((await Provider.findOne({ provider_id: providerId })).rating_avg, providerRecord.rating_avg);
  assert.ok(directoryProfile.recent_reviews.some((item) => item.comment === "Bohat acha kaam kiya, shukriya!"));
  const reviewedDashboard = await request(port, "/admin/analytics", { cookie: adminCookie });
  assert.equal(reviewedDashboard.status, 200);
  assert.equal(reviewedDashboard.data.reviews.historicalCount, 2274);
  assert.equal(reviewedDashboard.data.reviews.applicationCount, 1);
  assert.equal(reviewedDashboard.data.reviews.count, 2275);
  assert.equal(await Review.countDocuments({ record_source: "dataset" }), 2274);
  await assert.rejects(
    Review.updateOne({ review_id: submittedReview.data.review.review_id }, { $set: { rating: 1 } }),
    /immutable/,
  );

  const notificationPage = await request(port, "/notifications?page=1&limit=1", { cookie: customerCookie });
  assert.equal(notificationPage.status, 200);
  assert.equal(notificationPage.data.notifications.length, 1);
  assert.ok(notificationPage.data.pagination.total > 0);
  assert.ok(notificationPage.data.unreadCount > 0);
  const firstUnread = notificationPage.data.notifications.find((notification) => !notification.readAt);
  if (firstUnread) {
    const markedRead = await request(port, `/notifications/${firstUnread._id}/read`, { method: "PATCH", cookie: customerCookie });
    assert.equal(markedRead.status, 200);
    assert.ok(markedRead.data.notification.readAt);
  }
  const markedAllRead = await request(port, "/notifications/read-all", { method: "PATCH", cookie: customerCookie });
  assert.equal(markedAllRead.status, 200);
  const unreadAfterMarkAll = await request(port, "/notifications?page=1&limit=1", { cookie: customerCookie });
  assert.equal(unreadAfterMarkAll.data.unreadCount, 0);

  const historicalAttempt = await request(port, `/bookings/${historicalNoShow.booking_id}/status`, {
    method: "PATCH",
    cookie: customerCookie,
    body: { status: "Cancelled" },
  });
  assert.equal(historicalAttempt.status, 409);
  assert.equal((await Booking.findOne({ booking_id: historicalNoShow.booking_id })).status, "No-show");

  const adminBookings = await request(
    port,
    `/admin/bookings?page=1&limit=1&record_source=application&search=${encodeURIComponent(bookingId)}`,
    { cookie: adminCookie },
  );
  assert.equal(adminBookings.status, 200);
  assert.equal(adminBookings.data.pagination.total, 1);
  assert.equal(adminBookings.data.bookings[0].record_source, "application");
  const adminOverview = await request(port, "/admin/overview", { cookie: adminCookie });
  assert.equal(adminOverview.status, 200);
  assert.equal(adminOverview.data.stats.historicalPayments, 5088);
  assert.equal(
    adminOverview.data.stats.flaggedHistoricalPayments,
    await Payment.countDocuments({ record_source: "dataset", is_flagged_fraud: true }),
  );
});
