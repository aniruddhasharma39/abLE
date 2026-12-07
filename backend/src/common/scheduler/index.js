import { PgBoss } from 'pg-boss';
import { INQUIRY_STATES, USER_ROLES } from '@divyang/shared';

const ONE_DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Runs one pass of Inquiry lifecycle maintenance inside transactions (FR-INQ-05, FR-INQ-07, RK-10, DEC-11):
 * 1. Finalize any pending Declines whose 10s undo window has elapsed.
 * 2. Send Day-2 and Day-5 unanswered inquiry reminders to Sellers.
 * 3. Expire unanswered inquiries after 7 days and notify Buyer + Seller.
 */
export async function processInquiryMaintenance({
  db,
  notificationService,
  auditLogger,
  now = new Date(),
}) {
  const nowDate = now instanceof Date ? now : new Date(now);
  const summary = {
    finalizedDeclines: 0,
    day2Reminders: 0,
    day5Reminders: 0,
    expiredInquiries: 0,
  };

  // 1. Finalize pending Declines past their 10s undo window (DEC-11).
  const dueDeclines = await db('inquiries')
    .where('state', INQUIRY_STATES.SUBMITTED)
    .whereNotNull('pending_decline_until')
    .where('pending_decline_until', '<=', nowDate)
    .select('inquiry_id');

  for (const item of dueDeclines) {
    await db.transaction(async (trx) => {
      const row = await trx('inquiries as i')
        .join('users as bu', 'bu.user_id', 'i.buyer_id')
        .select('i.*', 'bu.email as buyer_email', 'bu.mobile as buyer_mobile')
        .where('i.inquiry_id', item.inquiry_id)
        .where('i.state', INQUIRY_STATES.SUBMITTED)
        .whereNotNull('i.pending_decline_until')
        .where('i.pending_decline_until', '<=', nowDate)
        .first();

      if (!row) return;

      await trx('inquiries').where('inquiry_id', row.inquiry_id).update({
        state: INQUIRY_STATES.DECLINED,
        responded_at: row.pending_decline_until,
        pending_decline_until: null,
        updated_at: trx.fn.now(),
      });

      await notificationService.notify(trx, {
        userId: row.buyer_id,
        event: 'INQUIRY_DECLINED',
        title: 'Inquiry declined by seller',
        body: 'The seller is unable to take this request at the moment. You can explore other verified sellers.',
        metadata: { inquiryId: row.inquiry_id, reason: row.decline_reason || null },
        email: row.buyer_email,
        mobile: row.buyer_mobile,
        channels: ['IN_APP', 'EMAIL'],
      });

      await auditLogger.log(trx, {
        actorId: row.seller_id,
        actorRole: USER_ROLES.SELLER,
        action: 'INQUIRY_DECLINED',
        targetType: 'INQUIRY',
        targetId: row.inquiry_id,
        beforeState: { state: INQUIRY_STATES.SUBMITTED },
        afterState: { state: INQUIRY_STATES.DECLINED, reason: row.decline_reason || null },
      });

      summary.finalizedDeclines += 1;
    });
  }

  // 2. Day-2 unanswered reminder (FR-INQ-07).
  const twoDaysAgo = new Date(nowDate.getTime() - 2 * ONE_DAY_MS);
  const fiveDaysAgo = new Date(nowDate.getTime() - 5 * ONE_DAY_MS);

  const day2Candidates = await db('inquiries')
    .where('state', INQUIRY_STATES.SUBMITTED)
    .whereNull('pending_decline_until')
    .whereNull('reminder_day2_sent_at')
    .where('submitted_at', '<=', twoDaysAgo)
    .where('submitted_at', '>', fiveDaysAgo)
    .where('expires_at', '>', nowDate)
    .select('inquiry_id');

  for (const item of day2Candidates) {
    await db.transaction(async (trx) => {
      const row = await trx('inquiries as i')
        .join('users as su', 'su.user_id', 'i.seller_id')
        .select('i.*', 'su.email as seller_email', 'su.mobile as seller_mobile')
        .where('i.inquiry_id', item.inquiry_id)
        .whereNull('i.reminder_day2_sent_at')
        .where('i.state', INQUIRY_STATES.SUBMITTED)
        .first();
      if (!row) return;

      await trx('inquiries')
        .where('inquiry_id', row.inquiry_id)
        .update({ reminder_day2_sent_at: nowDate, updated_at: trx.fn.now() });

      await notificationService.notify(trx, {
        userId: row.seller_id,
        event: 'INQUIRY_REMINDER_DAY2',
        title: 'Reminder: Buyer inquiry awaiting your response',
        body: 'You have an unanswered buyer inquiry from 2 days ago. Respond before day 7 to avoid expiry.',
        metadata: { inquiryId: row.inquiry_id },
        email: row.seller_email,
        mobile: row.seller_mobile,
        channels: ['IN_APP', 'EMAIL', 'SMS'],
      });

      summary.day2Reminders += 1;
    });
  }

  // 3. Day-5 unanswered reminder (FR-INQ-07).
  const day5Candidates = await db('inquiries')
    .where('state', INQUIRY_STATES.SUBMITTED)
    .whereNull('pending_decline_until')
    .whereNull('reminder_day5_sent_at')
    .where('submitted_at', '<=', fiveDaysAgo)
    .where('expires_at', '>', nowDate)
    .select('inquiry_id');

  for (const item of day5Candidates) {
    await db.transaction(async (trx) => {
      const row = await trx('inquiries as i')
        .join('users as su', 'su.user_id', 'i.seller_id')
        .select('i.*', 'su.email as seller_email', 'su.mobile as seller_mobile')
        .where('i.inquiry_id', item.inquiry_id)
        .whereNull('i.reminder_day5_sent_at')
        .where('i.state', INQUIRY_STATES.SUBMITTED)
        .first();
      if (!row) return;

      await trx('inquiries')
        .where('inquiry_id', row.inquiry_id)
        .update({ reminder_day5_sent_at: nowDate, updated_at: trx.fn.now() });

      await notificationService.notify(trx, {
        userId: row.seller_id,
        event: 'INQUIRY_REMINDER_DAY5',
        title: 'Urgent reminder: Inquiry expires in 2 days',
        body: 'An inquiry awaiting your response will expire in 2 days if left unanswered.',
        metadata: { inquiryId: row.inquiry_id },
        email: row.seller_email,
        mobile: row.seller_mobile,
        channels: ['IN_APP', 'EMAIL', 'SMS'],
      });

      summary.day5Reminders += 1;
    });
  }

  // 4. Expire inquiries past 7-day deadline (FR-INQ-07).
  const expiredCandidates = await db('inquiries')
    .where('state', INQUIRY_STATES.SUBMITTED)
    .whereNull('pending_decline_until')
    .where('expires_at', '<=', nowDate)
    .select('inquiry_id');

  for (const item of expiredCandidates) {
    await db.transaction(async (trx) => {
      const row = await trx('inquiries as i')
        .join('users as bu', 'bu.user_id', 'i.buyer_id')
        .select('i.*', 'bu.email as buyer_email', 'bu.mobile as buyer_mobile')
        .where('i.inquiry_id', item.inquiry_id)
        .where('i.state', INQUIRY_STATES.SUBMITTED)
        .where('i.expires_at', '<=', nowDate)
        .first();
      if (!row) return;

      await trx('inquiries').where('inquiry_id', row.inquiry_id).update({
        state: INQUIRY_STATES.EXPIRED,
        responded_at: nowDate,
        updated_at: trx.fn.now(),
      });

      await notificationService.notify(trx, {
        userId: row.buyer_id,
        event: 'INQUIRY_EXPIRED',
        title: 'Inquiry expired after 7 days',
        body: 'The seller did not respond within 7 days. You may re-submit this inquiry once.',
        metadata: { inquiryId: row.inquiry_id },
        email: row.buyer_email,
        mobile: row.buyer_mobile,
        channels: ['IN_APP', 'EMAIL'],
      });

      await auditLogger.log(trx, {
        actorId: null,
        actorRole: 'SYSTEM',
        action: 'INQUIRY_EXPIRED',
        targetType: 'INQUIRY',
        targetId: row.inquiry_id,
        beforeState: { state: INQUIRY_STATES.SUBMITTED },
        afterState: { state: INQUIRY_STATES.EXPIRED },
      });

      summary.expiredInquiries += 1;
    });
  }

  return summary;
}

/**
 * Starts hourly pg-boss maintenance worker for inquiries (ADR-006, FR-INQ-07).
 */
export async function startScheduler({ env, db, notificationService, auditLogger }) {
  if (!db || !env?.DATABASE_URL) {
    return { stop: async () => {} };
  }

  const boss = new PgBoss(env.DATABASE_URL);
  await boss.start();
  await boss.createQueue('inquiry-maintenance');
  await boss.schedule('inquiry-maintenance', '0 * * * *');
  await boss.work('inquiry-maintenance', async () => {
    await processInquiryMaintenance({ db, notificationService, auditLogger });
  });

  return {
    async stop() {
      await boss.stop();
    },
  };
}
