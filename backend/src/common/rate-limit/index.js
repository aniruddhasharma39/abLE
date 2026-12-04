/**
 * RateLimiter interface + InMemoryRateLimiter adapter (ADR-006, FR-AUTH-06).
 * Swappable for a Redis adapter before multi-instance deployment.
 */
export class InMemoryRateLimiter {
  constructor() {
    this.buckets = new Map();
  }

  check(key, { limit }, nowMs = Date.now()) {
    const entry = this.buckets.get(key);
    if (!entry || entry.resetAt <= nowMs) {
      return {
        allowed: true,
        remaining: limit,
        retryAfterSeconds: 0,
      };
    }

    if (entry.count >= limit) {
      return {
        allowed: false,
        remaining: 0,
        retryAfterSeconds: Math.max(1, Math.ceil((entry.resetAt - nowMs) / 1000)),
      };
    }

    return {
      allowed: true,
      remaining: limit - entry.count,
      retryAfterSeconds: 0,
    };
  }

  consume(key, { limit, windowMs }, nowMs = Date.now()) {
    const existing = this.buckets.get(key);
    if (!existing || existing.resetAt <= nowMs) {
      const next = { count: 1, resetAt: nowMs + windowMs };
      this.buckets.set(key, next);
      return {
        allowed: true,
        remaining: Math.max(0, limit - 1),
        retryAfterSeconds: 0,
      };
    }

    if (existing.count >= limit) {
      return {
        allowed: false,
        remaining: 0,
        retryAfterSeconds: Math.max(1, Math.ceil((existing.resetAt - nowMs) / 1000)),
      };
    }

    existing.count += 1;
    return {
      allowed: true,
      remaining: Math.max(0, limit - existing.count),
      retryAfterSeconds: 0,
    };
  }

  reset(key) {
    this.buckets.delete(key);
  }
}

export function createRateLimiter() {
  return new InMemoryRateLimiter();
}
