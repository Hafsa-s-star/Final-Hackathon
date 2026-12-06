import assert from "node:assert/strict";
import { createServer } from "node:http";
import { test } from "node:test";
import app from "../src/app.js";

test("email verification endpoints are removed and realtime stream requires authentication", async () => {
  const server = createServer(app);
  server.listen(0, "127.0.0.1");
  await new Promise((resolve) => server.once("listening", resolve));
  const baseUrl = `http://127.0.0.1:${server.address().port}/api/auth`;

  try {
    const verifyResponse = await fetch(`${baseUrl}/verify-email`);
    const resendResponse = await fetch(`${baseUrl}/resend-verification`, { method: "POST" });
    const realtimeResponse = await fetch(`http://127.0.0.1:${server.address().port}/api/realtime/events?account=admin`);
    assert.equal(verifyResponse.status, 404);
    assert.equal(resendResponse.status, 404);
    assert.equal(realtimeResponse.status, 401);
    await Promise.all([verifyResponse.text(), resendResponse.text(), realtimeResponse.text()]);
  } finally {
    await new Promise((resolve, reject) => {
      server.close((error) => error ? reject(error) : resolve());
    });
  }
});
