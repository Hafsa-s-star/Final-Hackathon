import assert from "node:assert/strict";
import { test } from "node:test";
import { publishToAccount, publishToAdmins, subscribeRealtimeClient } from "../src/services/event-hub.js";

function createResponse() {
  return {
    chunks: [],
    destroyed: false,
    writableEnded: false,
    write(chunk) {
      this.chunks.push(chunk);
      return true;
    },
  };
}

test("realtime streams receive only their account events and admin events", () => {
  const customerResponse = createResponse();
  const providerResponse = createResponse();
  const adminResponse = createResponse();
  const unsubscribeCustomer = subscribeRealtimeClient({ _id: "customer-1", role: "customer" }, customerResponse);
  const unsubscribeProvider = subscribeRealtimeClient({ _id: "provider-1", role: "provider" }, providerResponse);
  const unsubscribeAdmin = subscribeRealtimeClient({ _id: "admin-1", role: "admin" }, adminResponse);

  try {
    publishToAccount("provider-1", "notification:new", { booking_id: "SH-2026-0001" });
    publishToAdmins("admin:dashboard-refresh", { reason: "booking-created" });

    assert.equal(customerResponse.chunks.length, 0);
    assert.equal(providerResponse.chunks.length, 1);
    assert.match(providerResponse.chunks[0], /event: notification:new/);
    assert.equal(adminResponse.chunks.length, 1);
    assert.match(adminResponse.chunks[0], /event: admin:dashboard-refresh/);
  } finally {
    unsubscribeCustomer();
    unsubscribeProvider();
    unsubscribeAdmin();
  }
});
