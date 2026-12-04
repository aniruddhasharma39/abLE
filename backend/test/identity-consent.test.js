import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { CONSENT_PURPOSES, USER_ROLES, VERIFICATION_STATES } from '@divyang/shared';
import { buildApp } from '../src/app.js';
import { loadEnv } from '../src/config/env.js';
import { createConsoleEmailProvider } from '../src/providers/email/index.js';
import { createConsoleSmsProvider } from '../src/providers/sms/index.js';

function clone(obj) {
  return structuredClone(obj);
}

/**
 * Transactional in-memory repository test double matching Knex repo contract
 * so Fastify HTTP, RBAC, audit rollback, and session tests run without a DB server.
 */
function createInMemoryIdentityRepo() {
  const state = {
    users: new Map(),
    sellerProfiles: new Map(),
    consents: [],
    otpChallenges: new Map(),
    sessions: new Map(),
    auditLogs: [],
    auditSeq: 1,
  };

  function makeTrx(draft) {
    const fn = (tableName) => {
      if (tableName !== 'audit_logs') {
        throw new Error(`Unexpected direct trx table query: ${tableName}`);
      }
      return {
        insert(row) {
          const inserted = {
            audit_id: draft.auditSeq++,
            occurred_at: new Date(),
            ...row,
          };
          draft.auditLogs.push(inserted);
          return {
            returning: async () => [inserted],
          };
        },
      };
    };
    fn.fn = { now: () => new Date() };
    return fn;
  }

  return {
    state,

    async transaction(callback) {
      const snapshot = clone(state);
      const trx = Object.assign(makeTrx(snapshot), { __snapshot: snapshot });
      const result = await callback(trx);
      Object.assign(state, snapshot);
      return result;
    },

    async findActiveUserByContact(trx, { email, mobile }) {
      const s = trx.__snapshot || state;
      for (const u of s.users.values()) {
        if (u.deleted_at) continue;
        if (email && u.email && u.email.toLowerCase() === email.toLowerCase()) return u;
        if (mobile && u.mobile && u.mobile === mobile) return u;
      }
      return null;
    },

    async findUserWithProfileById(trx, userId) {
      const s = trx.__snapshot || state;
      const u = s.users.get(userId);
      if (!u || u.deleted_at) return null;
      const sp = s.sellerProfiles.get(userId);
      return { ...u, seller_verification_state: sp?.verification_state || null };
    },

    async findUserByEmail(trx, email) {
      const s = trx.__snapshot || state;
      for (const u of s.users.values()) {
        if (!u.deleted_at && u.email && u.email.toLowerCase() === email.toLowerCase()) {
          const sp = s.sellerProfiles.get(u.user_id);
          return { ...u, seller_verification_state: sp?.verification_state || null };
        }
      }
      return null;
    },

    async findUserByMobile(trx, mobile) {
      const s = trx.__snapshot || state;
      for (const u of s.users.values()) {
        if (!u.deleted_at && u.mobile === mobile) {
          const sp = s.sellerProfiles.get(u.user_id);
          return { ...u, seller_verification_state: sp?.verification_state || null };
        }
      }
      return null;
    },

    async insertUser(trx, userRow) {
      const s = trx.__snapshot || state;
      const row = {
        email_verified: false,
        mobile_verified: false,
        admin_scopes: [],
        ...userRow,
      };
      s.users.set(row.user_id, row);
      return row;
    },

    async insertSellerProfile(trx, profileRow) {
      const s = trx.__snapshot || state;
      s.sellerProfiles.set(profileRow.seller_id, { ...profileRow });
      return profileRow;
    },

    async insertConsentRecords(trx, rows) {
      const s = trx.__snapshot || state;
      s.consents.push(...rows);
      return rows;
    },

    async insertOtpChallenge(trx, row) {
      const s = trx.__snapshot || state;
      s.otpChallenges.set(row.challenge_id, { ...row });
      return row;
    },

    async findOtpChallengeById(trx, challengeId) {
      const s = trx.__snapshot || state;
      return s.otpChallenges.get(challengeId) || null;
    },

    async updateOtpChallenge(trx, challengeId, patch) {
      const s = trx.__snapshot || state;
      const cur = s.otpChallenges.get(challengeId);
      const next = { ...cur, ...patch };
      s.otpChallenges.set(challengeId, next);
      return next;
    },

    async markUserChannelVerified(trx, userId, channel) {
      const s = trx.__snapshot || state;
      const u = s.users.get(userId);
      if (channel === 'MOBILE') u.mobile_verified = true;
      else u.email_verified = true;
      return u;
    },

    async updateUserLastLogin(trx, userId) {
      const s = trx.__snapshot || state;
      const u = s.users.get(userId);
      if (u) u.last_login_at = new Date();
    },

    async updateSellerDraft(trx, sellerId, { userPatch, profilePatch }) {
      const s = trx.__snapshot || state;
      const u = s.users.get(sellerId);
      const sp = s.sellerProfiles.get(sellerId);
      Object.assign(u, userPatch);
      Object.assign(sp, profilePatch);
      return { ...u, seller_verification_state: sp.verification_state };
    },

    async insertSession(trx, row) {
      const s = trx.__snapshot || state;
      const rec = { revoked_at: null, ...row };
      s.sessions.set(row.session_id, rec);
      return rec;
    },

    async findActiveSessionById(sessionId) {
      const sess = state.sessions.get(sessionId);
      if (!sess) return null;
      const u = state.users.get(sess.user_id);
      if (!u || u.deleted_at) return null;
      const sp = state.sellerProfiles.get(u.user_id);
      return {
        session_id: sess.session_id,
        user_id: sess.user_id,
        expires_at: sess.expires_at,
        revoked_at: sess.revoked_at,
        role: u.role,
        admin_scopes: u.admin_scopes,
        email_verified: u.email_verified,
        mobile_verified: u.mobile_verified,
        account_status: u.account_status,
        seller_verification_state: sp?.verification_state || null,
      };
    },

    async findSessionById(trx, sessionId) {
      const s = trx.__snapshot || state;
      return s.sessions.get(sessionId) || null;
    },

    async rotateSessionRefreshToken(trx, sessionId, newHash, newExpiresAt) {
      const s = trx.__snapshot || state;
      const sess = s.sessions.get(sessionId);
      sess.refresh_token_hash = newHash;
      sess.expires_at = newExpiresAt;
      return sess;
    },

    async revokeSession(trx, sessionId, reason) {
      const s = trx.__snapshot || state;
      const sess = s.sessions.get(sessionId);
      if (sess && !sess.revoked_at) {
        sess.revoked_at = new Date();
        sess.revoke_reason = reason;
      }
    },

    async revokeAllUserSessions(trx, userId, reason) {
      const s = trx.__snapshot || state;
      for (const sess of s.sessions.values()) {
        if (sess.user_id === userId && !sess.revoked_at) {
          sess.revoked_at = new Date();
          sess.revoke_reason = reason;
        }
      }
    },

    async listConsentsByUser(userId) {
      return state.consents.filter((c) => c.user_id === userId);
    },
  };
}

const fullConsents = {
  [CONSENT_PURPOSES.PLATFORM_TERMS]: true,
  [CONSENT_PURPOSES.NON_TRANSACTIONAL_ACK]: true,
  [CONSENT_PURPOSES.ACCOUNT_DATA_PROCESSING]: true,
  [CONSENT_PURPOSES.DISABILITY_VERIFICATION]: true,
};

describe('identity-consent module (Phase 1a)', () => {
  let app;
  let repo;
  let smsSink;
  let emailSink;

  beforeEach(async () => {
    repo = createInMemoryIdentityRepo();
    smsSink = [];
    emailSink = [];
    app = await buildApp({
      env: loadEnv({ NODE_ENV: 'test' }),
      identityRepo: repo,
      smsProvider: createConsoleSmsProvider({ sink: smsSink }),
      emailProvider: createConsoleEmailProvider({ sink: emailSink }),
    });
  });

  afterEach(async () => {
    await app.close();
  });

  it('registers Buyer, enforces channel verification, rotates & revokes session (FR-ONB-01/02/04, FR-AUTH-02/04)', async () => {
    const regRes = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/register/buyer',
      payload: {
        displayName: 'Asha Craft Buyer',
        email: 'asha@example.com',
        password: 'StrongPassword1',
        buyerType: 'CORPORATE',
        orgName: 'Asha CSR Foundation',
        city: 'Pune',
        state: 'Maharashtra',
        consents: {
          [CONSENT_PURPOSES.PLATFORM_TERMS]: true,
          [CONSENT_PURPOSES.NON_TRANSACTIONAL_ACK]: true,
          [CONSENT_PURPOSES.ACCOUNT_DATA_PROCESSING]: true,
        },
      },
    });

    expect(regRes.statusCode).toBe(201);
    expect(regRes.headers['cache-control']).toBe('no-store');
    const regBody = regRes.json();
    expect(regBody.user.role).toBe(USER_ROLES.BUYER);
    expect(regBody.user.emailVerified).toBe(false);
    expect(regBody.user.password_hash).toBeUndefined();
    expect(emailSink).toHaveLength(1);

    // Unverified account cannot sign in (FR-AUTH-02)
    const blockedLogin = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/login/password',
      payload: { email: 'asha@example.com', password: 'StrongPassword1' },
    });
    expect(blockedLogin.statusCode).toBe(403);
    expect(blockedLogin.json().error).toBe('CHANNEL_NOT_VERIFIED');

    // Verify channel OTP
    const verifyRes = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/verify-channel',
      payload: {
        challengeId: regBody.verificationChallenge.challengeId,
        otp: emailSink[0].otp,
      },
    });
    expect(verifyRes.statusCode).toBe(200);
    const session1 = verifyRes.json();
    expect(session1.user.emailVerified).toBe(true);

    // Consents recorded
    const consentsRes = await app.inject({
      method: 'GET',
      url: '/api/v1/auth/consents',
      headers: { authorization: `Bearer ${session1.accessToken}` },
    });
    expect(consentsRes.statusCode).toBe(200);
    expect(consentsRes.json().consents).toHaveLength(3);

    // Refresh rotation (FR-AUTH-04)
    const refreshRes = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/refresh',
      payload: { refreshToken: session1.refreshToken },
    });
    expect(refreshRes.statusCode).toBe(200);
    const session2 = refreshRes.json();
    expect(session2.refreshToken).not.toBe(session1.refreshToken);

    // Reusing old refresh token revokes session immediately
    const reuseRes = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/refresh',
      payload: { refreshToken: session1.refreshToken },
    });
    expect(reuseRes.statusCode).toBe(401);

    // Access token from revoked session fails immediately (< 60s)
    const meAfterRevoke = await app.inject({
      method: 'GET',
      url: '/api/v1/auth/me',
      headers: { authorization: `Bearer ${session2.accessToken}` },
    });
    expect(meAfterRevoke.statusCode).toBe(401);
  });

  it('registers Seller, saves Draft progress, and blocks Buyer from Seller draft with 403 + audit (FR-ONB-03, FR-AUTH-09)', async () => {
    const sellerReg = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/register/seller',
      payload: {
        displayName: 'Ravi Pottery',
        dateOfBirth: '1995-04-12',
        mobile: '+919876543210',
        city: 'Jaipur',
        state: 'Rajasthan',
        consents: fullConsents,
      },
    });
    expect(sellerReg.statusCode).toBe(201);
    expect(sellerReg.json().user.sellerVerificationState).toBe(VERIFICATION_STATES.DRAFT);
    expect(smsSink).toHaveLength(1);

    const sellerVerify = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/verify-channel',
      payload: {
        challengeId: sellerReg.json().verificationChallenge.challengeId,
        otp: smsSink[0].otp,
      },
    });
    expect(sellerVerify.statusCode).toBe(200);
    const sellerToken = sellerVerify.json().accessToken;

    const draftUpdate = await app.inject({
      method: 'PATCH',
      url: '/api/v1/auth/seller/draft',
      headers: { authorization: `Bearer ${sellerToken}` },
      payload: { city: 'Udaipur' },
    });
    expect(draftUpdate.statusCode).toBe(200);
    expect(draftUpdate.json().user.city).toBe('Udaipur');
    expect(draftUpdate.json().verificationState).toBe(VERIFICATION_STATES.DRAFT);

    // Register & verify a Buyer, then assert 403 + audit entry when Buyer calls Seller endpoint
    const buyerReg = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/register/buyer',
      payload: {
        displayName: 'Meera Buyer',
        email: 'meera@example.com',
        password: 'BuyerPassword1',
        buyerType: 'INDIVIDUAL',
        city: 'Delhi',
        state: 'Delhi',
        consents: {
          [CONSENT_PURPOSES.PLATFORM_TERMS]: true,
          [CONSENT_PURPOSES.NON_TRANSACTIONAL_ACK]: true,
          [CONSENT_PURPOSES.ACCOUNT_DATA_PROCESSING]: true,
        },
      },
    });
    const buyerVerify = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/verify-channel',
      payload: {
        challengeId: buyerReg.json().verificationChallenge.challengeId,
        otp: emailSink[0].otp,
      },
    });
    const buyerToken = buyerVerify.json().accessToken;

    const auditCountBefore = repo.state.auditLogs.length;
    const forbidden = await app.inject({
      method: 'PATCH',
      url: '/api/v1/auth/seller/draft',
      headers: { authorization: `Bearer ${buyerToken}` },
      payload: { city: 'Mumbai' },
    });
    expect(forbidden.statusCode).toBe(403);
    expect(repo.state.auditLogs.length).toBe(auditCountBefore + 1);
    expect(repo.state.auditLogs.at(-1).action).toBe('AUTHZ_FORBIDDEN');
  });

  it('prevents duplicate registration without revealing account existence (FR-AUTH-08)', async () => {
    await app.inject({
      method: 'POST',
      url: '/api/v1/auth/register/buyer',
      payload: {
        displayName: 'First User',
        email: 'dup@example.com',
        password: 'Password123',
        buyerType: 'INDIVIDUAL',
        city: 'Kochi',
        state: 'Kerala',
        consents: {
          [CONSENT_PURPOSES.PLATFORM_TERMS]: true,
          [CONSENT_PURPOSES.NON_TRANSACTIONAL_ACK]: true,
          [CONSENT_PURPOSES.ACCOUNT_DATA_PROCESSING]: true,
        },
      },
    });

    const dupRes = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/register/seller',
      payload: {
        displayName: 'Second User',
        dateOfBirth: '1992-01-01',
        email: 'DUP@example.com',
        password: 'Password123',
        city: 'Kochi',
        state: 'Kerala',
        consents: fullConsents,
      },
    });

    expect(dupRes.statusCode).toBe(400);
    expect(dupRes.json().error).toBe('REGISTRATION_UNAVAILABLE');
    expect(dupRes.json().message).not.toMatch(/exists|already|taken|duplicate/i);
  });

  it('locks OTP after 5 wrong attempts and rate-limits login after 10 failures (FR-AUTH-01, FR-AUTH-06)', async () => {
    const regRes = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/register/buyer',
      payload: {
        displayName: 'OTP Tester',
        mobile: '+919988776655',
        buyerType: 'INDIVIDUAL',
        city: 'Pune',
        state: 'Maharashtra',
        consents: {
          [CONSENT_PURPOSES.PLATFORM_TERMS]: true,
          [CONSENT_PURPOSES.NON_TRANSACTIONAL_ACK]: true,
          [CONSENT_PURPOSES.ACCOUNT_DATA_PROCESSING]: true,
        },
      },
    });

    const challengeId = regRes.json().verificationChallenge.challengeId;
    const realOtp = smsSink[0].otp;
    const wrongOtp = realOtp === '000000' ? '111111' : '000000';

    for (let i = 0; i < 4; i += 1) {
      const attempt = await app.inject({
        method: 'POST',
        url: '/api/v1/auth/verify-channel',
        payload: { challengeId, otp: wrongOtp },
      });
      expect(attempt.statusCode).toBe(400);
    }

    const fifth = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/verify-channel',
      payload: { challengeId, otp: wrongOtp },
    });
    expect(fifth.statusCode).toBe(429);
    expect(fifth.headers['retry-after']).toBeDefined();

    // Password login rate limit (10 per account/hour)
    for (let i = 0; i < 10; i += 1) {
      const fail = await app.inject({
        method: 'POST',
        url: '/api/v1/auth/login/password',
        payload: { email: 'locktest@example.com', password: 'WrongPassword1' },
      });
      expect(fail.statusCode).toBe(401);
    }
    const eleventh = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/login/password',
      payload: { email: 'locktest@example.com', password: 'WrongPassword1' },
    });
    expect(eleventh.statusCode).toBe(429);
    expect(eleventh.headers['retry-after']).toBeDefined();
  });

  it('rolls back user creation if audit log write fails (SA-05, NFR-AUD-01)', async () => {
    const failingApp = await buildApp({
      env: loadEnv({ NODE_ENV: 'test' }),
      identityRepo: repo,
      auditLogger: {
        async log() {
          throw new Error('simulated audit write failure');
        },
      },
    });

    const res = await failingApp.inject({
      method: 'POST',
      url: '/api/v1/auth/register/buyer',
      payload: {
        displayName: 'Rollback Check',
        email: 'rollback@example.com',
        password: 'StrongPassword1',
        buyerType: 'INDIVIDUAL',
        city: 'Pune',
        state: 'Maharashtra',
        consents: {
          [CONSENT_PURPOSES.PLATFORM_TERMS]: true,
          [CONSENT_PURPOSES.NON_TRANSACTIONAL_ACK]: true,
          [CONSENT_PURPOSES.ACCOUNT_DATA_PROCESSING]: true,
        },
      },
    });

    expect(res.statusCode).toBe(500);
    expect(repo.state.users.size).toBe(0);
    await failingApp.close();
  });
});
