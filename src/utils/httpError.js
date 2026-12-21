// Throw this anywhere in a route to send a clean error to the browser:  throw new HttpError(404, "Not found")
export class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

// Escape user text before using it inside a search pattern
export function escapeRegex(text) {
  return String(text).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

// Read ?page= and ?limit= safely
export function getPaging(query, defaultLimit = 10, maxLimit = 50) {
  const page = Math.max(parseInt(query.page) || 1, 1);
  const limit = Math.min(Math.max(parseInt(query.limit) || defaultLimit, 1), maxLimit);
  return { page, limit, skip: (page - 1) * limit };
}
