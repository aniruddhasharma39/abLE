import { describe, expect, it } from 'vitest';
import {
  ALL_SELLER_STATES,
  canTransitionSellerState,
  IllegalStateTransitionError,
  transitionSellerState,
} from '../seller/stateMachine.js';
import {
  createSignedDocToken,
  decryptUdid,
  encryptUdid,
  hashUdid,
  maskUdid,
  verifySignedDocToken,
} from './crypto.js';
import { runUdidPrechecks } from './precheck.js';

describe('Phase 2 State Machine & UDID Crypto (SRS 3.2, FR-UDID-01..13)', () => {
  it('tests every 6x6 seller state transition pair', () => {
    for (const from of ALL_SELLER_STATES) {
      for (const to of ALL_SELLER_STATES) {
        if (canTransitionSellerState(from, to)) {
          expect(transitionSellerState(from, to)).toBe(to);
        } else {
          expect(() => transitionSellerState(from, to)).toThrow(IllegalStateTransitionError);
        }
      }
    }
  });

  it('encrypts, hashes, and masks UDID numbers (first 4, last 2)', () => {
    const plain = 'RJ0120201234567890';
    const enc = encryptUdid(plain);
    expect(enc).not.toContain(plain);
    expect(decryptUdid(enc)).toBe(plain);
    expect(hashUdid(plain)).toBe(hashUdid(plain.toLowerCase()));
    expect(maskUdid(plain)).toBe('RJ01************90');
  });

  it('enforces 5-minute signed URL expiry', () => {
    const now = 1_700_000_000_000;
    const { exp, sig } = createSignedDocToken('v1', 'admin1', 'secret', 300, now);
    expect(verifySignedDocToken('v1', 'admin1', exp, sig, 'secret', now + 100_000)).toBe(true);
    expect(verifySignedDocToken('v1', 'admin1', exp, sig, 'secret', now + 301_000)).toBe(false);
  });

  it('validates magic bytes and size in pre-checks', async () => {
    const pdf = Buffer.from('%PDF-1.4\nhello');
    expect((await runUdidPrechecks(pdf)).ok).toBe(true);

    const bad = Buffer.from('not-a-pdf-or-image');
    expect((await runUdidPrechecks(bad)).ok).toBe(false);
  });
});
