import 'dotenv/config';
import type { Pool } from 'pg';
import { loadEnv } from '../config/env.js';
import { createPool } from '../db/pool.js';
import { transitionSellerState } from '../seller/stateMachine.js';
import { writeAuditLog } from '../audit/logger.js';
import { syncSellerInSearchIndex } from '../search/service.js';
import {
  createDevNotificationProvider,
  type NotificationProvider,
} from '../notifications/provider.js';
import { dispatchNotification } from '../notifications/service.js';

export interface ExpiryJobResult {
  expiredCount: number;
  remindedCount: number;
}

export async function runExpiryJob(
  pool: Pool,
  asOf: Date = new Date(),
  notifications: NotificationProvider = createDevNotificationProvider(),
): Promise<ExpiryJobResult> {
  const asOfDateStr = asOf.toISOString().slice(0, 10);
  let expiredCount = 0;
  let remindedCount = 0;

  // 1. Move APPROVED sellers with TEMPORARY UDIDs past valid_until to UDID_EXPIRED
  const expiredRes = await pool.query<{ seller_id: string; verification_id: string }>(
    `SELECT sp.seller_id, uv.verification_id
     FROM seller_profiles sp
     JOIN LATERAL (
       SELECT verification_id, validity_type, valid_until
       FROM udid_verifications
       WHERE seller_id = sp.seller_id AND status = 'APPROVED'
       ORDER BY decided_at DESC NULLS LAST LIMIT 1
     ) uv ON TRUE
     WHERE sp.verification_state = 'APPROVED'
       AND uv.validity_type = 'TEMPORARY'
       AND uv.valid_until < $1::date`,
    [asOfDateStr],
  );

  for (const row of expiredRes.rows) {
    transitionSellerState('APPROVED', 'UDID_EXPIRED');
    await pool.query(
      "UPDATE seller_profiles SET verification_state = 'UDID_EXPIRED', updated_at = NOW() WHERE seller_id = $1",
      [row.seller_id],
    );
    const contactRes = await pool.query<{ email: string | null; mobile: string | null }>(
      'SELECT email, mobile FROM users WHERE user_id = $1',
      [row.seller_id],
    );
    const contact = contactRes.rows[0];
    await dispatchNotification(pool, notifications, {
      userId: row.seller_id,
      event: 'UDID_EXPIRY',
      email: contact?.email ?? null,
      mobile: contact?.mobile ?? null,
      subject: 'Your Temporary UDID Verification Has Expired',
      heading: 'Temporary UDID Expired — Action Required',
      paragraphs: [
        'Your Temporary UDID validity period has ended and your public profile and listings are temporarily hidden.',
        'Please log in and upload a renewed UDID or disability certificate to restore your Approved status.',
      ],
      payload: { asOf: asOfDateStr },
    });
    await writeAuditLog(pool, {
      actorId: null,
      actorRole: 'SCHEDULER',
      action: 'SELLER_UDID_EXPIRED',
      targetType: 'SELLER_PROFILE',
      targetId: row.seller_id,
      beforeState: { verificationState: 'APPROVED' },
      afterState: { verificationState: 'UDID_EXPIRED' },
    });
    await syncSellerInSearchIndex(pool, row.seller_id).catch(() => {});
    expiredCount++;
  }

  // 2. Reminders at T-30, T-7, T-1 days
  for (const days of [30, 7, 1]) {
    const targetDate = new Date(asOf.getTime() + days * 86400_000).toISOString().slice(0, 10);
    const remRes = await pool.query<{ seller_id: string }>(
      `SELECT sp.seller_id
       FROM seller_profiles sp
       JOIN LATERAL (
         SELECT validity_type, valid_until
         FROM udid_verifications
         WHERE seller_id = sp.seller_id AND status = 'APPROVED'
         ORDER BY decided_at DESC NULLS LAST LIMIT 1
       ) uv ON TRUE
       WHERE sp.verification_state = 'APPROVED'
         AND uv.validity_type = 'TEMPORARY'
         AND uv.valid_until = $1::date`,
      [targetDate],
    );
    for (const row of remRes.rows) {
      const eventName = `UDID_EXPIRY_T_${days}`;
      const existing = await pool.query<{ notification_id: string }>(
        "SELECT notification_id FROM notifications WHERE user_id = $1 AND event = $2 AND payload->>'validUntil' = $3 LIMIT 1",
        [row.seller_id, eventName, targetDate],
      );
      if (existing.rows.length > 0) {
        continue;
      }
      await pool.query(
        'INSERT INTO notifications (user_id, event, channel, payload) VALUES ($1, $2, $3, $4::jsonb)',
        [row.seller_id, eventName, 'IN_APP', JSON.stringify({ validUntil: targetDate, daysRemaining: days })],
      );
      remindedCount++;
    }
  }

  return { expiredCount, remindedCount };
}

// CLI entrypoint: npm run jobs:expiry -- --as-of 2027-01-01
if (process.argv[1]?.endsWith('expiry.ts') || process.argv[1]?.endsWith('expiry.js')) {
  const idx = process.argv.indexOf('--as-of');
  const asOf = idx !== -1 && process.argv[idx + 1] ? new Date(process.argv[idx + 1]!) : new Date();
  const env = loadEnv();
  const pool = createPool(env.DATABASE_URL);
  runExpiryJob(pool, asOf)
    .then((res) => {
      console.log(`Expiry job completed as of ${asOf.toISOString()}:`, res);
      return pool.end();
    })
    .catch((err) => {
      console.error(err);
      process.exit(1);
    });
}
