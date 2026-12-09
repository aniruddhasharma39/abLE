import crypto from 'node:crypto';

export const OTP_EXPIRY_MINUTES = 5;
export const OTP_MAX_ATTEMPTS = 5;
export const OTP_LOCKOUT_MINUTES = 15;

export function generateOtpCode(): string {
  const num = crypto.randomInt(0, 1_000_000);
  return num.toString().padStart(6, '0');
}

export function hashToken(raw: string): string {
  return crypto.createHash('sha256').update(raw).digest('hex');
}

export interface OtpChallengeRecord {
  code_hash: string;
  attempts: number;
  locked_until: Date | null;
  expires_at: Date;
  consumed_at: Date | null;
}

export function evaluateOtpAttempt(
  record: OtpChallengeRecord,
  submittedCode: string,
  now: Date = new Date(),
): { ok: true } | { ok: false; reason: 'LOCKED' | 'EXPIRED' | 'CONSUMED' | 'INVALID'; lockUntil?: Date } {
  if (record.consumed_at) {
    return { ok: false, reason: 'CONSUMED' };
  }
  if (record.locked_until && record.locked_until > now) {
    return { ok: false, reason: 'LOCKED', lockUntil: record.locked_until };
  }
  if (record.expires_at <= now) {
    return { ok: false, reason: 'EXPIRED' };
  }
  if (hashToken(submittedCode) !== record.code_hash) {
    const nextAttempts = record.attempts + 1;
    if (nextAttempts >= OTP_MAX_ATTEMPTS) {
      return {
        ok: false,
        reason: 'LOCKED',
        lockUntil: new Date(now.getTime() + OTP_LOCKOUT_MINUTES * 60_000),
      };
    }
    return { ok: false, reason: 'INVALID' };
  }
  return { ok: true };
}
