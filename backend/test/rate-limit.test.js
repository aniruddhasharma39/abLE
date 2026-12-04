import { describe, expect, it } from 'vitest';
import { LIMITS } from '@divyang/shared';
import { createRateLimiter } from '../src/common/rate-limit/index.js';

describe('InMemoryRateLimiter (FR-AUTH-06)', () => {
  it('blocks after 10 failures per account per hour and reports Retry-After', () => {
    const limiter = createRateLimiter();
    const key = 'login:acct:user@example.com';
    const opts = { limit: LIMITS.LOGIN_FAIL_ACCOUNT_PER_HOUR, windowMs: 3600_000 };
    const t0 = 1_700_000_000_000;

    for (let i = 0; i < 10; i += 1) {
      const res = limiter.consume(key, opts, t0);
      expect(res.allowed).toBe(true);
    }

    const blocked = limiter.check(key, opts, t0 + 1000);
    expect(blocked.allowed).toBe(false);
    expect(blocked.retryAfterSeconds).toBeGreaterThan(3500);

    limiter.reset(key);
    expect(limiter.check(key, opts, t0 + 2000).allowed).toBe(true);
  });

  it('allows requests again once the window expires', () => {
    const limiter = createRateLimiter();
    const key = 'login:ip:127.0.0.1';
    const opts = { limit: LIMITS.LOGIN_FAIL_IP_PER_HOUR, windowMs: 3600_000 };
    const t0 = 1_700_000_000_000;

    for (let i = 0; i < 30; i += 1) {
      expect(limiter.consume(key, opts, t0).allowed).toBe(true);
    }
    expect(limiter.check(key, opts, t0).allowed).toBe(false);
    expect(limiter.check(key, opts, t0 + 3600_001).allowed).toBe(true);
  });
});
