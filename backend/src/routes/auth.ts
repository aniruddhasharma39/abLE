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
import { verifyTotpCode } from '../auth/mfa.js';
import type { CaptchaProvider } from '../auth/captcha.js';
import type { NotificationProvider } from '../notifications/provider.js';
import { writeAuditLog } from '../audit/logger.js';
import type { RbacRole } from '../rbac/matrix.js';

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
  const acctRes = await pool.query<{ count: string }>(
    'SELECT COUNT(*)::text AS count FROM login_attempts WHERE account_key = $1 AND succeeded = FALSE AND attempted_at > $2',
    [accountKey, oneHourAgo],
  );
  if (Number(acctRes.rows[0]?.count ?? 0) >= 10) return 3600;

  const ipRes = await pool.query<{ count: string }>(
    'SELECT COUNT(*)::text AS count FROM login_attempts WHERE ip_address = $1 AND succeeded = FALSE AND attempted_at > $2',
    [ip, oneHourAgo],
  );
  if (Number(ipRes.rows[0]?.count ?? 0) >= 30) return 3600;
  return null;
}

async function verifyAndConsumeOtp(
  pool: Pool,
  target: string,
  code: string,
): Promise<{ ok: true } | { ok: false; status: number; code: string; message: string }> {
  const challengeRes = await pool.query<{
    challenge_id: string;
    code_hash: string;
    attempts: number;
    locked_until: Date | null;
    expires_at: Date;
    consumed_at: Date | null;
  }>(
    'SELECT challenge_id, code_hash, attempts, locked_until, expires_at, consumed_at FROM otp_challenges WHERE target = $1 ORDER BY created_at DESC LIMIT 1',
    [target],
  );
  const challenge = challengeRes.rows[0];
  if (!challenge) {
    return { ok: false, status: 400, code: 'OTP_INVALID', message: 'Invalid or expired OTP.' };
  }
  const check = evaluateOtpAttempt(challenge, code);
  if (!check.ok) {
    if (check.reason === 'INVALID' || check.reason === 'LOCKED') {
      await pool.query(
        'UPDATE otp_challenges SET attempts = attempts + 1, locked_until = $1 WHERE challenge_id = $2',
        [check.lockUntil ?? null, challenge.challenge_id],
      );
    }
    return {
      ok: false,
      status: check.reason === 'LOCKED' ? 429 : 400,
      code: `OTP_${check.reason}`,
      message: 'OTP verification failed. Please request a new code.',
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

    if (data.otpCode) {
      const otpTarget = (data.mobile ?? data.email)!;
      const otpResult = await verifyAndConsumeOtp(pool, otpTarget, data.otpCode);
      if (!otpResult.ok) {
        res.status(otpResult.status).json({ error: { code: otpResult.code, message: otpResult.message } });
        return;
      }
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

    const userRes = await pool.query<{ user_id: string }>(
      `INSERT INTO users (role, email, mobile, password_hash, display_name, buyer_type, org_name, gstin, city, state, consent_version, consent_at)
       VALUES ('BUYER', $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, NOW())
       RETURNING user_id`,
      [
        data.email ?? null,
        data.mobile ?? null,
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
    const userId = userRes.rows[0]!.user_id;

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
      message: 'Buyer account created.',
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

    const userRes = await pool.query<{ user_id: string }>(
      `INSERT INTO users (role, email, mobile, password_hash, display_name, dob, gender, city, state, consent_version, consent_at)
       VALUES ('SELLER', $1, $2, $3, $4, $5, $6, $7, $8, $9, NOW())
       RETURNING user_id`,
      [
        data.email ?? null,
        data.mobile ?? null,
        passwordHash,
        data.displayName,
        data.dob,
        data.gender ?? null,
        data.city,
        data.state,
        NOTICE_VERSION,
      ],
    );
    const userId = userRes.rows[0]!.user_id;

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

    res.status(201).json({ userId, role: 'SELLER', verificationState: 'DRAFT' });
  });

  router.post('/auth/otp/request', async (req: Request, res: Response) => {
    const target = String(req.body?.target ?? '').trim();
    if (!target) {
      res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'Mobile or email is required.' } });
      return;
    }
    const code = generateOtpCode();
    const expiresAt = new Date(Date.now() + OTP_EXPIRY_MINUTES * 60_000);
    await pool.query(
      'INSERT INTO otp_challenges (target, code_hash, expires_at) VALUES ($1, $2, $3)',
      [target, hashToken(code), expiresAt],
    );
    if (target.includes('@')) {
      await notifications.sendEmail(target, 'Your verification code', `Your OTP code is ${code}. Valid for 5 minutes.`);
    } else {
      await notifications.sendSms(target, `Your Divyang Marketplace OTP is ${code}. Valid for 5 minutes.`);
    }
    res.status(200).json({ message: 'OTP sent if the contact channel is valid.' });
  });

  router.post('/auth/otp/verify', async (req: Request, res: Response) => {
    const target = String(req.body?.target ?? '').trim();
    const code = String(req.body?.code ?? '').trim();
    const result = await verifyAndConsumeOtp(pool, target, code);
    if (!result.ok) {
      res.status(result.status).json({ error: { code: result.code, message: result.message } });
      return;
    }
    res.status(200).json({ verified: true });
  });

  router.post('/auth/login', async (req: Request, res: Response) => {
    const email = String(req.body?.email ?? '').trim().toLowerCase();
    const password = String(req.body?.password ?? '');
    const totpCode = req.body?.totpCode ? String(req.body.totpCode) : undefined;
    const ip = req.ip ?? 'unknown';

    const retryAfter = await checkRateLimit(pool, email, ip);
    if (retryAfter !== null) {
      res.setHeader('Retry-After', String(retryAfter));
      res.status(429).json({
        error: { code: 'RATE_LIMITED', message: 'Too many failed login attempts. Please try again later.' },
      });
      return;
    }

    const userRes = await pool.query<{
      user_id: string;
      role: 'ADMIN' | 'BUYER' | 'SELLER';
      password_hash: string | null;
      account_status: string;
      mfa_secret_enc: string | null;
    }>(
      'SELECT user_id, role, password_hash, account_status, mfa_secret_enc FROM users WHERE LOWER(email) = $1',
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

    if (user.role === 'ADMIN') {
      if (!totpCode) {
        res.status(200).json({ mfaRequired: true });
        return;
      }
      if (!user.mfa_secret_enc || !verifyTotpCode(user.mfa_secret_enc, totpCode)) {
        res.status(401).json({ error: { code: 'MFA_INVALID', message: 'Invalid TOTP code.' } });
        return;
      }
    }

    let rbacRole: RbacRole = user.role === 'ADMIN' ? 'ADMIN' : user.role === 'BUYER' ? 'BUYER' : 'SELLER_OTHER';
    if (user.role === 'SELLER') {
      const spRes = await pool.query<{ verification_state: string }>(
        'SELECT verification_state FROM seller_profiles WHERE seller_id = $1',
        [user.user_id],
      );
      if (spRes.rows[0]?.verification_state === 'APPROVED') {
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

    res.status(200).json({ accessToken, refreshToken, role: rbacRole, userId: user.user_id });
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

  if (nodeEnv !== 'production') {
    router.get('/dev/outbox', (_req: Request, res: Response) => {
      res.json({ messages: notifications.listOutbox() });
    });
  }

  return router;
}
