import crypto from 'node:crypto';
import argon2 from 'argon2';
import {
  ACCOUNT_STATUS,
  BUYER_TYPES,
  CONSENT_NOTICE_VERSION,
  CONSENT_PURPOSES,
  LANGUAGES,
  LIMITS,
  OTP_PURPOSES,
  PATTERNS,
  USER_ROLES,
  VERIFICATION_STATES,
} from '@divyang/shared';
import { newId } from '../../common/uuid.js';

export class AppError extends Error {
  constructor(statusCode, error, message, extra = {}) {
    super(message);
    this.statusCode = statusCode;
    this.error = error;
    this.extra = extra;
  }
}

export function toUserDto(row) {
  return {
    userId: row.user_id,
    role: row.role,
    adminScopes: Array.isArray(row.admin_scopes) ? row.admin_scopes : [],
    displayName: row.display_name,
    email: row.email || null,
    emailVerified: Boolean(row.email_verified),
    mobile: row.mobile || null,
    mobileVerified: Boolean(row.mobile_verified),
    buyerType: row.buyer_type || null,
    orgName: row.org_name || null,
    gstin: row.gstin || null,
    designation: row.designation || null,
    city: row.city || null,
    state: row.state || null,
    accountStatus: row.account_status,
    preferredLanguage: row.preferred_language || LANGUAGES.EN,
    sellerVerificationState: row.seller_verification_state || null,
  };
}

function hashOtp(otp, secret) {
  return crypto.createHmac('sha256', secret).update(otp).digest('hex');
}

function hashRefreshToken(token) {
  return crypto.createHash('sha256').update(token).digest('hex');
}

function generateOtp() {
  return crypto.randomInt(0, 1_000_000).toString().padStart(LIMITS.OTP_LENGTH, '0');
}

function computeIsMinor(dobString, now = new Date()) {
  const [year, month, day] = dobString.split('-').map(Number);
  const dob = new Date(Date.UTC(year, month - 1, day));
  if (Number.isNaN(dob.getTime()) || dob > now) {
    throw new AppError(400, 'INVALID_DOB', 'Date of birth must be a valid past date.');
  }
  const cutoff = new Date(Date.UTC(now.getUTCFullYear() - 18, now.getUTCMonth(), now.getUTCDate()));
  return dob > cutoff;
}

function validatePasswordStrength(password) {
  if (
    typeof password !== 'string' ||
    password.length < LIMITS.PASSWORD_MIN ||
    !PATTERNS.PASSWORD_LETTER.test(password) ||
    !PATTERNS.PASSWORD_DIGIT.test(password)
  ) {
    throw new AppError(
      400,
      'WEAK_PASSWORD',
      `Password must be at least ${LIMITS.PASSWORD_MIN} characters and include at least 1 letter and 1 digit.`,
    );
  }
}

function validateContactAndAuthMethod({ email, mobile, password }) {
  if (!email && !mobile) {
    throw new AppError(400, 'MISSING_CONTACT', 'Provide a mobile number or email address.');
  }
  if (mobile && !PATTERNS.E164.test(mobile)) {
    throw new AppError(
      400,
      'INVALID_MOBILE',
      'Mobile number must be in E.164 format (for example, +919876543210).',
    );
  }
  if (email && !password) {
    throw new AppError(
      400,
      'PASSWORD_REQUIRED',
      'A password is required when registering with an email address.',
    );
  }
  if (password) {
    validatePasswordStrength(password);
  }
}

function buildConsentRows({ userId, consents, requiredPurposes, sourceIp, now }) {
  for (const purpose of requiredPurposes) {
    if (consents?.[purpose] !== true) {
      throw new AppError(
        400,
        'CONSENT_REQUIRED',
        'All required DPDP consent items must be explicitly accepted.',
      );
    }
  }

  return Object.entries(consents)
    .filter(([, accepted]) => accepted === true)
    .map(([purpose]) => ({
      consent_id: newId(),
      user_id: userId,
      purpose,
      notice_version: CONSENT_NOTICE_VERSION,
      source_ip: sourceIp || null,
      granted_at: now,
    }));
}

export function createIdentityService({
  repo,
  auditLogger,
  rateLimiter,
  smsProvider,
  emailProvider,
  jwtSign,
  jwtVerifyRefreshSecret,
  env,
}) {
  const HOUR_MS = 60 * 60 * 1000;

  async function runTx(fn) {
    const outcome = await repo.transaction(fn);
    if (outcome && outcome.__appError) {
      throw outcome.__appError;
    }
    return outcome;
  }

  function failTx(statusCode, error, message, extra = {}) {
    return { __appError: new AppError(statusCode, error, message, extra) };
  }

  async function createChallengeAndDispatch(trx, { userId, channel, destination, purpose }) {
    const otp = generateOtp();
    const expiresAt = new Date(Date.now() + LIMITS.OTP_TTL_MINUTES * 60 * 1000);
    const challenge = await repo.insertOtpChallenge(trx, {
      challenge_id: newId(),
      user_id: userId,
      channel,
      destination,
      purpose,
      otp_hash: hashOtp(otp, env.JWT_ACCESS_SECRET),
      attempt_count: 0,
      max_attempts: LIMITS.OTP_MAX_ATTEMPTS,
      expires_at: expiresAt,
    });

    if (channel === 'MOBILE') {
      await smsProvider.sendOtp({ to: destination, otp, purpose });
    } else {
      await emailProvider.sendOtp({ to: destination, otp, purpose });
    }

    return {
      challengeId: challenge.challenge_id,
      channel,
      expiresAt: expiresAt.toISOString(),
    };
  }

  async function issueSessionTokens(trx, userRow, meta) {
    const sessionId = newId();
    const rawSecret = crypto.randomBytes(32).toString('base64url');
    const refreshToken = `${sessionId}.${rawSecret}`;
    const expiresAt = new Date(Date.now() + LIMITS.REFRESH_TOKEN_TTL_DAYS * 24 * 60 * 60 * 1000);

    await repo.insertSession(trx, {
      session_id: sessionId,
      user_id: userRow.user_id,
      refresh_token_hash: hashRefreshToken(refreshToken),
      expires_at: expiresAt,
      ip_address: meta.ip || null,
      user_agent: meta.userAgent || null,
    });

    await repo.updateUserLastLogin(trx, userRow.user_id);

    const accessToken = jwtSign({
      sub: userRow.user_id,
      sid: sessionId,
      role: userRow.role,
      adminScopes: userRow.admin_scopes || [],
    });

    return {
      accessToken,
      refreshToken,
      expiresInSeconds: LIMITS.ACCESS_TOKEN_TTL_MINUTES * 60,
      user: toUserDto(userRow),
    };
  }

  async function checkLoginRateLimits({ accountKey, ip }) {
    const accountCheck = rateLimiter.check(`login:acct:${accountKey}`, {
      limit: LIMITS.LOGIN_FAIL_ACCOUNT_PER_HOUR,
      windowMs: HOUR_MS,
    });
    if (!accountCheck.allowed) {
      throw new AppError(429, 'RATE_LIMITED', 'Too many login attempts. Please try again later.', {
        retryAfterSeconds: accountCheck.retryAfterSeconds,
      });
    }

    const ipCheck = rateLimiter.check(`login:ip:${ip}`, {
      limit: LIMITS.LOGIN_FAIL_IP_PER_HOUR,
      windowMs: HOUR_MS,
    });
    if (!ipCheck.allowed) {
      throw new AppError(429, 'RATE_LIMITED', 'Too many login attempts from this network.', {
        retryAfterSeconds: ipCheck.retryAfterSeconds,
      });
    }
  }

  function recordFailedLoginAttempt({ accountKey, ip }) {
    rateLimiter.consume(`login:acct:${accountKey}`, {
      limit: LIMITS.LOGIN_FAIL_ACCOUNT_PER_HOUR,
      windowMs: HOUR_MS,
    });
    rateLimiter.consume(`login:ip:${ip}`, {
      limit: LIMITS.LOGIN_FAIL_IP_PER_HOUR,
      windowMs: HOUR_MS,
    });
  }

  async function registerBuyer(input, meta) {
    const email = input.email ? input.email.trim().toLowerCase() : null;
    const mobile = input.mobile ? input.mobile.trim() : null;
    validateContactAndAuthMethod({ email, mobile, password: input.password });

    if (input.buyerType === BUYER_TYPES.CORPORATE && !input.orgName?.trim()) {
      throw new AppError(
        400,
        'ORG_NAME_REQUIRED',
        'Corporate buyers must provide organization name.',
      );
    }
    if (input.gstin && !PATTERNS.GSTIN.test(input.gstin.trim().toUpperCase())) {
      throw new AppError(
        400,
        'INVALID_GSTIN',
        'GSTIN must match the 15-character Indian GSTIN format.',
      );
    }

    const now = new Date();
    const userId = newId();
    const consentRows = buildConsentRows({
      userId,
      consents: input.consents,
      requiredPurposes: [
        CONSENT_PURPOSES.PLATFORM_TERMS,
        CONSENT_PURPOSES.NON_TRANSACTIONAL_ACK,
        CONSENT_PURPOSES.ACCOUNT_DATA_PROCESSING,
      ],
      sourceIp: meta.ip,
      now,
    });

    const passwordHash = input.password
      ? await argon2.hash(input.password, { type: argon2.argon2id })
      : null;

    return runTx(async (trx) => {
      const existing = await repo.findActiveUserByContact(trx, { email, mobile });
      if (existing) {
        await auditLogger.log(trx, {
          actorId: null,
          actorRole: 'GUEST',
          action: 'AUTH_REGISTER_DUPLICATE_ATTEMPT',
          targetType: 'USER',
          afterState: { track: USER_ROLES.BUYER },
          ipAddress: meta.ip,
          requestId: meta.requestId,
          userAgent: meta.userAgent,
        });
        // FR-AUTH-08: generic message that never reveals account existence.
        return failTx(
          400,
          'REGISTRATION_UNAVAILABLE',
          'Unable to complete registration with the provided details.',
        );
      }

      const userRow = await repo.insertUser(trx, {
        user_id: userId,
        role: USER_ROLES.BUYER,
        admin_scopes: [],
        email,
        email_verified: false,
        mobile,
        mobile_verified: false,
        password_hash: passwordHash,
        display_name: input.displayName.trim(),
        city: input.city.trim(),
        state: input.state.trim(),
        buyer_type: input.buyerType,
        org_name: input.orgName ? input.orgName.trim() : null,
        gstin: input.gstin ? input.gstin.trim().toUpperCase() : null,
        designation: input.designation ? input.designation.trim() : null,
        account_status: ACCOUNT_STATUS.ACTIVE,
        preferred_language: input.preferredLanguage || LANGUAGES.EN,
        consent_version: CONSENT_NOTICE_VERSION,
        consent_at: now,
      });

      await repo.insertConsentRecords(trx, consentRows);

      const channel = mobile ? 'MOBILE' : 'EMAIL';
      const destination = mobile || email;
      const verificationChallenge = await createChallengeAndDispatch(trx, {
        userId,
        channel,
        destination,
        purpose: OTP_PURPOSES.CHANNEL_VERIFY,
      });

      await auditLogger.log(trx, {
        actorId: userId,
        actorRole: USER_ROLES.BUYER,
        action: 'USER_REGISTERED_BUYER',
        targetType: 'USER',
        targetId: userId,
        afterState: {
          role: USER_ROLES.BUYER,
          buyerType: input.buyerType,
          consentVersion: CONSENT_NOTICE_VERSION,
        },
        ipAddress: meta.ip,
        requestId: meta.requestId,
        userAgent: meta.userAgent,
      });

      return {
        user: toUserDto(userRow),
        verificationChallenge,
      };
    });
  }

  async function registerSeller(input, meta) {
    const email = input.email ? input.email.trim().toLowerCase() : null;
    const mobile = input.mobile ? input.mobile.trim() : null;
    validateContactAndAuthMethod({ email, mobile, password: input.password });

    const isMinor = computeIsMinor(input.dateOfBirth);
    const now = new Date();
    const userId = newId();

    const consentRows = buildConsentRows({
      userId,
      consents: input.consents,
      requiredPurposes: [
        CONSENT_PURPOSES.PLATFORM_TERMS,
        CONSENT_PURPOSES.NON_TRANSACTIONAL_ACK,
        CONSENT_PURPOSES.ACCOUNT_DATA_PROCESSING,
        CONSENT_PURPOSES.DISABILITY_VERIFICATION,
      ],
      sourceIp: meta.ip,
      now,
    });

    const passwordHash = input.password
      ? await argon2.hash(input.password, { type: argon2.argon2id })
      : null;

    return runTx(async (trx) => {
      const existing = await repo.findActiveUserByContact(trx, { email, mobile });
      if (existing) {
        await auditLogger.log(trx, {
          actorId: null,
          actorRole: 'GUEST',
          action: 'AUTH_REGISTER_DUPLICATE_ATTEMPT',
          targetType: 'USER',
          afterState: { track: USER_ROLES.SELLER },
          ipAddress: meta.ip,
          requestId: meta.requestId,
          userAgent: meta.userAgent,
        });
        return failTx(
          400,
          'REGISTRATION_UNAVAILABLE',
          'Unable to complete registration with the provided details.',
        );
      }

      const userRow = await repo.insertUser(trx, {
        user_id: userId,
        role: USER_ROLES.SELLER,
        admin_scopes: [],
        email,
        email_verified: false,
        mobile,
        mobile_verified: false,
        password_hash: passwordHash,
        display_name: input.displayName.trim(),
        date_of_birth: input.dateOfBirth,
        gender: input.gender ? input.gender.trim() : null,
        city: input.city.trim(),
        state: input.state.trim(),
        account_status: ACCOUNT_STATUS.ACTIVE,
        preferred_language: input.preferredLanguage || LANGUAGES.EN,
        consent_version: CONSENT_NOTICE_VERSION,
        consent_at: now,
      });

      await repo.insertSellerProfile(trx, {
        seller_id: userId,
        verification_state: VERIFICATION_STATES.DRAFT,
        city: input.city.trim(),
        state: input.state.trim(),
        is_minor: isMinor,
      });

      await repo.insertConsentRecords(trx, consentRows);

      const channel = mobile ? 'MOBILE' : 'EMAIL';
      const destination = mobile || email;
      const verificationChallenge = await createChallengeAndDispatch(trx, {
        userId,
        channel,
        destination,
        purpose: OTP_PURPOSES.CHANNEL_VERIFY,
      });

      await auditLogger.log(trx, {
        actorId: userId,
        actorRole: USER_ROLES.SELLER,
        action: 'USER_REGISTERED_SELLER',
        targetType: 'USER',
        targetId: userId,
        afterState: {
          role: USER_ROLES.SELLER,
          verificationState: VERIFICATION_STATES.DRAFT,
          isMinor,
          consentVersion: CONSENT_NOTICE_VERSION,
        },
        ipAddress: meta.ip,
        requestId: meta.requestId,
        userAgent: meta.userAgent,
      });

      return {
        user: toUserDto({
          ...userRow,
          seller_verification_state: VERIFICATION_STATES.DRAFT,
        }),
        verificationChallenge,
      };
    });
  }

  async function verifyChallengeAndConsume(trx, challenge, otp, meta) {
    const now = new Date();
    if (!challenge || challenge.consumed_at) {
      return {
        ok: false,
        error: new AppError(
          400,
          'INVALID_OTP',
          'Verification challenge is invalid or already used.',
        ),
      };
    }
    if (challenge.locked_until && new Date(challenge.locked_until) > now) {
      const retryAfterSeconds = Math.max(
        1,
        Math.ceil((new Date(challenge.locked_until) - now) / 1000),
      );
      return {
        ok: false,
        error: new AppError(
          429,
          'OTP_LOCKED',
          'Too many incorrect OTP attempts. Please try again after lockout.',
          { retryAfterSeconds },
        ),
      };
    }
    if (new Date(challenge.expires_at) <= now) {
      return {
        ok: false,
        error: new AppError(
          400,
          'OTP_EXPIRED',
          'OTP has expired. Request a new verification code.',
        ),
      };
    }

    const expectedHash = hashOtp(otp, env.JWT_ACCESS_SECRET);
    const valid = crypto.timingSafeEqual(
      Buffer.from(expectedHash, 'hex'),
      Buffer.from(challenge.otp_hash, 'hex'),
    );

    if (!valid) {
      const nextAttempts = challenge.attempt_count + 1;
      const locked = nextAttempts >= challenge.max_attempts;
      const lockedUntil = locked
        ? new Date(now.getTime() + LIMITS.OTP_LOCKOUT_MINUTES * 60 * 1000)
        : null;

      await repo.updateOtpChallenge(trx, challenge.challenge_id, {
        attempt_count: nextAttempts,
        locked_until: lockedUntil,
      });

      await auditLogger.log(trx, {
        actorId: challenge.user_id || null,
        actorRole: 'GUEST',
        action: 'AUTH_OTP_FAILED',
        targetType: 'OTP_CHALLENGE',
        targetId: challenge.challenge_id,
        afterState: { attemptCount: nextAttempts, locked },
        ipAddress: meta.ip,
        requestId: meta.requestId,
        userAgent: meta.userAgent,
      });

      if (locked) {
        return {
          ok: false,
          error: new AppError(
            429,
            'OTP_LOCKED',
            `Maximum OTP attempts exceeded. Locked for ${LIMITS.OTP_LOCKOUT_MINUTES} minutes.`,
            { retryAfterSeconds: LIMITS.OTP_LOCKOUT_MINUTES * 60 },
          ),
        };
      }

      return { ok: false, error: null };
    }

    await repo.updateOtpChallenge(trx, challenge.challenge_id, { consumed_at: now });
    return { ok: true, error: null };
  }

  async function verifyChannel({ challengeId, otp }, meta) {
    return runTx(async (trx) => {
      const challenge = await repo.findOtpChallengeById(trx, challengeId);
      if (!challenge || challenge.purpose !== OTP_PURPOSES.CHANNEL_VERIFY) {
        return failTx(400, 'INVALID_CHALLENGE', 'Verification challenge not found.');
      }

      const result = await verifyChallengeAndConsume(trx, challenge, otp, meta);
      if (!result.ok) {
        return {
          __appError:
            result.error || new AppError(400, 'INVALID_OTP', 'Incorrect verification code.'),
        };
      }

      await repo.markUserChannelVerified(trx, challenge.user_id, challenge.channel);
      const user = await repo.findUserWithProfileById(trx, challenge.user_id);

      await auditLogger.log(trx, {
        actorId: user.user_id,
        actorRole: user.role,
        action: 'AUTH_CHANNEL_VERIFIED',
        targetType: 'USER',
        targetId: user.user_id,
        afterState: { channel: challenge.channel },
        ipAddress: meta.ip,
        requestId: meta.requestId,
        userAgent: meta.userAgent,
      });

      return issueSessionTokens(trx, user, meta);
    });
  }

  async function requestLoginOtp({ mobile }, meta) {
    const normalized = mobile.trim();
    if (!PATTERNS.E164.test(normalized)) {
      throw new AppError(400, 'INVALID_MOBILE', 'Mobile number must be in E.164 format.');
    }

    await checkLoginRateLimits({ accountKey: normalized, ip: meta.ip });

    return repo.transaction(async (trx) => {
      const user = await repo.findUserByMobile(trx, normalized);
      if (!user || user.account_status !== ACCOUNT_STATUS.ACTIVE || !user.mobile_verified) {
        recordFailedLoginAttempt({ accountKey: normalized, ip: meta.ip });
        return {
          challengeId: null,
          expiresAt: null,
          message: 'If this mobile number is registered and verified, an OTP has been sent.',
        };
      }

      const challenge = await createChallengeAndDispatch(trx, {
        userId: user.user_id,
        channel: 'MOBILE',
        destination: normalized,
        purpose: OTP_PURPOSES.LOGIN,
      });

      return {
        challengeId: challenge.challengeId,
        expiresAt: challenge.expiresAt,
        message: 'Verification OTP sent.',
      };
    });
  }

  async function loginWithOtp({ challengeId, otp }, meta) {
    return runTx(async (trx) => {
      const challenge = await repo.findOtpChallengeById(trx, challengeId);
      if (!challenge || challenge.purpose !== OTP_PURPOSES.LOGIN) {
        return failTx(401, 'INVALID_CREDENTIALS', 'Invalid or expired OTP challenge.');
      }

      await checkLoginRateLimits({ accountKey: challenge.destination, ip: meta.ip });

      const result = await verifyChallengeAndConsume(trx, challenge, otp, meta);
      if (!result.ok) {
        recordFailedLoginAttempt({ accountKey: challenge.destination, ip: meta.ip });
        return {
          __appError: result.error || new AppError(401, 'INVALID_CREDENTIALS', 'Invalid OTP.'),
        };
      }

      const user = await repo.findUserWithProfileById(trx, challenge.user_id);
      if (!user || user.account_status !== ACCOUNT_STATUS.ACTIVE) {
        return failTx(403, 'ACCOUNT_INACTIVE', 'Account is suspended or removed.');
      }
      if (!user.mobile_verified) {
        return failTx(403, 'CHANNEL_NOT_VERIFIED', 'Verify your mobile number before signing in.');
      }

      rateLimiter.reset(`login:acct:${challenge.destination}`);

      await auditLogger.log(trx, {
        actorId: user.user_id,
        actorRole: user.role,
        action: 'AUTH_LOGIN_OTP_SUCCEEDED',
        targetType: 'USER',
        targetId: user.user_id,
        ipAddress: meta.ip,
        requestId: meta.requestId,
        userAgent: meta.userAgent,
      });

      return issueSessionTokens(trx, user, meta);
    });
  }

  async function loginWithPassword({ email, password }, meta) {
    const normalizedEmail = email.trim().toLowerCase();
    await checkLoginRateLimits({ accountKey: normalizedEmail, ip: meta.ip });

    return runTx(async (trx) => {
      const user = await repo.findUserByEmail(trx, normalizedEmail);
      const valid =
        user && user.password_hash ? await argon2.verify(user.password_hash, password) : false;

      if (!valid) {
        recordFailedLoginAttempt({ accountKey: normalizedEmail, ip: meta.ip });
        await auditLogger.log(trx, {
          actorId: user?.user_id || null,
          actorRole: user?.role || 'GUEST',
          action: 'AUTH_LOGIN_PASSWORD_FAILED',
          targetType: 'USER',
          targetId: user?.user_id || null,
          ipAddress: meta.ip,
          requestId: meta.requestId,
          userAgent: meta.userAgent,
        });
        return failTx(401, 'INVALID_CREDENTIALS', 'Invalid email or password.');
      }

      if (user.account_status !== ACCOUNT_STATUS.ACTIVE) {
        return failTx(403, 'ACCOUNT_INACTIVE', 'Account is suspended or removed.');
      }
      if (!user.email_verified) {
        return failTx(403, 'CHANNEL_NOT_VERIFIED', 'Verify your email address before signing in.');
      }

      rateLimiter.reset(`login:acct:${normalizedEmail}`);

      await auditLogger.log(trx, {
        actorId: user.user_id,
        actorRole: user.role,
        action: 'AUTH_LOGIN_PASSWORD_SUCCEEDED',
        targetType: 'USER',
        targetId: user.user_id,
        ipAddress: meta.ip,
        requestId: meta.requestId,
        userAgent: meta.userAgent,
      });

      return issueSessionTokens(trx, user, meta);
    });
  }

  async function refreshSession({ refreshToken }, meta) {
    const [sessionId] = refreshToken.split('.');
    if (!sessionId) {
      throw new AppError(401, 'INVALID_REFRESH_TOKEN', 'Invalid refresh token.');
    }

    return runTx(async (trx) => {
      const session = await repo.findSessionById(trx, sessionId);
      if (!session || session.revoked_at || new Date(session.expires_at) <= new Date()) {
        return failTx(401, 'SESSION_REVOKED', 'Session expired or revoked.');
      }

      const incomingHash = hashRefreshToken(refreshToken);
      const matches = crypto.timingSafeEqual(
        Buffer.from(incomingHash, 'hex'),
        Buffer.from(session.refresh_token_hash, 'hex'),
      );

      if (!matches) {
        await repo.revokeAllUserSessions(trx, session.user_id, 'REFRESH_TOKEN_REUSE_DETECTED');
        await auditLogger.log(trx, {
          actorId: session.user_id,
          actorRole: 'USER',
          action: 'AUTH_REFRESH_REUSE_REVOKED',
          targetType: 'SESSION',
          targetId: sessionId,
          ipAddress: meta.ip,
          requestId: meta.requestId,
          userAgent: meta.userAgent,
        });
        return failTx(401, 'SESSION_REVOKED', 'Refresh token reuse detected; session revoked.');
      }

      const user = await repo.findUserWithProfileById(trx, session.user_id);
      if (!user || user.account_status !== ACCOUNT_STATUS.ACTIVE) {
        throw new AppError(401, 'ACCOUNT_INACTIVE', 'Account is inactive.');
      }

      const nextSecret = crypto.randomBytes(32).toString('base64url');
      const nextRefreshToken = `${session.session_id}.${nextSecret}`;
      const nextExpiresAt = new Date(
        Date.now() + LIMITS.REFRESH_TOKEN_TTL_DAYS * 24 * 60 * 60 * 1000,
      );

      await repo.rotateSessionRefreshToken(
        trx,
        session.session_id,
        hashRefreshToken(nextRefreshToken),
        nextExpiresAt,
      );

      const accessToken = jwtSign({
        sub: user.user_id,
        sid: session.session_id,
        role: user.role,
        adminScopes: user.admin_scopes || [],
      });

      return {
        accessToken,
        refreshToken: nextRefreshToken,
        expiresInSeconds: LIMITS.ACCESS_TOKEN_TTL_MINUTES * 60,
        user: toUserDto(user),
      };
    });
  }

  async function logout(authUser, meta) {
    await repo.transaction(async (trx) => {
      await repo.revokeSession(trx, authUser.sessionId, 'USER_LOGOUT');
      await auditLogger.log(trx, {
        actorId: authUser.userId,
        actorRole: authUser.role,
        action: 'AUTH_LOGOUT',
        targetType: 'SESSION',
        targetId: authUser.sessionId,
        ipAddress: meta.ip,
        requestId: meta.requestId,
        userAgent: meta.userAgent,
      });
    });
    return { revoked: true };
  }

  async function getCurrentUser(userId) {
    return repo.transaction(async (trx) => {
      const user = await repo.findUserWithProfileById(trx, userId);
      if (!user) {
        throw new AppError(401, 'UNAUTHORIZED', 'User not found.');
      }
      return { user: toUserDto(user) };
    });
  }

  async function saveSellerDraft(authUser, patch, meta) {
    if (authUser.role !== USER_ROLES.SELLER) {
      throw new AppError(
        403,
        'FORBIDDEN',
        'Only Seller accounts may edit Seller onboarding draft.',
      );
    }

    return repo.transaction(async (trx) => {
      const current = await repo.findUserWithProfileById(trx, authUser.userId);
      if (!current) {
        throw new AppError(404, 'NOT_FOUND', 'Seller account not found.');
      }
      if (current.seller_verification_state !== VERIFICATION_STATES.DRAFT) {
        throw new AppError(
          409,
          'INVALID_STATE',
          'Seller onboarding draft can only be updated while in Draft state.',
        );
      }

      const userPatch = {};
      const profilePatch = {};

      if (patch.displayName !== undefined) userPatch.display_name = patch.displayName.trim();
      if (patch.dateOfBirth !== undefined) {
        profilePatch.is_minor = computeIsMinor(patch.dateOfBirth);
        userPatch.date_of_birth = patch.dateOfBirth;
      }
      if (patch.gender !== undefined) userPatch.gender = patch.gender ? patch.gender.trim() : null;
      if (patch.city !== undefined) {
        userPatch.city = patch.city.trim();
        profilePatch.city = patch.city.trim();
      }
      if (patch.state !== undefined) {
        userPatch.state = patch.state.trim();
        profilePatch.state = patch.state.trim();
      }
      if (patch.preferredLanguage !== undefined) {
        userPatch.preferred_language = patch.preferredLanguage;
      }

      const updated = await repo.updateSellerDraft(trx, authUser.userId, {
        userPatch,
        profilePatch,
      });

      await auditLogger.log(trx, {
        actorId: authUser.userId,
        actorRole: authUser.role,
        action: 'SELLER_DRAFT_SAVED',
        targetType: 'SELLER_PROFILE',
        targetId: authUser.userId,
        beforeState: { city: current.city, state: current.state },
        afterState: { city: updated.city, state: updated.state },
        ipAddress: meta.ip,
        requestId: meta.requestId,
        userAgent: meta.userAgent,
      });

      return {
        user: toUserDto(updated),
        verificationState: updated.seller_verification_state,
      };
    });
  }

  async function listConsents(userId) {
    const rows = await repo.listConsentsByUser(userId);
    return {
      consents: rows.map((row) => ({
        consentId: row.consent_id,
        purpose: row.purpose,
        noticeVersion: row.notice_version,
        grantedAt:
          row.granted_at instanceof Date ? row.granted_at.toISOString() : String(row.granted_at),
        withdrawnAt: row.withdrawn_at
          ? row.withdrawn_at instanceof Date
            ? row.withdrawn_at.toISOString()
            : String(row.withdrawn_at)
          : null,
      })),
    };
  }

  return {
    registerBuyer,
    registerSeller,
    verifyChannel,
    requestLoginOtp,
    loginWithOtp,
    loginWithPassword,
    refreshSession,
    logout,
    getCurrentUser,
    saveSellerDraft,
    listConsents,
    jwtVerifyRefreshSecret,
  };
}
