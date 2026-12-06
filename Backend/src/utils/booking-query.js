export function parsePagination(query, defaultLimit = 20) {
  const page = Number(query.page ?? 1);
  const limit = Number(query.limit ?? defaultLimit);
  if (!Number.isSafeInteger(page) || page < 1 || !Number.isSafeInteger(limit) || limit < 1) return null;
  return { page, limit: Math.min(limit, 100), skip: (page - 1) * Math.min(limit, 100) };
}

export function escapeRegex(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export function pageMetadata(total, page, limit) {
  return { page, limit, total, totalPages: Math.ceil(total / limit) };
}
