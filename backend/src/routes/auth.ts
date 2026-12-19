import crypto from 'node:crypto';
import { Router, type Request, type Response } from 'express';
import type { Pool } from 'pg';
import { z } from 'zod';
import { hashPassword, validatePasswordStrength, verifyPassword } from '../auth/password.js';
import {
  evaluateOtpAttempt,
  generateOtpCode,
  hashToken,
  OTP_EXPIRY_MINUTES,
} from '../auth/otp.js';
import { generateRefreshToken, REFRESH_TOKEN_TTL_DAYS, signAccessToken } from '../auth/tokens.js';
import type { CaptchaProvider } from '../auth/captcha.js';
import type { NotificationProvider } from '../notifications/provider.js';
import { renderAccessibleEmail } from '../notifications/service.js';
import { writeAuditLog } from '../audit/logger.js';
import { isAdminScopeAllowedForCapability, type AdminScope } from '../middleware/auth.js';
import { ALL_CAPABILITIES, authorize, type Capability, type RbacRole } from '../rbac/matrix.js';

const NOTICE_VERSION = '2026-12-01';

const consentSchema = z.object({
  account: z.literal(true),
  verification: z.boolean().default(false),
  notifications: z.boolean().default(false),
});

const buyerRegisterSchema = z.object({
  displayName: z.string().min(1).max(100),
  email: z.string().email().optional(),
  mobile: z.string().min(8).max(20).optional(),
  password: z.string().optional(),
  buyerType: z.enum(['INDIVIDUAL', 'CORPORATE']),
  orgName: z.string().optional(),
  gstin: z.string().optional(),
  city: z.string().min(1),
  state: z.string().min(1),
  otpCode: z.string().trim().min(1).optional(),
  captchaId: z.string().min(1),
  captchaAnswer: z.string().min(1),
  consent: consentSchema,
});

const sellerRegisterSchema = z.object({
  displayName: z.string().min(1).max(100),
  dob: z.string().min(1),
  gender: z.string().optional(),
  city: z.string().min(1),
  state: z.string().min(1),
  mobile: z.string().min(8).max(20).optional(),
  email: z.string().email().optional(),
  password: z.string().optional(),
  managedByFlag: z.boolean().default(false),
  managerName: z.string().optional(),
  managerRelation: z.string().optional(),
  managerMobile: z.string().optional(),
  otpCode: z.string().trim().min(1).optional(),
  captchaId: z.string().min(1),
  captchaAnswer: z.string().min(1),
  consent: consentSchema,
});

export interface AuthRouterDeps {
  pool: Pool;
  jwtSecret: string;
  captcha: CaptchaProvider;
  notifications: NotificationProvider;
  nodeEnv: string;
}

async function checkRateLimit(pool: Pool, accountKey: string, ip: string): Promise<number | null> {
  const oneHourAgo = new Date(Date.now() - 3600_000);
  const acctRes = await pool.query<{ count: string; oldest: Date | null }>(
    'SELECT COUNT(*)::text AS count, MIN(attempted_at) AS oldest FROM login_attempts WHERE account_key = $1 AND succeeded = FALSE AND attempted_at > $2',
    [accountKey, oneHourAgo],
  );
  if (Number(acctRes.rows[0]?.count ?? 0) >= 10) {
    const oldest = acctRes.rows[0]?.oldest;
    return oldest ? Math.max(1, Math.ceil((oldest.getTime() + 3600_000 - Date.now()) / 1000)) : 3600;
  }

  const ipRes = await pool.query<{ count: string; oldest: Date | null }>(
    'SELECT COUNT(*)::text AS count, MIN(attempted_at) AS oldest FROM login_attempts WHERE ip_address = $1 AND succeeded = FALSE AND attempted_at > $2',
    [ip, oneHourAgo],
  );
  if (Number(ipRes.rows[0]?.count ?? 0) >= 30) {
    const oldest = ipRes.rows[0]?.oldest;
    return oldest ? Math.max(1, Math.ceil((oldest.getTime() + 3600_000 - Date.now()) / 1000)) : 3600;
  }
  return null;
}

function normalizeOtpTarget(raw: string): string {
  const trimmed = raw.trim();
  return trimmed.includes('@') ? trimmed.toLowerCase() : trimmed;
}

async function resolveRegistrationOtpTarget(
  pool: Pool,
  email?: string,
  mobile?: string,
): Promise<{ target: string; channel: 'email' | 'mobile' } | null> {
  const normEmail = email?.trim() ? normalizeOtpTarget(email) : null;
  const normMobile = mobile?.trim() || null;
  if (normEmail && !normMobile) return { target: normEmail, channel: 'email' };
  if (normMobile && !normEmail) return { target: normMobile, channel: 'mobile' };
  if (!normEmail || !normMobile) return null;

  const latest = await pool.query<{ target: string }>(
    'SELECT target FROM otp_challenges WHERE target = $1 OR target = $2 ORDER BY created_at DESC LIMIT 1',
    [normEmail, normMobile],
  );
  if (latest.rows[0]?.target === normMobile) {
    return { target: normMobile, channel: 'mobile' };
  }
  return { target: normEmail, channel: 'email' };
}

async function verifyAndConsumeOtp(
  pool: Pool,
  target: string,
  code: string,
): Promise<{ ok: true } | { ok: false; status: number; code: string; message: string }> {
  const normalizedTarget = normalizeOtpTarget(target);
  const challengeRes = await pool.query<{
    challenge_id: string;
    code_hash: string;
    attempts: number;
    locked_until: Date | null;
    expires_at: Date;
    consumed_at: Date | null;
  }>(
    'SELECT challenge_id, code_hash, attempts, locked_until, expires_at, consumed_at FROM otp_challenges WHERE target = $1 ORDER BY created_at DESC LIMIT 1',
    [normalizedTarget],
  );
  const challenge = challengeRes.rows[0];
  if (!challenge) {
    return { ok: false, status: 400, code: 'OTP_INVALID', message: 'Invalid or expired OTP.' };
  }
  const check = evaluateOtpAttempt(challenge, code);
  if (!check.ok) {
    if (check.reason === 'INVALID' || check.reason === 'LOCKED') {
      const nextLockUntil = check.lockUntil ?? challenge.locked_until ?? null;
      await pool.query(
        'UPDATE otp_challenges SET attempts = attempts + 1, locked_until = COALESCE($1, locked_until) WHERE challenge_id = $2',
        [nextLockUntil, challenge.challenge_id],
      );
      if (check.reason === 'LOCKED' && nextLockUntil) {
        const minsLeft = Math.max(1, Math.ceil((nextLockUntil.getTime() - Date.now()) / 60_000));
        return {
          ok: false,
          status: 429,
          code: 'OTP_LOCKED',
          message: `Too many incorrect OTP attempts. Please try again in ${minsLeft} minute${minsLeft === 1 ? '' : 's'}.`,
        };
      }
    }
    return {
      ok: false,
      status: 400,
      code: `OTP_${check.reason}`,
      message:
        check.reason === 'INVALID'
          ? 'Invalid OTP. Please try again.'
          : 'OTP verification failed. Please request a new code.',
    };
  }
  await pool.query('UPDATE otp_challenges SET consumed_at = NOW() WHERE challenge_id = $1', [
    challenge.challenge_id,
  ]);
  return { ok: true };
}

export function createAuthRouter(deps: AuthRouterDeps): Router {
  const router = Router();
  const { pool, jwtSecret, captcha, notifications, nodeEnv } = deps;

  router.get('/auth/captcha', (_req: Request, res: Response) => {
    res.json(captcha.createChallenge());
  });

  router.post('/auth/register/buyer', async (req: Request, res: Response) => {
    const parsed = buyerRegisterSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'Please check your registration details.' } });
      return;
    }
    const data = parsed.data;
    if (!data.email && !data.mobile) {
      res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'Provide either an email or mobile number.' } });
      return;
    }
    if (data.buyerType === 'CORPORATE' && !data.orgName?.trim()) {
      res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'Organization name is required for corporate buyers.' } });
      return;
    }
    if (!captcha.verifyChallenge(data.captchaId, data.captchaAnswer)) {
      res.status(400).json({ error: { code: 'CAPTCHA_FAILED', message: 'Verification answer was incorrect. Please try again.' } });
      return;
    }

    let otpVerifiedChannel: 'mobile' | 'email' | null = null;
    if (data.otpCode) {
      const resolved = await resolveRegistrationOtpTarget(pool, data.email, data.mobile);
      if (!resolved) {
        res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'Provide either an email or mobile number.' } });
        return;
      }
      const otpResult = await verifyAndConsumeOtp(pool, resolved.target, data.otpCode);
      if (!otpResult.ok) {
        res.status(otpResult.status).json({ error: { code: otpResult.code, message: otpResult.message } });
        return;
      }
      otpVerifiedChannel = resolved.channel;
    }

    let passwordHash: string | null = null;
    if (data.password) {
      const strength = validatePasswordStrength(data.password);
      if (!strength.valid) {
        res.status(400).json({ error: { code: 'WEAK_PASSWORD', message: strength.reason } });
        return;
      }
      passwordHash = await hashPassword(data.password);
    }

    // Generic duplicate check (FR-AUTH-08)
    const dup = await pool.query(
      'SELECT 1 FROM users WHERE ($1::text IS NOT NULL AND email = $1) OR ($2::text IS NOT NULL AND mobile = $2)',
      [data.email ?? null, data.mobile ?? null],
    );
    if (dup.rows.length > 0) {
      res.status(200).json({
        message: 'If your details are eligible, a verification step has been sent.',
      });
      return;
    }

    const userId = crypto.randomUUID();
    try {
      await pool.query(
        `INSERT INTO users (user_id, role, email, email_verified, mobile, mobile_verified, password_hash, display_name, buyer_type, org_name, gstin, city, state, consent_version, consent_at)
         VALUES ($1, 'BUYER', $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, NOW())`,
        [
          userId,
          data.email ?? null,
          otpVerifiedChannel === 'email',
          data.mobile ?? null,
          otpVerifiedChannel === 'mobile',
          passwordHash,
          data.displayName,
          data.buyerType,
          data.orgName ?? null,
          data.gstin ?? null,
          data.city,
          data.state,
          NOTICE_VERSION,
        ],
      );
    } catch (err) {
      if ((err as { code?: string })?.code === '23505') {
        res.status(200).json({
          message: 'If your details are eligible, a verification step has been sent.',
        });
        return;
      }
      throw err;
    }

    const purposes: Array<'ACCOUNT' | 'VERIFICATION' | 'NOTIFICATIONS'> = ['ACCOUNT'];
    if (data.consent.verification) purposes.push('VERIFICATION');
    if (data.consent.notifications) purposes.push('NOTIFICATIONS');
    for (const purpose of purposes) {
      await pool.query(
        'INSERT INTO consent_records (user_id, purpose, notice_version, ip_address) VALUES ($1, $2, $3, $4)',
        [userId, purpose, NOTICE_VERSION, req.ip ?? null],
      );
    }

    await writeAuditLog(pool, {
      actorId: userId,
      actorRole: 'BUYER',
      action: 'USER_REGISTERED',
      targetType: 'USER',
      targetId: userId,
      afterState: { role: 'BUYER', buyerType: data.buyerType },
      ipAddress: req.ip ?? null,
      requestId: req.requestId ?? null,
    });

    const accessToken = signAccessToken(
      { sub: userId, role: 'BUYER', mfaVerified: false },
      jwtSecret,
    );
    const refreshToken = generateRefreshToken();
    const refreshExpires = new Date(Date.now() + REFRESH_TOKEN_TTL_DAYS * 86400_000);
    await pool.query(
      'INSERT INTO refresh_tokens (user_id, token_hash, expires_at) VALUES ($1, $2, $3)',
      [userId, hashToken(refreshToken), refreshExpires],
    );

    res.status(201).json({
      userId,
      role: 'BUYER',
      accessToken,
      refreshToken,
      message: 'Buyer account created! A verification notice has been sent to your email/mobile (check Dev Outbox in development).',
    });
  });

  router.post('/auth/register/seller', async (req: Request, res: Response) => {
    const parsed = sellerRegisterSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'Please check your seller details.' } });
      return;
    }
    const data = parsed.data;
    if (!data.email && !data.mobile) {
      res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'Provide either an email or mobile number.' } });
      return;
    }
    if (data.managedByFlag && (!data.managerName || !data.managerRelation || !data.managerMobile)) {
      res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'Manager name, relationship, and mobile are required.' } });
      return;
    }
    if (!captcha.verifyChallenge(data.captchaId, data.captchaAnswer)) {
      res.status(400).json({ error: { code: 'CAPTCHA_FAILED', message: 'Verification answer was incorrect. Please try again.' } });
      return;
    }

    let otpVerifiedChannel: 'mobile' | 'email' | null = null;
    if (data.otpCode) {
      const resolved = await resolveRegistrationOtpTarget(pool, data.email, data.mobile);
      if (!resolved) {
        res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'Provide either an email or mobile number.' } });
        return;
      }
      const otpResult = await verifyAndConsumeOtp(pool, resolved.target, data.otpCode);
      if (!otpResult.ok) {
        res.status(otpResult.status).json({ error: { code: otpResult.code, message: otpResult.message } });
        return;
      }
      otpVerifiedChannel = resolved.channel;
    }

    let passwordHash: string | null = null;
    if (data.password) {
      const strength = validatePasswordStrength(data.password);
      if (!strength.valid) {
        res.status(400).json({ error: { code: 'WEAK_PASSWORD', message: strength.reason } });
        return;
      }
      passwordHash = await hashPassword(data.password);
    }

    const dup = await pool.query(
      'SELECT 1 FROM users WHERE ($1::text IS NOT NULL AND email = $1) OR ($2::text IS NOT NULL AND mobile = $2)',
      [data.email ?? null, data.mobile ?? null],
    );
    if (dup.rows.length > 0) {
      res.status(200).json({
        message: 'If your details are eligible, a verification step has been sent.',
      });
      return;
    }

    const userId = crypto.randomUUID();
    try {
      await pool.query(
        `INSERT INTO users (user_id, role, email, email_verified, mobile, mobile_verified, password_hash, display_name, dob, gender, city, state, consent_version, consent_at)
         VALUES ($1, 'SELLER', $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, NOW())`,
        [
          userId,
          data.email ?? null,
          otpVerifiedChannel === 'email',
          data.mobile ?? null,
          otpVerifiedChannel === 'mobile',
          passwordHash,
          data.displayName,
          data.dob,
          data.gender ?? null,
          data.city,
          data.state,
          NOTICE_VERSION,
        ],
      );
    } catch (err) {
      if ((err as { code?: string })?.code === '23505') {
        res.status(200).json({
          message: 'If your details are eligible, a verification step has been sent.',
        });
        return;
      }
      throw err;
    }

    await pool.query(
      `INSERT INTO seller_profiles (seller_id, verification_state, city, state, managed_by_flag, manager_name, manager_relation, manager_mobile, manager_consent_at)
       VALUES ($1, 'DRAFT', $2, $3, $4, $5, $6, $7, $8)`,
      [
        userId,
        data.city,
        data.state,
        data.managedByFlag,
        data.managerName ?? null,
        data.managerRelation ?? null,
        data.managerMobile ?? null,
        data.managedByFlag ? new Date() : null,
      ],
    );

    await pool.query(
      'INSERT INTO consent_records (user_id, purpose, notice_version, ip_address) VALUES ($1, $2, $3, $4)',
      [userId, 'ACCOUNT', NOTICE_VERSION, req.ip ?? null],
    );

    await writeAuditLog(pool, {
      actorId: userId,
      actorRole: 'SELLER_OTHER',
      action: 'SELLER_DRAFT_CREATED',
      targetType: 'SELLER_PROFILE',
      targetId: userId,
      afterState: { verificationState: 'DRAFT', managedByFlag: data.managedByFlag },
      ipAddress: req.ip ?? null,
      requestId: req.requestId ?? null,
    });

    const accessToken = signAccessToken(
      { sub: userId, role: 'SELLER_OTHER', mfaVerified: false },
      jwtSecret,
    );
    const refreshToken = generateRefreshToken();
    const refreshExpires = new Date(Date.now() + REFRESH_TOKEN_TTL_DAYS * 86400_000);
    await pool.query(
      'INSERT INTO refresh_tokens (user_id, token_hash, expires_at) VALUES ($1, $2, $3)',
      [userId, hashToken(refreshToken), refreshExpires],
    );

    res.status(201).json({
      userId,
      role: 'SELLER',
      verificationState: 'DRAFT',
      accessToken,
      refreshToken,
    });
  });

  router.get('/auth/seller/draft', async (req: Request, res: Response) => {
    if (!req.authUser) {
      res.status(401).json({ error: { code: 'UNAUTHORIZED', message: 'Please log in to view your draft.' } });
      return;
    }
    if (req.authUser.role !== 'SELLER_OTHER' && req.authUser.role !== 'SELLER_APPROVED') {
      res.status(403).json({ error: { code: 'FORBIDDEN', message: 'Seller access required.' } });
      return;
    }
    const result = await pool.query<{
      display_name: string;
      dob: string | null;
      gender: string | null;
      city: string | null;
      state: string | null;
      mobile: string | null;
      email: string | null;
      managed_by_flag: boolean;
      manager_name: string | null;
      manager_relation: string | null;
      manager_mobile: string | null;
      verification_state: string;
    }>(
      `SELECT u.display_name, TO_CHAR(u.dob, 'YYYY-MM-DD') AS dob, u.gender, COALESCE(sp.city, u.city) AS city, COALESCE(sp.state, u.state) AS state,
              u.mobile, u.email, sp.managed_by_flag, sp.manager_name, sp.manager_relation, sp.manager_mobile, sp.verification_state
       FROM users u
       JOIN seller_profiles sp ON sp.seller_id = u.user_id
       WHERE u.user_id = $1`,
      [req.authUser.userId],
    );
    const row = result.rows[0];
    if (!row) {
      res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Seller profile not found.' } });
      return;
    }
    res.status(200).json({
      displayName: row.display_name,
      dob: row.dob ?? '',
      gender: row.gender ?? '',
      city: row.city ?? '',
      state: row.state ?? '',
      mobile: row.mobile ?? '',
      email: row.email ?? '',
      managedByFlag: row.managed_by_flag,
      managerName: row.manager_name ?? '',
      managerRelation: row.manager_relation ?? '',
      managerMobile: row.manager_mobile ?? '',
      verificationState: row.verification_state,
      isManagerSession: Boolean(req.authUser.onBehalfOfId),
    });
  });

  router.put('/auth/seller/draft', async (req: Request, res: Response) => {
    if (!req.authUser) {
      res.status(401).json({ error: { code: 'UNAUTHORIZED', message: 'Please log in to update your draft.' } });
      return;
    }
    if (req.authUser.role !== 'SELLER_OTHER' && req.authUser.role !== 'SELLER_APPROVED') {
      res.status(403).json({ error: { code: 'FORBIDDEN', message: 'Seller access required.' } });
      return;
    }
    const parsed = sellerRegisterSchema
      .omit({ captchaId: true, captchaAnswer: true, consent: true, password: true })
      .partial()
      .safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'Please check your seller draft details.' } });
      return;
    }
    const data = parsed.data;
    await pool.query(
      `UPDATE users
       SET display_name = COALESCE($1, display_name),
           dob = COALESCE($2, dob),
           gender = COALESCE($3, gender),
           city = COALESCE($4, city),
           state = COALESCE($5, state),
           updated_at = NOW()
       WHERE user_id = $6`,
      [
        data.displayName ?? null,
        data.dob ?? null,
        data.gender ?? null,
        data.city ?? null,
        data.state ?? null,
        req.authUser.userId,
      ],
    );
    const spRes = await pool.query<{ verification_state: string }>(
      `UPDATE seller_profiles
       SET city = COALESCE($1, city),
           state = COALESCE($2, state),
           managed_by_flag = COALESCE($3, managed_by_flag),
           manager_name = COALESCE($4, manager_name),
           manager_relation = COALESCE($5, manager_relation),
           manager_mobile = COALESCE($6, manager_mobile),
           updated_at = NOW()
       WHERE seller_id = $7
       RETURNING verification_state`,
      [
        data.city ?? null,
        data.state ?? null,
        data.managedByFlag ?? null,
        data.managerName ?? null,
        data.managerRelation ?? null,
        data.managerMobile ?? null,
        req.authUser.userId,
      ],
    );
    await writeAuditLog(pool, {
      actorId: req.authUser.userId,
      onBehalfOfId: req.authUser.onBehalfOfId ?? null,
      actorRole: req.authUser.role,
      action: 'SELLER_DRAFT_UPDATED',
      targetType: 'SELLER_PROFILE',
      targetId: req.authUser.userId,
      afterState: { city: data.city, state: data.state, managedByFlag: data.managedByFlag },
      ipAddress: req.ip ?? null,
      requestId: req.requestId ?? null,
    });
    res.status(200).json({
      verificationState: spRes.rows[0]?.verification_state ?? 'DRAFT',
      message: 'Seller draft updated.',
    });
  });

  router.post('/auth/otp/request', async (req: Request, res: Response) => {
    const target = normalizeOtpTarget(String(req.body?.target ?? ''));
    if (!target) {
      res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'Mobile or email is required.' } });
      return;
    }

    const lockRes = await pool.query<{ locked_until: Date | null }>(
      'SELECT locked_until FROM otp_challenges WHERE target = $1 AND locked_until > NOW() ORDER BY created_at DESC LIMIT 1',
      [target],
    );
    const activeLock = lockRes.rows[0]?.locked_until;
    if (activeLock) {
      const minsLeft = Math.max(1, Math.ceil((activeLock.getTime() - Date.now()) / 60_000));
      res.status(429).json({
        error: {
          code: 'OTP_LOCKED',
          message: `Too many incorrect OTP attempts. Please try again in ${minsLeft} minute${minsLeft === 1 ? '' : 's'}.`,
        },
      });
      return;
    }

    const genericMsg = 'If this contact can be used, you will receive a verification code.';
    const purpose = req.body?.purpose === 'LOGIN' ? 'LOGIN' : 'REGISTER';
    const managerMatch = await pool.query(
      'SELECT 1 FROM seller_profiles WHERE managed_by_flag = TRUE AND manager_mobile = $1 LIMIT 1',
      [target],
    );
    if (purpose === 'LOGIN') {
      const existing = await pool.query(
        'SELECT 1 FROM users WHERE (LOWER(email) = LOWER($1) OR mobile = $1) AND account_status = $2 LIMIT 1',
        [target, 'ACTIVE'],
      );
      if (existing.rows.length === 0 && managerMatch.rows.length === 0) {
        res.status(200).json({ message: genericMsg });
        return;
      }
    } else if (managerMatch.rows.length === 0) {
      const existing = await pool.query(
        'SELECT 1 FROM users WHERE LOWER(email) = LOWER($1) OR mobile = $1',
        [target],
      );
      if (existing.rows.length > 0) {
        res.status(200).json({ message: genericMsg });
        return;
      }
    }

    const code = generateOtpCode();
    const expiresAt = new Date(Date.now() + OTP_EXPIRY_MINUTES * 60_000);
    const inserted = await pool.query<{ challenge_id: string }>(
      'INSERT INTO otp_challenges (target, code_hash, expires_at) VALUES ($1, $2, $3) RETURNING challenge_id',
      [target, hashToken(code), expiresAt],
    );
    try {
      if (target.includes('@')) {
        const { htmlBody, textBody } = renderAccessibleEmail(
          'Your PRISM Verification Code',
          'Your PRISM Email Verification Code',
          [
            `Your 6-digit verification code (OTP) is: ${code}`,
            `Enter this code within ${OTP_EXPIRY_MINUTES} minutes to verify your email address.`,
            'If you did not request this code, you can safely ignore this email.',
          ],
        );
        await notifications.sendEmail(target, 'Your PRISM Verification Code', textBody, htmlBody);
      } else {
        await notifications.sendSms(target, `Your Prism OTP is ${code}. Valid for 5 minutes.`);
      }
    } catch (err) {
      const challengeId = inserted.rows[0]?.challenge_id;
      if (challengeId) {
        await pool.query('DELETE FROM otp_challenges WHERE challenge_id = $1', [challengeId]).catch(() => {});
      }
      const message = err instanceof Error ? err.message : 'Failed to deliver verification code.';
      res.status(502).json({ error: { code: 'OTP_DELIVERY_FAILED', message } });
      return;
    }
    res.status(200).json({ message: genericMsg });
  });

  router.post('/auth/otp/verify', async (req: Request, res: Response) => {
    const target = normalizeOtpTarget(String(req.body?.target ?? ''));
    const code = String(req.body?.code ?? '').trim();
    const result = await verifyAndConsumeOtp(pool, target, code);
    if (!result.ok) {
      res.status(result.status).json({ error: { code: result.code, message: result.message } });
      return;
    }
    res.status(200).json({ verified: true });
  });

  router.post('/auth/otp/login', async (req: Request, res: Response) => {
    const target = normalizeOtpTarget(String(req.body?.target ?? req.body?.email ?? req.body?.mobile ?? ''));
    const otpCode = String(req.body?.otpCode ?? '').trim();
    if (!target || !otpCode) {
      res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'Email or mobile number and OTP code are required.' } });
      return;
    }
    const otpResult = await verifyAndConsumeOtp(pool, target, otpCode);
    if (!otpResult.ok) {
      res.status(otpResult.status).json({ error: { code: otpResult.code, message: otpResult.message } });
      return;
    }

    const userRes = await pool.query<{
      user_id: string;
      role: 'ADMIN' | 'BUYER' | 'SELLER';
      account_status: string;
    }>(
      'SELECT user_id, role, account_status FROM users WHERE LOWER(email) = LOWER($1) OR mobile = $1 LIMIT 1',
      [target],
    );
    const user = userRes.rows[0];
    if (!user || user.account_status !== 'ACTIVE' || user.role === 'ADMIN') {
      res.status(401).json({ error: { code: 'INVALID_CREDENTIALS', message: 'Invalid OTP login or admin account must use email and password.' } });
      return;
    }

    let rbacRole: RbacRole = user.role === 'BUYER' ? 'BUYER' : 'SELLER_OTHER';
    let verificationState: string | undefined;
    if (user.role === 'SELLER') {
      const spRes = await pool.query<{ verification_state: string }>(
        'SELECT verification_state FROM seller_profiles WHERE seller_id = $1',
        [user.user_id],
      );
      verificationState = spRes.rows[0]?.verification_state;
      if (verificationState === 'APPROVED') {
        rbacRole = 'SELLER_APPROVED';
      }
    }

    const accessToken = signAccessToken(
      { sub: user.user_id, role: rbacRole, mfaVerified: false },
      jwtSecret,
    );
    const refreshToken = generateRefreshToken();
    const refreshExpires = new Date(Date.now() + REFRESH_TOKEN_TTL_DAYS * 86400_000);
    await pool.query(
      'INSERT INTO refresh_tokens (user_id, token_hash, expires_at) VALUES ($1, $2, $3)',
      [user.user_id, hashToken(refreshToken), refreshExpires],
    );

    await writeAuditLog(pool, {
      actorId: user.user_id,
      actorRole: rbacRole,
      action: 'LOGIN_SUCCESS',
      targetType: 'USER',
      targetId: user.user_id,
      ipAddress: req.ip ?? null,
      requestId: req.requestId ?? null,
    });

    res.status(200).json({
      accessToken,
      refreshToken,
      role: rbacRole,
      userId: user.user_id,
      verificationState,
    });
  });

  router.post('/auth/login', async (req: Request, res: Response) => {
    const email = String(req.body?.email ?? '').trim().toLowerCase();
    const password = String(req.body?.password ?? '');
    const ip = req.ip ?? 'unknown';

    const retryAfter = await checkRateLimit(pool, email, ip);
    if (retryAfter !== null) {
      const mins = Math.max(1, Math.ceil(retryAfter / 60));
      res.setHeader('Retry-After', String(retryAfter));
      res.status(429).json({
        error: {
          code: 'RATE_LIMITED',
          message: `Too many failed login attempts. Please try again in ${mins} minute${mins === 1 ? '' : 's'}.`,
        },
      });
      return;
    }

    const userRes = await pool.query<{
      user_id: string;
      role: 'ADMIN' | 'BUYER' | 'SELLER';
      admin_scope?: AdminScope | null;
      password_hash: string | null;
      account_status: string;
    }>(
      'SELECT user_id, role, password_hash, account_status, admin_scope FROM users WHERE LOWER(email) = $1',
      [email],
    );
    const user = userRes.rows[0];
    const passwordOk = user?.password_hash ? await verifyPassword(user.password_hash, password) : false;

    if (!user || !passwordOk || user.account_status !== 'ACTIVE') {
      await pool.query(
        'INSERT INTO login_attempts (account_key, ip_address, succeeded) VALUES ($1, $2, FALSE)',
        [email, ip],
      );
      await writeAuditLog(pool, {
        actorId: user?.user_id ?? null,
        actorRole: user?.role ?? 'GUEST',
        action: 'LOGIN_FAILED',
        targetType: 'USER',
        targetId: user?.user_id ?? email,
        ipAddress: ip,
        requestId: req.requestId ?? null,
      });
      res.status(401).json({ error: { code: 'INVALID_CREDENTIALS', message: 'Invalid email or password.' } });
      return;
    }

    let rbacRole: RbacRole = user.role === 'ADMIN' ? 'ADMIN' : user.role === 'BUYER' ? 'BUYER' : 'SELLER_OTHER';
    let verificationState: string | undefined;
    if (user.role === 'SELLER') {
      const spRes = await pool.query<{ verification_state: string }>(
        'SELECT verification_state FROM seller_profiles WHERE seller_id = $1',
        [user.user_id],
      );
      verificationState = spRes.rows[0]?.verification_state;
      if (verificationState === 'APPROVED') {
        rbacRole = 'SELLER_APPROVED';
      }
    }

    const accessToken = signAccessToken(
      { sub: user.user_id, role: rbacRole, mfaVerified: user.role === 'ADMIN' },
      jwtSecret,
    );
    const refreshToken = generateRefreshToken();
    const refreshExpires = new Date(Date.now() + REFRESH_TOKEN_TTL_DAYS * 86400_000);
    await pool.query(
      'INSERT INTO refresh_tokens (user_id, token_hash, expires_at) VALUES ($1, $2, $3)',
      [user.user_id, hashToken(refreshToken), refreshExpires],
    );

    await writeAuditLog(pool, {
      actorId: user.user_id,
      actorRole: rbacRole,
      action: 'LOGIN_SUCCESS',
      targetType: 'USER',
      targetId: user.user_id,
      ipAddress: ip,
      requestId: req.requestId ?? null,
    });

    const adminScope: AdminScope | null =
      user.role === 'ADMIN' ? (user.admin_scope ?? 'SUPER_ADMIN') : null;

    res.status(200).json({
      accessToken,
      refreshToken,
      role: rbacRole,
      userId: user.user_id,
      verificationState,
      adminScope,
    });
  });

  router.post('/auth/manager/login', async (req: Request, res: Response) => {
    const mobile = String(req.body?.mobile ?? '').trim();
    const otpCode = String(req.body?.otpCode ?? '').trim();
    if (!mobile || !otpCode) {
      res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'Manager mobile and OTP code are required.' } });
      return;
    }
    const otpResult = await verifyAndConsumeOtp(pool, mobile, otpCode);
    if (!otpResult.ok) {
      res.status(otpResult.status).json({ error: { code: otpResult.code, message: otpResult.message } });
      return;
    }

    const sellerRes = await pool.query<{
      user_id: string;
      account_status: string;
      verification_state: string;
      manager_name: string | null;
    }>(
      `SELECT u.user_id, u.account_status, sp.verification_state, sp.manager_name
       FROM seller_profiles sp
       JOIN users u ON u.user_id = sp.seller_id
       WHERE sp.managed_by_flag = TRUE AND sp.manager_mobile = $1
       ORDER BY sp.created_at DESC
       LIMIT 1`,
      [mobile],
    );
    const seller = sellerRes.rows[0];
    if (!seller || seller.account_status !== 'ACTIVE') {
      res.status(401).json({ error: { code: 'INVALID_CREDENTIALS', message: 'No active managed seller account found for this mobile.' } });
      return;
    }

    const rbacRole: RbacRole = seller.verification_state === 'APPROVED' ? 'SELLER_APPROVED' : 'SELLER_OTHER';
    const accessToken = signAccessToken(
      { sub: seller.user_id, role: rbacRole, onBehalfOfId: seller.user_id, mfaVerified: false },
      jwtSecret,
    );
    const refreshToken = generateRefreshToken();
    const refreshExpires = new Date(Date.now() + REFRESH_TOKEN_TTL_DAYS * 86400_000);
    await pool.query(
      'INSERT INTO refresh_tokens (user_id, token_hash, expires_at) VALUES ($1, $2, $3)',
      [seller.user_id, hashToken(refreshToken), refreshExpires],
    );

    await writeAuditLog(pool, {
      actorId: seller.user_id,
      onBehalfOfId: seller.user_id,
      actorRole: rbacRole,
      action: 'MANAGER_LOGIN_SUCCESS',
      targetType: 'USER',
      targetId: seller.user_id,
      afterState: { managerMobile: mobile, managerName: seller.manager_name },
      ipAddress: req.ip ?? null,
      requestId: req.requestId ?? null,
    });

    res.status(200).json({
      accessToken,
      refreshToken,
      role: rbacRole,
      userId: seller.user_id,
      onBehalfOfId: seller.user_id,
      verificationState: seller.verification_state,
    });
  });

  router.post('/auth/refresh', async (req: Request, res: Response) => {
    const refreshToken = String(req.body?.refreshToken ?? '').trim();
    if (!refreshToken) {
      res.status(401).json({ error: { code: 'UNAUTHORIZED', message: 'Refresh token is required.' } });
      return;
    }
    const tokenRes = await pool.query<{ token_id: string; user_id: string }>(
      'SELECT token_id, user_id FROM refresh_tokens WHERE token_hash = $1 AND revoked_at IS NULL AND expires_at > NOW()',
      [hashToken(refreshToken)],
    );
    const currentToken = tokenRes.rows[0];
    if (!currentToken) {
      res.status(401).json({ error: { code: 'UNAUTHORIZED', message: 'Invalid or expired refresh token.' } });
      return;
    }
    const userId = currentToken.user_id;
    const userRes = await pool.query<{ role: 'ADMIN' | 'BUYER' | 'SELLER'; account_status: string }>(
      'SELECT role, account_status FROM users WHERE user_id = $1',
      [userId],
    );
    const user = userRes.rows[0];
    if (!user || user.account_status !== 'ACTIVE') {
      res.status(401).json({ error: { code: 'UNAUTHORIZED', message: 'Account is inactive.' } });
      return;
    }
    let rbacRole: RbacRole = user.role === 'ADMIN' ? 'ADMIN' : user.role === 'BUYER' ? 'BUYER' : 'SELLER_OTHER';
    if (user.role === 'SELLER') {
      const spRes = await pool.query<{ verification_state: string }>(
        'SELECT verification_state FROM seller_profiles WHERE seller_id = $1',
        [userId],
      );
      if (spRes.rows[0]?.verification_state === 'APPROVED') {
        rbacRole = 'SELLER_APPROVED';
      }
    }

    const nextRefreshToken = generateRefreshToken();
    const refreshExpires = new Date(Date.now() + REFRESH_TOKEN_TTL_DAYS * 86400_000);
    const nextTokenId = crypto.randomUUID();
    await pool.query(
      'INSERT INTO refresh_tokens (token_id, user_id, token_hash, expires_at) VALUES ($1, $2, $3, $4)',
      [nextTokenId, userId, hashToken(nextRefreshToken), refreshExpires],
    );
    await pool.query(
      'UPDATE refresh_tokens SET revoked_at = NOW(), replaced_by = $1 WHERE token_id = $2',
      [nextTokenId, currentToken.token_id],
    );

    const accessToken = signAccessToken(
      {
        sub: userId,
        role: rbacRole,
        onBehalfOfId: req.authUser?.onBehalfOfId ?? null,
        mfaVerified: user.role === 'ADMIN',
      },
      jwtSecret,
    );
    res.status(200).json({ accessToken, refreshToken: nextRefreshToken });
  });

  router.post('/auth/logout', async (req: Request, res: Response) => {
    const refreshToken = String(req.body?.refreshToken ?? '');
    if (refreshToken) {
      await pool.query('UPDATE refresh_tokens SET revoked_at = NOW() WHERE token_hash = $1', [
        hashToken(refreshToken),
      ]);
    }
    await writeAuditLog(pool, {
      actorId: req.authUser?.userId ?? null,
      actorRole: req.authUser?.role ?? 'GUEST',
      action: 'LOGOUT',
      targetType: 'USER',
      targetId: req.authUser?.userId ?? 'anonymous',
      ipAddress: req.ip ?? null,
      requestId: req.requestId ?? null,
    });
    res.status(200).json({ message: 'Logged out.' });
  });

  router.get('/settings/consent', async (req: Request, res: Response) => {
    if (!req.authUser) {
      res.status(401).json({ error: { code: 'UNAUTHORIZED', message: 'Please log in to view consent settings.' } });
      return;
    }
    const rows = await pool.query(
      'SELECT consent_id, purpose, notice_version, granted_at, withdrawn_at FROM consent_records WHERE user_id = $1 ORDER BY granted_at DESC',
      [req.authUser.userId],
    );
    res.json({ consents: rows.rows });
  });

  router.post('/settings/consent/withdraw', async (req: Request, res: Response) => {
    if (!req.authUser) {
      res.status(401).json({ error: { code: 'UNAUTHORIZED', message: 'Please log in to update consent.' } });
      return;
    }
    const purpose = String(req.body?.purpose ?? '');
    await pool.query(
      'UPDATE consent_records SET withdrawn_at = NOW() WHERE user_id = $1 AND purpose = $2 AND withdrawn_at IS NULL',
      [req.authUser.userId, purpose],
    );
    await writeAuditLog(pool, {
      actorId: req.authUser.userId,
      actorRole: req.authUser.role,
      action: 'CONSENT_WITHDRAWN',
      targetType: 'CONSENT',
      targetId: `${req.authUser.userId}:${purpose}`,
      ipAddress: req.ip ?? null,
      requestId: req.requestId ?? null,
    });
    res.json({ message: 'Consent withdrawn.' });
  });

  router.get('/auth/authorize', async (req: Request, res: Response) => {
    const rawCap = String(req.query.capability ?? '');
    if (!ALL_CAPABILITIES.includes(rawCap as Capability)) {
      res.status(400).json({ error: { code: 'INVALID_CAPABILITY', message: 'Unknown capability.' } });
      return;
    }
    const capability = rawCap as Capability;
    const role: RbacRole = req.authUser?.role ?? 'GUEST';
    const isSellerSelf = role === 'SELLER_APPROVED' || role === 'SELLER_OTHER';
    const capAllowed = authorize(role, capability, {
      isOwner: isSellerSelf,
      isDraftOnly: role === 'SELLER_OTHER',
    });
    const scopeAllowed =
      role !== 'ADMIN' || isAdminScopeAllowedForCapability(capability, req.authUser?.adminScope);
    const allowed = capAllowed && scopeAllowed;
    if (!allowed) {
      await writeAuditLog(pool, {
        actorId: req.authUser?.userId ?? null,
        onBehalfOfId: req.authUser?.onBehalfOfId ?? null,
        actorRole:
          role === 'ADMIN' && req.authUser?.adminScope ? `ADMIN:${req.authUser.adminScope}` : role,
        action: `RBAC_DENIED:${capability}`,
        targetType: 'PAGE',
        targetId: String(req.query.path ?? req.path),
        ipAddress: req.ip ?? null,
        requestId: req.requestId ?? null,
        userAgent: req.header('user-agent') ?? null,
      }).catch(() => {});
      res.status(403).json({
        error: {
          code: 'FORBIDDEN',
          message: 'You do not have permission to access this page.',
        },
      });
      return;
    }
    res.status(200).json(
      role === 'ADMIN'
        ? { allowed: true, role, adminScope: req.authUser?.adminScope ?? 'SUPER_ADMIN' }
        : { allowed: true, role },
    );
  });

  router.post('/auth/password-reset/request', async (req: Request, res: Response) => {
    const email = String(req.body?.email ?? '').trim().toLowerCase();
    if (!email) {
      res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'Email is required.' } });
      return;
    }
    const userRes = await pool.query<{ user_id: string }>(
      'SELECT user_id FROM users WHERE LOWER(email) = $1 AND account_status = $2',
      [email, 'ACTIVE'],
    );
    const user = userRes.rows[0];
    if (user) {
      const rawToken = generateRefreshToken();
      const expiresAt = new Date(Date.now() + 30 * 60_000);
      await pool.query(
        'INSERT INTO password_resets (user_id, token_hash, expires_at) VALUES ($1, $2, $3)',
        [user.user_id, hashToken(rawToken), expiresAt],
      );
      const origin = req.header('origin') ?? 'http://localhost:5173';
      const resetLink = `${origin}/reset-password?token=${encodeURIComponent(rawToken)}`;
      await notifications.sendEmail(
        email,
        'Reset your Prism password',
        `Open this single-use link within 30 minutes to reset your password: ${resetLink}`,
      );
      await writeAuditLog(pool, {
        actorId: user.user_id,
        actorRole: 'GUEST',
        action: 'PASSWORD_RESET_REQUESTED',
        targetType: 'USER',
        targetId: user.user_id,
        ipAddress: req.ip ?? null,
        requestId: req.requestId ?? null,
      });
    }
    res.status(200).json({
      message: 'If an account exists for that email, a password reset link has been sent.',
    });
  });

  router.get('/auth/password-reset/validate', async (req: Request, res: Response) => {
    const token = String(req.query.token ?? '').trim();
    if (!token) {
      res.status(400).json({ error: { code: 'RESET_TOKEN_INVALID', message: 'This password reset link is invalid.' } });
      return;
    }
    const row = await pool.query(
      'SELECT reset_id FROM password_resets WHERE token_hash = $1 AND used_at IS NULL AND expires_at > NOW()',
      [hashToken(token)],
    );
    if (row.rows.length === 0) {
      res.status(400).json({
        error: {
          code: 'RESET_TOKEN_INVALID',
          message: 'This password reset link has expired or has already been used.',
        },
      });
      return;
    }
    res.status(200).json({ valid: true });
  });

  router.post('/auth/password-reset/confirm', async (req: Request, res: Response) => {
    const token = String(req.body?.token ?? '').trim();
    const newPassword = String(req.body?.newPassword ?? '');
    if (!token || !newPassword) {
      res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'Reset token and new password are required.' } });
      return;
    }
    const strength = validatePasswordStrength(newPassword);
    if (!strength.valid) {
      res.status(400).json({ error: { code: 'WEAK_PASSWORD', message: strength.reason } });
      return;
    }
    const usedRes = await pool.query<{ user_id: string }>(
      `UPDATE password_resets
       SET used_at = NOW()
       WHERE token_hash = $1 AND used_at IS NULL AND expires_at > NOW()
       RETURNING user_id`,
      [hashToken(token)],
    );
    const userId = usedRes.rows[0]?.user_id;
    if (!userId) {
      res.status(400).json({
        error: {
          code: 'RESET_TOKEN_INVALID',
          message: 'This password reset link has expired or has already been used.',
        },
      });
      return;
    }
    const passwordHash = await hashPassword(newPassword);
    await pool.query('UPDATE users SET password_hash = $1, updated_at = NOW() WHERE user_id = $2', [
      passwordHash,
      userId,
    ]);
    await writeAuditLog(pool, {
      actorId: userId,
      actorRole: 'GUEST',
      action: 'PASSWORD_RESET_COMPLETED',
      targetType: 'USER',
      targetId: userId,
      ipAddress: req.ip ?? null,
      requestId: req.requestId ?? null,
    });
    res.status(200).json({ message: 'Password updated successfully. You can now log in.' });
  });

  if (nodeEnv !== 'production') {
    router.get('/dev/outbox', (_req: Request, res: Response) => {
      res.json({ messages: notifications.listOutbox() });
    });
  }

  router.get('/auth/me', async (req: Request, res: Response) => {
    if (!req.authUser) {
      res.status(401).json({ error: { code: 'UNAUTHORIZED', message: 'Authentication required.' } });
      return;
    }
    const userRes = await pool.query<{
      user_id: string;
      role: string;
      admin_scope: string | null;
      display_name: string;
      email: string | null;
      mobile: string | null;
      city: string | null;
      state: string | null;
      account_status: string;
      verification_state: string | null;
      slug: string | null;
      headline: string | null;
      availability_status: string | null;
      avatar_media_id: string | null;
    }>(
      `SELECT u.user_id, u.role, u.admin_scope, u.display_name, u.email, u.mobile,
              COALESCE(sp.city, u.city) AS city,
              COALESCE(sp.state, u.state) AS state,
              u.account_status,
              sp.verification_state,
              sp.slug,
              sp.headline,
              sp.availability_status,
              (SELECT m.media_id
               FROM media_assets m
               WHERE m.owner_id = u.user_id AND m.kind = 'PHOTO' AND m.status <> 'REMOVED'
               ORDER BY m.created_at DESC
               LIMIT 1) AS avatar_media_id
       FROM users u
       LEFT JOIN seller_profiles sp ON sp.seller_id = u.user_id
       WHERE u.user_id = $1`,
      [req.authUser.userId],
    );
    const u = userRes.rows[0];
    if (!u) {
      res.status(404).json({ error: { code: 'NOT_FOUND', message: 'User account not found.' } });
      return;
    }
    res.json({
      user: {
        userId: u.user_id,
        role: u.role,
        adminScope: u.admin_scope,
        displayName: u.display_name,
        email: u.email,
        mobile: u.mobile,
        city: u.city ?? '',
        state: u.state ?? '',
        accountStatus: u.account_status,
        verificationState: u.verification_state,
        slug: u.slug,
        headline: u.headline ?? '',
        availabilityStatus: u.availability_status,
        avatarUrl: u.avatar_media_id ? `/api/media/${u.avatar_media_id}` : null,
      },
    });
  });

  router.patch('/auth/me', async (req: Request, res: Response) => {
    if (!req.authUser) {
      res.status(401).json({ error: { code: 'UNAUTHORIZED', message: 'Authentication required.' } });
      return;
    }
    const patchSchema = z.object({
      displayName: z.string().trim().min(1).max(100),
      city: z.string().trim().max(80).optional(),
      state: z.string().trim().max(80).optional(),
    });
    const parsed = patchSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'Please enter a valid display name and location.' } });
      return;
    }
    const { displayName, city, state } = parsed.data;
    await pool.query(
      `UPDATE users
       SET display_name = $1,
           city = COALESCE($2, city),
           state = COALESCE($3, state),
           updated_at = NOW()
       WHERE user_id = $4`,
      [displayName, city ?? null, state ?? null, req.authUser.userId],
    );
    if (req.authUser.role === 'SELLER_APPROVED' || req.authUser.role === 'SELLER_OTHER') {
      await pool
        .query(
          `UPDATE seller_profiles
           SET city = COALESCE($1, city),
               state = COALESCE($2, state),
               updated_at = NOW()
           WHERE seller_id = $3`,
          [city ?? null, state ?? null, req.authUser.userId],
        )
        .catch(() => {});
    }
    res.json({ updated: true, displayName, city: city ?? '', state: state ?? '' });
  });

  return router;
}
