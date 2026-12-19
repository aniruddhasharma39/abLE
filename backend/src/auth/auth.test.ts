import { describe, expect, it } from 'vitest';
import { hashPassword, validatePasswordStrength, verifyPassword } from './password.js';
import { evaluateOtpAttempt, generateOtpCode, hashToken, OTP_MAX_ATTEMPTS } from './otp.js';
import { signAccessToken, verifyAccessToken } from './tokens.js';

describe('Auth unit rules (FR-AUTH-01, FR-AUTH-04)', () => {
  it('enforces password strength (>= 7 chars, letter, digit) and Argon2id', async () => {
    expect(validatePasswordStrength('short1').valid).toBe(false);
    expect(validatePasswordStrength('onlylettersxx').valid).toBe(false);
    expect(validatePasswordStrength('12345678901').valid).toBe(false);
    expect(validatePasswordStrength('Valid12').valid).toBe(true);

    const hash = await hashPassword('ValidPass123');
    expect(hash).toMatch(/^\$argon2id\$/);
    expect(await verifyPassword(hash, 'ValidPass123')).toBe(true);
    expect(await verifyPassword(hash, 'WrongPass123')).toBe(false);
  }, 15000);

  it('enforces 6-digit OTP, 5-min expiry, and 5-attempt lockout', () => {
    const code = generateOtpCode();
    expect(code).toMatch(/^\d{6}$/);

    const now = new Date();
    const record = {
      code_hash: hashToken(code),
      attempts: 0,
      locked_until: null,
      expires_at: new Date(now.getTime() + 5 * 60_000),
      consumed_at: null,
    };

    expect(evaluateOtpAttempt(record, code, now).ok).toBe(true);
    expect(evaluateOtpAttempt(record, '000000', now)).toEqual({ ok: false, reason: 'INVALID' });

    const almostLocked = { ...record, attempts: OTP_MAX_ATTEMPTS - 1 };
    const lockedRes = evaluateOtpAttempt(almostLocked, '000000', now);
    expect(lockedRes.ok).toBe(false);
    if (!lockedRes.ok) {
      expect(lockedRes.reason).toBe('LOCKED');
      expect(lockedRes.lockUntil).toBeInstanceOf(Date);
    }
  });

  it('signs and verifies 24-hour access tokens', () => {
    const secret = 'test-secret-key-123456';
    const token = signAccessToken({ sub: 'u1', role: 'BUYER' }, secret);
    const decoded = verifyAccessToken(token, secret) as { sub: string; role: string; iat?: number; exp?: number };
    expect(decoded.sub).toBe('u1');
    expect(decoded.role).toBe('BUYER');
    if (typeof decoded.iat === 'number' && typeof decoded.exp === 'number') {
      expect(decoded.exp - decoded.iat).toBe(24 * 60 * 60);
    }
  });
});
