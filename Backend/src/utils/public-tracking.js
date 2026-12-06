function createPublicTrackingUrl(token) {
  if (typeof token !== "string" || !/^[A-Za-z0-9_-]{43}$/.test(token)) return null;
  const appUrl = process.env.PUBLIC_APP_URL || process.env.FRONTEND_ORIGIN || "http://localhost:5173";
  return `${appUrl.replace(/\/+$/, "")}/track/${encodeURIComponent(token)}`;
}

export { createPublicTrackingUrl };
