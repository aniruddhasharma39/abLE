import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import type { Pool } from 'pg';
import { createApp } from '../app.js';
import { signAccessToken } from '../auth/tokens.js';
import { encryptUdid } from '../udid/crypto.js';
import { createMemoryStorageAdapter } from '../storage/adapter.js';
import {
  ALL_INQUIRY_STATES,
  canTransitionInquiryState,
  IllegalInquiryTransitionError,
  transitionInquiryState,
} from './stateMachine.js';
import { screenInquiryMessage } from './screening.js';
import { deliverWithRetry, renderAccessibleEmail } from '../notifications/service.js';
import { runInquirySchedulerJob } from '../jobs/inquiries.js';

const JWT_SECRET = 'test-jwt-secret-key-123456';
const SELLER_ID = '11111111-1111-4111-8111-111111111111';
const BUYER_ID = '22222222-2222-4222-8222-222222222222';
const INQ_ID = '33333333-3333-4333-8333-333333333333';

describe('Phase 6 State Machine, Screening & Notifications (SRS 3.3, FR-INQ-09, IF-NOT-04/05)', () => {
  it('enforces every 5x5 inquiry state transition pair', () => {
    for (const from of ALL_INQUIRY_STATES) {
      for (const to of ALL_INQUIRY_STATES) {
        if (canTransitionInquiryState(from, to)) {
          expect(transitionInquiryState(from, to)).toBe(to);
        } else {
          expect(() => transitionInquiryState(from, to)).toThrow(IllegalInquiryTransitionError);
        }
      }
    }
  });

  it('rejects inquiry messages with 2+ URLs, phone numbers, emails, or abuse terms', () => {
    expect(screenInquiryMessage('Looking to order 25 custom blue pottery sets for our annual conference.').ok).toBe(true);
    expect(screenInquiryMessage('Check https://a.com and https://b.com for our design specs.').rule).toBe('TOO_MANY_URLS');
    expect(screenInquiryMessage('Please call me on 9876543210 for custom pricing and delivery.').rule).toBe('PHONE_NOT_ALLOWED');
    expect(screenInquiryMessage('Email me at buyer@example.com with your catalog details.').rule).toBe('EMAIL_NOT_ALLOWED');
    expect(screenInquiryMessage('You are a total fraudster trying to overcharge everyone here.').rule).toBe('ABUSE_TERM');
  });

  it('retries failed notifications 3 times and generates accessible HTML + plain-text emails', async () => {
    let calls = 0;
    const failRes = await deliverWithRetry(
      async () => {
        calls++;
        throw new Error('SMTP timeout');
      },
      { maxRetries: 3, baseDelayMs: 1 },
    );
    expect(failRes.ok).toBe(false);
    expect(failRes.attempts).toBe(3);
    expect(calls).toBe(3);

    const email = renderAccessibleEmail('Inquiry Accepted', 'Contact Ready', ['Log in to view shared details.']);
    expect(email.htmlBody).toContain('<h1>Contact Ready</h1>');
    expect(email.htmlBody).toContain('<main role="main">');
    expect(email.textBody).toContain('Contact Ready');
  });
});

describe('Phase 6 Inquiry Routes, Atomic Reveal & Scheduler (FR-INQ-01..13, FR-PRIV-06..10)', () => {
  it('blocks inquiry submit when daily limit reached or buyer is blocked by seller', async () => {
    const buyerToken = signAccessToken({ sub: BUYER_ID, role: 'BUYER' }, JWT_SECRET);

    const makePool = (blocked: boolean, dayCount: number) =>
      ({
        query: vi.fn(async (sql: string) => {
          if (sql.includes('FROM users u') && sql.includes('LEFT JOIN seller_profiles')) {
            return { rows: [{ account_status: 'ACTIVE', role: 'BUYER', verification_state: null }] };
          }
          if (sql.includes('SELECT display_name, email, mobile, email_verified')) {
            return {
              rows: [
                {
                  display_name: 'Asha',
                  email: 'asha@example.com',
                  mobile: '+919800000001',
                  email_verified: true,
                  mobile_verified: true,
                  created_at: new Date(Date.now() - 10 * 86400_000).toISOString(),
                  inquiry_suspended_until: null,
                },
              ],
            };
          }
          if (sql.includes('SELECT sp.verification_state, u.email')) {
            return { rows: [{ verification_state: 'APPROVED', email: 'seller@example.com', mobile: '+919800000002' }] };
          }
          if (sql.includes('FROM seller_blocks')) {
            return { rows: blocked ? [{ '?column?': 1 }] : [] };
          }
          if (sql.includes('FROM inquiries WHERE buyer_id = $1 AND submitted_at')) {
            return { rows: [{ count: String(dayCount), oldest: new Date().toISOString() }] };
          }
          return { rows: [] };
        }),
      }) as unknown as Pool;

    const blockedApp = createApp({
      pool: makePool(true, 0),
      storage: createMemoryStorageAdapter(),
      jwtSecret: JWT_SECRET,
    });
    const blockedRes = await request(blockedApp)
      .post('/api/inquiries')
      .set('Authorization', `Bearer ${buyerToken}`)
      .send({
        sellerId: SELLER_ID,
        needType: 'INDIVIDUAL',
        locationCity: 'Jaipur',
        locationState: 'Rajasthan',
        preferredChannel: 'email',
        message: 'Interested in ordering custom handicrafts for an upcoming family event.',
        consentToShare: true,
      });
    expect(blockedRes.status).toBe(403);

    const limitApp = createApp({
      pool: makePool(false, 5),
      storage: createMemoryStorageAdapter(),
      jwtSecret: JWT_SECRET,
    });
    const limitRes = await request(limitApp)
      .post('/api/inquiries')
      .set('Authorization', `Bearer ${buyerToken}`)
      .send({
        sellerId: SELLER_ID,
        needType: 'INDIVIDUAL',
        locationCity: 'Jaipur',
        locationState: 'Rajasthan',
        preferredChannel: 'email',
        message: 'Interested in ordering custom handicrafts for an upcoming family event.',
        consentToShare: true,
      });
    expect(limitRes.status).toBe(429);
    expect(limitRes.body.error.nextAllowedAt).toBeTruthy();
  });

  it('rolls back entire contact reveal transaction on fault injection (T6-10) and enforces 30/24h reveal limit', async () => {
    const sellerToken = signAccessToken({ sub: SELLER_ID, role: 'SELLER_APPROVED' }, JWT_SECRET);
    const txOps: string[] = [];

    const makeTxPool = (revealCount: number) =>
      ({
        query: vi.fn(async (sql: string) => {
          if (sql.includes('FROM users u') && sql.includes('LEFT JOIN seller_profiles')) {
            return { rows: [{ account_status: 'ACTIVE', role: 'SELLER', verification_state: 'APPROVED' }] };
          }
          return { rows: [] };
        }),
        connect: vi.fn(async () => ({
          query: vi.fn(async (sql: string) => {
            txOps.push(sql);
            if (sql.includes('FROM inquiries i') && sql.includes('FOR UPDATE')) {
              return {
                rows: [
                  {
                    inquiry_id: INQ_ID,
                    buyer_id: BUYER_ID,
                    seller_id: SELLER_ID,
                    state: 'SUBMITTED',
                    buyer_contact_snapshot_enc: encryptUdid(JSON.stringify({ name: 'Asha', mobile: '9999999999' })),
                    reveal_channels: ['phone'],
                    buyer_email: 'b@example.com',
                    buyer_mobile: null,
                    seller_email: 's@example.com',
                    seller_mobile: null,
                  },
                ],
              };
            }
            if (sql.includes('FROM contact_reveal_events WHERE buyer_id')) {
              return { rows: [{ count: String(revealCount) }] };
            }
            return { rows: [] };
          }),
          release: vi.fn(),
        })),
      }) as unknown as Pool;

    const faultApp = createApp({
      pool: makeTxPool(0),
      storage: createMemoryStorageAdapter(),
      jwtSecret: JWT_SECRET,
      nodeEnv: 'development',
    });
    const faultRes = await request(faultApp)
      .post(`/api/seller/inquiries/${INQ_ID}/accept`)
      .set('Authorization', `Bearer ${sellerToken}`)
      .set('x-dev-fault', 'reveal')
      .send({ channels: ['phone'] });
    expect(faultRes.status).toBe(500);
    expect(txOps).toContain('ROLLBACK');
    expect(txOps).not.toContain('COMMIT');

    const rateApp = createApp({
      pool: makeTxPool(30),
      storage: createMemoryStorageAdapter(),
      jwtSecret: JWT_SECRET,
    });
    const rateRes = await request(rateApp)
      .post(`/api/seller/inquiries/${INQ_ID}/accept`)
      .set('Authorization', `Bearer ${sellerToken}`)
      .send({ channels: ['phone'] });
    expect(rateRes.status).toBe(429);
    expect(rateRes.body.error.code).toBe('REVEAL_RATE_LIMIT');
  });

  it('auto-suspends buyer after 3 REPORTED inquiries in 30 days and runs scheduler jobs (T6-08, T6-09, T6-11)', async () => {
    const sellerToken = signAccessToken({ sub: SELLER_ID, role: 'SELLER_APPROVED' }, JWT_SECRET);
    const executedSql: string[] = [];
    const mockPool = {
      query: vi.fn(async (sql: string) => {
        executedSql.push(sql);
        if (sql.includes('FROM users u') && sql.includes('LEFT JOIN seller_profiles')) {
          return { rows: [{ account_status: 'ACTIVE', role: 'SELLER', verification_state: 'APPROVED' }] };
        }
        if (sql.includes('SELECT state, buyer_id FROM inquiries')) {
          return { rows: [{ state: 'SUBMITTED', buyer_id: BUYER_ID }] };
        }
        if (sql.includes("state = 'REPORTED' AND responded_at")) {
          return { rows: [{ count: '3' }] };
        }
        if (sql.includes('day2_reminded_at IS NULL')) {
          return { rows: [{ inquiry_id: INQ_ID, seller_id: SELLER_ID }] };
        }
        if (sql.includes('day5_reminded_at IS NULL')) {
          return { rows: [{ inquiry_id: INQ_ID, seller_id: SELLER_ID }] };
        }
        if (sql.includes("WHERE state = 'SUBMITTED'") && sql.includes('expires_at <=')) {
          return { rows: [{ inquiry_id: INQ_ID, buyer_id: BUYER_ID }] };
        }
        if (sql.includes('UPDATE contact_reveal_events cre')) {
          return { rows: [{ inquiry_id: INQ_ID, buyer_id: BUYER_ID, seller_id: SELLER_ID }] };
        }
        if (sql.includes('UPDATE inquiries') && sql.includes('anonymized_at =')) {
          return { rows: [{ inquiry_id: INQ_ID }] };
        }
        return { rows: [] };
      }),
    } as unknown as Pool;

    const app = createApp({ pool: mockPool, storage: createMemoryStorageAdapter(), jwtSecret: JWT_SECRET });
    const rptRes = await request(app)
      .post(`/api/seller/inquiries/${INQ_ID}/report`)
      .set('Authorization', `Bearer ${sellerToken}`)
      .send({ reasonCode: 'SPAM' });
    expect(rptRes.status).toBe(200);
    expect(rptRes.body.buyerSuspended).toBe(true);
    expect(executedSql.some((s) => s.includes('SET inquiry_suspended_until'))).toBe(true);

    const jobRes = await runInquirySchedulerJob(mockPool, new Date('2027-04-01T00:00:00Z'));
    expect(jobRes).toEqual({
      day2Reminders: 1,
      day5Reminders: 1,
      expiredCount: 1,
      withdrawnReveals: 1,
      anonymizedCount: 1,
    });
  });
});
