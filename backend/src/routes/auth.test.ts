import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import type { Pool } from 'pg';
import { createApp } from '../app.js';
import { hashPassword } from '../auth/password.js';
import { hashToken } from '../auth/otp.js';
import { signAccessToken } from '../auth/tokens.js';
import { createMemoryStorageAdapter } from '../storage/adapter.js';
import { createDevNotificationProvider } from '../notifications/provider.js';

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

  it('POST /api/auth/login authenticates Admin directly with email and password without 2FA and records failed attempts', async () => {
    const adminHash = await hashPassword('AdminPassword123!');
    const queries: Array<{ sql: string; params?: unknown[] }> = [];
    const mockPool = {
      query: vi.fn(async (sql: string, params?: unknown[]) => {
        queries.push({ sql, params });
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
                admin_scope: 'SUPER_ADMIN',
              },
            ],
          };
        }
        return { rows: [] };
      }),
    } as unknown as Pool;

    const app = createApp({ pool: mockPool, storage: createMemoryStorageAdapter(), jwtSecret: JWT_SECRET });

    const badPwd = await request(app)
      .post('/api/auth/login')
      .send({ email: 'admin@able.in', password: 'WrongPassword123!' });
    expect(badPwd.status).toBe(401);
    expect(queries.some((q) => q.sql.includes('INSERT INTO login_attempts'))).toBe(true);

    const loginRes = await request(app)
      .post('/api/auth/login')
      .send({ email: 'admin@able.in', password: 'AdminPassword123!' });
    expect(loginRes.status).toBe(200);
    expect(loginRes.body.mfaRequired).toBeUndefined();
    expect(loginRes.body.role).toBe('ADMIN');
    expect(loginRes.body.accessToken).toBeTruthy();
    expect(loginRes.body.refreshToken).toBeTruthy();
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

  it('POST /api/auth/otp/request sends email OTP and cleans up challenge on delivery failure', async () => {
    const deletedIds: string[] = [];
    const notifications = createDevNotificationProvider();
    const sendEmailSpy = vi.spyOn(notifications, 'sendEmail');

    const mockPool = {
      query: vi.fn(async (sql: string, params?: unknown[]) => {
        if (sql.includes('FROM otp_challenges') && sql.includes('locked_until > NOW()')) {
          return { rows: [] };
        }
        if (sql.includes('FROM seller_profiles WHERE managed_by_flag')) {
          return { rows: [] };
        }
        if (sql.includes('SELECT 1 FROM users')) {
          return { rows: [] };
        }
        if (sql.includes('INSERT INTO otp_challenges')) {
          return { rows: [{ challenge_id: 'ch-1' }] };
        }
        if (sql.includes('DELETE FROM otp_challenges')) {
          deletedIds.push(String(params?.[0] ?? ''));
          return { rows: [] };
        }
        return { rows: [] };
      }),
    } as unknown as Pool;

    const app = createApp({
      pool: mockPool,
      storage: createMemoryStorageAdapter(),
      jwtSecret: JWT_SECRET,
      notificationProvider: notifications,
    });

    const okRes = await request(app)
      .post('/api/auth/otp/request')
      .send({ target: 'Buyer@Example.com', purpose: 'REGISTER' });
    expect(okRes.status).toBe(200);
    expect(sendEmailSpy).toHaveBeenCalledTimes(1);
    const [recipient, subject, textBody, htmlBody] = sendEmailSpy.mock.calls[0]!;
    expect(recipient).toBe('buyer@example.com');
    expect(subject).toContain('Verification Code');
    expect(textBody).toMatch(/\b\d{6}\b/);
    expect(htmlBody).toContain('<main role="main">');

    sendEmailSpy.mockRejectedValueOnce(new Error('Brevo IP rejected'));
    const failRes = await request(app)
      .post('/api/auth/otp/request')
      .send({ target: 'buyer@example.com', purpose: 'REGISTER' });
    expect(failRes.status).toBe(502);
    expect(failRes.body.error.code).toBe('OTP_DELIVERY_FAILED');
    expect(deletedIds).toEqual(['ch-1']);
  });

  it('POST /api/auth/otp/login authenticates active Buyer via case-insensitive email OTP', async () => {
    const queries: Array<{ sql: string; params?: unknown[] }> = [];
    const mockPool = {
      query: vi.fn(async (sql: string, params?: unknown[]) => {
        queries.push({ sql, params });
        if (sql.includes('FROM otp_challenges')) {
          return {
            rows: [
              {
                challenge_id: 'otp-login-1',
                code_hash: hashToken('654321'),
                attempts: 0,
                locked_until: null,
                expires_at: new Date(Date.now() + 60_000),
                consumed_at: null,
              },
            ],
          };
        }
        if (sql.includes('SELECT user_id, role, account_status FROM users')) {
          return {
            rows: [{ user_id: 'buyer-email-1', role: 'BUYER', account_status: 'ACTIVE' }],
          };
        }
        return { rows: [] };
      }),
    } as unknown as Pool;

    const app = createApp({ pool: mockPool, storage: createMemoryStorageAdapter(), jwtSecret: JWT_SECRET });
    const res = await request(app).post('/api/auth/otp/login').send({
      target: 'Buyer@Example.com',
      otpCode: '654321',
    });
    expect(res.status).toBe(200);
    expect(res.body.accessToken).toBeTruthy();
    expect(res.body.role).toBe('BUYER');
    const otpQuery = queries.find((q) => q.sql.includes('FROM otp_challenges'));
    expect(otpQuery?.params?.[0]).toBe('buyer@example.com');
  });

  it('GET and PATCH /api/auth/me returns profile with avatarUrl and updates details cleanly', async () => {
    const sellerToken = signAccessToken({ sub: 'seller-me-1', role: 'SELLER_APPROVED' }, JWT_SECRET);
    const updates: unknown[] = [];
    const mockPool = {
      query: vi.fn(async (sql: string, params?: unknown[]) => {
        if (sql.includes('FROM users u') && sql.includes('LEFT JOIN seller_profiles')) {
          if (sql.includes('avatar_media_id')) {
            return {
              rows: [
                {
                  user_id: 'seller-me-1',
                  role: 'SELLER',
                  admin_scope: null,
                  display_name: 'Meera Kumari',
                  email: 'meera@example.com',
                  mobile: '+919800000001',
                  city: 'Jaipur',
                  state: 'Rajasthan',
                  account_status: 'ACTIVE',
                  verification_state: 'APPROVED',
                  slug: 'meera-blue-pottery',
                  headline: 'Pottery Artist',
                  availability_status: 'AVAILABLE',
                  avatar_media_id: 'media-avatar-1',
                },
              ],
            };
          }
          return { rows: [{ account_status: 'ACTIVE', role: 'SELLER', verification_state: 'APPROVED' }] };
        }
        if (sql.includes('UPDATE users') && sql.includes('display_name')) {
          updates.push(params);
          return { rows: [] };
        }
        return { rows: [] };
      }),
    } as unknown as Pool;

    const app = createApp({ pool: mockPool, storage: createMemoryStorageAdapter(), jwtSecret: JWT_SECRET });
    const meRes = await request(app)
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${sellerToken}`)
      .set('Origin', 'https://able-marketplace.vercel.app');

    expect(meRes.status).toBe(200);
    expect(meRes.headers['access-control-allow-origin']).toBe('https://able-marketplace.vercel.app');
    expect(meRes.body.user.avatarUrl).toBe('/api/media/media-avatar-1');
    expect(meRes.body.user.slug).toBe('meera-blue-pottery');

    const patchRes = await request(app)
      .patch('/api/auth/me')
      .set('Authorization', `Bearer ${sellerToken}`)
      .send({ displayName: 'Meera Studio', city: 'Jaipur', state: 'Rajasthan' });
    expect(patchRes.status).toBe(200);
    expect(patchRes.body.updated).toBe(true);
    expect(updates).toHaveLength(1);
  });
});
