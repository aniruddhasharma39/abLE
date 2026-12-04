import { describe, expect, it } from 'vitest';
import {
  CAPABILITIES,
  DISCLAIMERS,
  LIMITS,
  RBAC_ACTORS,
  RBAC_DECISION,
  RBAC_MATRIX,
  USER_ROLES,
} from '../src/index.js';

describe('@divyang/shared definitions', () => {
  it('defines immutable user roles and Phase 1a limits', () => {
    expect(Object.values(USER_ROLES)).toEqual(['ADMIN', 'SELLER', 'BUYER']);
    expect(LIMITS.PASSWORD_MIN).toBe(10);
    expect(LIMITS.OTP_LENGTH).toBe(6);
    expect(LIMITS.OTP_TTL_MINUTES).toBe(5);
    expect(LIMITS.OTP_MAX_ATTEMPTS).toBe(5);
    expect(LIMITS.OTP_LOCKOUT_MINUTES).toBe(15);
    expect(DISCLAIMERS.NON_TRANSACTIONAL).toContain('not a party to the transaction');
  });

  it('defines every cell in the SRS 4.0 RBAC matrix', () => {
    const capabilities = Object.values(CAPABILITIES);
    const actors = Object.values(RBAC_ACTORS);
    expect(capabilities).toHaveLength(14);
    expect(actors).toHaveLength(5);

    for (const cap of capabilities) {
      for (const actor of actors) {
        expect(Object.values(RBAC_DECISION)).toContain(RBAC_MATRIX[cap][actor]);
      }
    }
  });
});
