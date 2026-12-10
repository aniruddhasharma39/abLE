import 'dotenv/config';
import type { Pool } from 'pg';
import { loadEnv } from '../config/env.js';
import { createPool } from '../db/pool.js';
import { writeAuditLog } from '../audit/logger.js';
import { transitionInquiryState } from '../inquiries/stateMachine.js';

export interface InquiryJobResult {
  day2Reminders: number;
  day5Reminders: number;
  expiredCount: number;
  withdrawnReveals: number;
  anonymizedCount: number;
}

export async function runInquirySchedulerJob(
  pool: Pool,
  asOf: Date = new Date(),
): Promise<InquiryJobResult> {
  const asOfIso = asOf.toISOString();
  let day2Reminders = 0;
  let day5Reminders = 0;
  let expiredCount = 0;
  let withdrawnReveals = 0;
  let anonymizedCount = 0;

  // 1. Day-2 reminders
  const day2Res = await pool.query<{ inquiry_id: string; seller_id: string }>(
    `SELECT inquiry_id, seller_id
     FROM inquiries
     WHERE state = 'SUBMITTED'
       AND day2_reminded_at IS NULL
       AND submitted_at <= $1::timestamptz - INTERVAL '2 days'
       AND expires_at > $1::timestamptz`,
    [asOfIso],
  );
  for (const row of day2Res.rows) {
    await pool.query('UPDATE inquiries SET day2_reminded_at = $1 WHERE inquiry_id = $2', [
      asOfIso,
      row.inquiry_id,
    ]);
    await pool.query(
      "INSERT INTO notifications (user_id, event, channel, payload) VALUES ($1, 'INQUIRY_REMINDER', 'IN_APP', $2::jsonb)",
      [row.seller_id, JSON.stringify({ inquiryId: row.inquiry_id, day: 2 })],
    );
    day2Reminders++;
  }

  // 2. Day-5 reminders
  const day5Res = await pool.query<{ inquiry_id: string; seller_id: string }>(
    `SELECT inquiry_id, seller_id
     FROM inquiries
     WHERE state = 'SUBMITTED'
       AND day5_reminded_at IS NULL
       AND submitted_at <= $1::timestamptz - INTERVAL '5 days'
       AND expires_at > $1::timestamptz`,
    [asOfIso],
  );
  for (const row of day5Res.rows) {
    await pool.query('UPDATE inquiries SET day5_reminded_at = $1 WHERE inquiry_id = $2', [
      asOfIso,
      row.inquiry_id,
    ]);
    await pool.query(
      "INSERT INTO notifications (user_id, event, channel, payload) VALUES ($1, 'INQUIRY_REMINDER', 'IN_APP', $2::jsonb)",
      [row.seller_id, JSON.stringify({ inquiryId: row.inquiry_id, day: 5 })],
    );
    day5Reminders++;
  }

  // 3. 7-day expiry -> EXPIRED & notify Buyer (FR-INQ-07)
  const expRes = await pool.query<{ inquiry_id: string; buyer_id: string }>(
    `SELECT inquiry_id, buyer_id
     FROM inquiries
     WHERE state = 'SUBMITTED'
       AND expires_at <= $1::timestamptz`,
    [asOfIso],
  );
  for (const row of expRes.rows) {
    transitionInquiryState('SUBMITTED', 'EXPIRED');
    await pool.query(
      "UPDATE inquiries SET state = 'EXPIRED', responded_at = $1, updated_at = NOW() WHERE inquiry_id = $2",
      [asOfIso, row.inquiry_id],
    );
    await pool.query(
      "INSERT INTO notifications (user_id, event, channel, payload) VALUES ($1, 'INQUIRY_DECLINED_OR_EXPIRED', 'IN_APP', $2::jsonb)",
      [row.buyer_id, JSON.stringify({ inquiryId: row.inquiry_id, status: 'EXPIRED' })],
    );
    await writeAuditLog(pool, {
      actorId: null,
      actorRole: 'SCHEDULER',
      action: 'INQUIRY_EXPIRED',
      targetType: 'INQUIRY',
      targetId: row.inquiry_id,
      beforeState: { state: 'SUBMITTED' },
      afterState: { state: 'EXPIRED' },
    });
    expiredCount++;
  }

  // 4. Withdraw 90-day contact reveal access after Public -> Gated switch (FR-PRIV-08)
  const withdrawRes = await pool.query<{ inquiry_id: string; buyer_id: string; seller_id: string }>(
    `UPDATE contact_reveal_events cre
     SET revoked_at = $1::timestamptz
     FROM inquiries i
     WHERE cre.inquiry_id = i.inquiry_id
       AND cre.revoked_at IS NULL
       AND i.reveal_access_until IS NOT NULL
       AND i.reveal_access_until <= $1::timestamptz
     RETURNING cre.inquiry_id, cre.buyer_id, cre.seller_id`,
    [asOfIso],
  );
  for (const row of withdrawRes.rows) {
    await writeAuditLog(pool, {
      actorId: null,
      actorRole: 'SCHEDULER',
      action: 'CONTACT_REVEAL_90D_WITHDRAWN',
      targetType: 'INQUIRY',
      targetId: row.inquiry_id,
      afterState: { buyerId: row.buyer_id, sellerId: row.seller_id, revokedAt: asOfIso },
    });
    withdrawnReveals++;
  }

  // 5. Anonymize inquiries older than 24 months (FR-INQ-12)
  const anonRes = await pool.query<{ inquiry_id: string }>(
    `UPDATE inquiries
     SET buyer_contact_snapshot_enc = 'ANONYMIZED',
         message = '[ANONYMIZED AFTER 24 MONTHS]',
         org_name = NULL,
         designation = NULL,
         gstin = NULL,
         anonymized_at = $1::timestamptz
     WHERE anonymized_at IS NULL
       AND created_at <= $1::timestamptz - INTERVAL '24 months'
     RETURNING inquiry_id`,
    [asOfIso],
  );
  anonymizedCount = anonRes.rows.length;

  return {
    day2Reminders,
    day5Reminders,
    expiredCount,
    withdrawnReveals,
    anonymizedCount,
  };
}

// CLI entrypoint: npm run jobs:inquiries -- --as-of 2027-01-01
if (process.argv[1]?.endsWith('inquiries.ts') || process.argv[1]?.endsWith('inquiries.js')) {
  const idx = process.argv.indexOf('--as-of');
  const asOf = idx !== -1 && process.argv[idx + 1] ? new Date(process.argv[idx + 1]!) : new Date();
  const env = loadEnv();
  const pool = createPool(env.DATABASE_URL);
  runInquirySchedulerJob(pool, asOf)
    .then((res) => {
      console.log(`Inquiry scheduler completed as of ${asOf.toISOString()}:`, res);
      return pool.end();
    })
    .catch((err) => {
      console.error(err);
      process.exit(1);
    });
}
