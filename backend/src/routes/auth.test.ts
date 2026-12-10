import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import type { Pool } from 'pg';
import { createApp } from '../app.js';
import { hashPassword } from '../auth/password.js';
import { hashToken } from '../auth/otp.js';
import { signAccessToken } from '../auth/tokens.js';
import { createMemoryStorageAdapter } from '../storage/adapter.js';

const JWT_SECRET = 'test-jwt-secret-key-123456';

describe('Restored Auth Routes (merge 7aa90a8 regression fixes)', () => {
  it('GET /api/auth/authorize enforces RBAC and audits 403 denials', async () => {
    const queries: string[] = [];
    const mockPool = {
      query: vi.fn(async (sql: string) => {
        queries.push(sql);
        if (sql.includes('FROM users u')) {
          return { rows: [{ account_status: 'ACTIVE', role: 'BUYER', verification_state: null }] };
        }
        return { rows: [] };
      }),
    } as unknown as Pool;

    const app = createApp({ pool: mockPool, storage: createMemoryStorageAdapter(), jwtSecret: JWT_SECRET });
    const buyerToken = signAccessToken({ sub: 'buyer-1', role: 'BUYER' }, JWT_SECRET);
    const sellerToken = signAccessToken({ sub: 'seller-1', role: 'SELLER_OTHER' }, JWT_SECRET);

    const denied = await request(app)
      .get('/api/auth/authorize?capability=approve_reject_seller&path=/admin/verifications')
      .set('Authorization', `Bearer ${buyerToken}`);
    expect(denied.status).toBe(403);
    expect(queries.some((q) => q.includes('INSERT INTO audit_logs'))).toBe(true);

    const allowed = await request(app)
      .get('/api/auth/authorize?capability=manage_listing&path=/seller/verification')
      .set('Authorization', `Bearer ${sellerToken}`);
    expect(allowed.status).toBe(200);
    expect(allowed.body).toEqual({ allowed: true, role: 'SELLER_OTHER' });
  });

  it('POST /api/auth/login enforces two-step Admin TOTP and records failed MFA attempts', async () => {
    const adminHash = await hashPassword('AdminPassword123!');
    const queries: string[] = [];
    const mockPool = {
      query: vi.fn(async (sql: string) => {
        queries.push(sql);
        if (sql.includes('FROM login_attempts')) {
          return { rows: [{ count: '0', oldest: null }] };
        }
        if (sql.includes('SELECT user_id, role, password_hash')) {
          return {
            rows: [
              {
                user_id: 'admin-1',
                role: 'ADMIN',
                password_hash: adminHash,
                account_status: 'ACTIVE',
                mfa_secret_enc: 'JBSWY3DPEHPK3PXP',
              },
            ],
          };
        }
        return { rows: [] };
      }),
    } as unknown as Pool;

    const app = createApp({ pool: mockPool, storage: createMemoryStorageAdapter(), jwtSecret: JWT_SECRET });

    const step1 = await request(app)
      .post('/api/auth/login')
      .send({ email: 'admin@divyang-marketplace.local', password: 'AdminPassword123!' });
    expect(step1.status).toBe(200);
    expect(step1.body).toEqual({ mfaRequired: true });

    const badMfa = await request(app)
      .post('/api/auth/login')
      .send({ email: 'admin@divyang-marketplace.local', password: 'AdminPassword123!', totpCode: '000000' });
    expect(badMfa.status).toBe(401);
    expect(queries.some((q) => q.includes('INSERT INTO login_attempts'))).toBe(true);
  });

  it('POST /api/auth/refresh rotates refresh tokens and returns new accessToken', async () => {
    const queries: string[] = [];
    const mockPool = {
      query: vi.fn(async (sql: string) => {
        queries.push(sql);
        if (sql.includes('FROM refresh_tokens')) {
          return { rows: [{ token_id: 'rt-1', user_id: 'buyer-1' }] };
        }
        if (sql.includes('SELECT role, account_status FROM users')) {
          return { rows: [{ role: 'BUYER', account_status: 'ACTIVE' }] };
        }
        return { rows: [] };
      }),
    } as unknown as Pool;

    const app = createApp({ pool: mockPool, storage: createMemoryStorageAdapter(), jwtSecret: JWT_SECRET });
    const res = await request(app).post('/api/auth/refresh').send({ refreshToken: 'raw-refresh-token' });
    expect(res.status).toBe(200);
    expect(res.body.accessToken).toBeTruthy();
    expect(res.body.refreshToken).toBeTruthy();
    expect(queries.some((q) => q.includes('UPDATE refresh_tokens SET revoked_at = NOW()'))).toBe(true);
  });

  it('Password reset validates and consumes single-use token', async () => {
    const rawToken = 'reset-token-123';
    const tokenHash = hashToken(rawToken);
    let used = false;

    const mockPool = {
      query: vi.fn(async (sql: string, params?: unknown[]) => {
        if (sql.includes('SELECT reset_id FROM password_resets')) {
          return { rows: !used && params?.[0] === tokenHash ? [{ reset_id: 'r1' }] : [] };
        }
        if (sql.includes('UPDATE password_resets')) {
          if (!used && params?.[0] === tokenHash) {
            used = true;
            return { rows: [{ user_id: 'user-1' }] };
          }
          return { rows: [] };
        }
        return { rows: [] };
      }),
    } as unknown as Pool;

    const app = createApp({ pool: mockPool, storage: createMemoryStorageAdapter(), jwtSecret: JWT_SECRET });

    const validRes = await request(app).get(`/api/auth/password-reset/validate?token=${rawToken}`);
    expect(validRes.status).toBe(200);

    const confirm1 = await request(app)
      .post('/api/auth/password-reset/confirm')
      .send({ token: rawToken, newPassword: 'NewPass123' });
    expect(confirm1.status).toBe(200);

    const confirm2 = await request(app)
      .post('/api/auth/password-reset/confirm')
      .send({ token: rawToken, newPassword: 'NewPass123' });
    expect(confirm2.status).toBe(400);
  });

  it('GET /api/auth/seller/draft returns saved seller draft', async () => {
    const sellerToken = signAccessToken({ sub: 'seller-1', role: 'SELLER_OTHER' }, JWT_SECRET);
    const mockPool = {
      query: vi.fn(async (sql: string) => {
        if (sql.includes('FROM users u') && sql.includes('LEFT JOIN seller_profiles')) {
          return { rows: [{ account_status: 'ACTIVE', role: 'SELLER', verification_state: 'DRAFT' }] };
        }
        if (sql.includes('JOIN seller_profiles sp ON sp.seller_id = u.user_id')) {
          return {
            rows: [
              {
                display_name: 'Rohan Artisan',
                dob: '1995-05-01',
                gender: '',
                city: 'Jaipur',
                state: 'Rajasthan',
                mobile: '9876543210',
                email: 'seller@example.com',
                managed_by_flag: false,
                manager_name: null,
                manager_relation: null,
                manager_mobile: null,
                verification_state: 'DRAFT',
              },
            ],
          };
        }
        return { rows: [] };
      }),
    } as unknown as Pool;

    const app = createApp({ pool: mockPool, storage: createMemoryStorageAdapter(), jwtSecret: JWT_SECRET });
    const res = await request(app).get('/api/auth/seller/draft').set('Authorization', `Bearer ${sellerToken}`);
    expect(res.status).toBe(200);
    expect(res.body.displayName).toBe('Rohan Artisan');
    expect(res.body.verificationState).toBe('DRAFT');
  });

  it('POST /api/auth/register/buyer consumes OTP once and marks channel verified', async () => {
    const queries: string[] = [];
    const mockPool = {
      query: vi.fn(async (sql: string) => {
        queries.push(sql);
        if (sql.includes('FROM otp_challenges')) {
          return {
            rows: [
              {
                challenge_id: 'otp-1',
                code_hash: hashToken('123456'),
                attempts: 0,
                locked_until: null,
                expires_at: new Date(Date.now() + 60_000),
                consumed_at: null,
              },
            ],
          };
        }
        if (sql.includes('SELECT 1 FROM users')) {
          return { rows: [] };
        }
        return { rows: [] };
      }),
    } as unknown as Pool;

    const app = createApp({ pool: mockPool, storage: createMemoryStorageAdapter(), jwtSecret: JWT_SECRET });
    const captchaRes = await request(app).get('/api/auth/captcha');
    const answer = String(captchaRes.body.promptParams.a + captchaRes.body.promptParams.b);

    const res = await request(app).post('/api/auth/register/buyer').send({
      displayName: 'Test Buyer',
      mobile: '9876543210',
      buyerType: 'INDIVIDUAL',
      city: 'Jaipur',
      state: 'Rajasthan',
      otpCode: '123456',
      captchaId: captchaRes.body.challengeId,
      captchaAnswer: answer,
      consent: { account: true },
    });
    expect(res.status).toBe(201);
    expect(res.body.accessToken).toBeTruthy();
    const consumeCalls = queries.filter((q) => q.includes('UPDATE otp_challenges SET consumed_at = NOW()'));
    expect(consumeCalls).toHaveLength(1);
  });
});
