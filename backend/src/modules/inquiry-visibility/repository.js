import { INQUIRY_STATES, LISTING_STATUS } from '@divyang/shared';

export function createInquiryRepository(db) {
  return {
    rawDb: db,

    async transaction(fn) {
      return db.transaction(fn);
    },

    async findSellerWithUser(trxOrDb, sellerId) {
      return trxOrDb('seller_profiles as sp')
        .join('users as u', 'u.user_id', 'sp.seller_id')
        .select(
          'sp.*',
          'u.display_name',
          'u.email as user_email',
          'u.mobile as user_mobile',
          'u.email_verified as user_email_verified',
          'u.mobile_verified as user_mobile_verified',
          'u.account_status',
        )
        .where('sp.seller_id', sellerId)
        .whereNull('u.deleted_at')
        .first();
    },

    async findBuyerById(trxOrDb, buyerId) {
      return trxOrDb('users').where('user_id', buyerId).whereNull('deleted_at').first();
    },

    async findActiveListingById(trxOrDb, listingId) {
      return trxOrDb('listings as l')
        .where('l.listing_id', listingId)
        .where('l.status', LISTING_STATUS.ACTIVE)
        .whereNull('l.deleted_at')
        .first();
    },

    async updateSellerPrivacySettings(trx, sellerId, patch) {
      const [row] = await trx('seller_profiles')
        .where('seller_id', sellerId)
        .update({
          ...patch,
          updated_at: trx.fn.now(),
        })
        .returning('*');
      return row;
    },

    async stampRevealRetentionOnSwitch(trx, sellerId, retentionDays) {
      await trx.raw(
        `UPDATE inquiries
         SET reveal_access_until = contact_revealed_at + (? * INTERVAL '1 day'),
             updated_at = NOW()
         WHERE seller_id = ?
           AND state = 'ACCEPTED'
           AND contact_revealed_at IS NOT NULL
           AND reveal_access_until IS NULL`,
        [retentionDays, sellerId],
      );
    },

    async findLatestAcceptedRevealForBuyer(trxOrDb, sellerId, buyerId, now = new Date()) {
      return trxOrDb('inquiries')
        .where({ seller_id: sellerId, buyer_id: buyerId, state: INQUIRY_STATES.ACCEPTED })
        .where(function withinRetentionWindow() {
          this.whereNull('reveal_access_until').orWhere('reveal_access_until', '>', now);
        })
        .orderBy('contact_revealed_at', 'desc')
        .first();
    },

    async findInquiryById(trxOrDb, inquiryId) {
      return trxOrDb('inquiries as i')
        .join('seller_profiles as sp', 'sp.seller_id', 'i.seller_id')
        .join('users as su', 'su.user_id', 'i.seller_id')
        .join('users as bu', 'bu.user_id', 'i.buyer_id')
        .leftJoin('listings as l', 'l.listing_id', 'i.listing_id')
        .select(
          'i.*',
          'su.display_name as seller_name',
          'su.email as seller_user_email',
          'su.mobile as seller_user_mobile',
          'sp.contact_visibility as seller_contact_visibility',
          'sp.contact_phone as seller_contact_phone',
          'sp.contact_email as seller_contact_email',
          'sp.contact_whatsapp as seller_contact_whatsapp',
          'sp.selected_contact_channels as seller_selected_channels',
          'bu.display_name as buyer_user_name',
          'bu.email as buyer_user_email',
          'bu.mobile as buyer_user_mobile',
          'l.title as listing_title',
          'l.moq as listing_moq',
        )
        .where('i.inquiry_id', inquiryId)
        .first();
    },

    async countResubmissionsForOriginal(trxOrDb, originalInquiryId) {
      const row = await trxOrDb('inquiries')
        .where('resubmitted_from_inquiry_id', originalInquiryId)
        .count('* as cnt')
        .first();
      return Number(row?.cnt || 0);
    },

    async insertInquiry(trx, row) {
      const [inserted] = await trx('inquiries').insert(row).returning('*');
      return inserted;
    },

    async updateInquiry(trx, inquiryId, patch) {
      const [row] = await trx('inquiries')
        .where('inquiry_id', inquiryId)
        .update({
          ...patch,
          updated_at: trx.fn.now(),
        })
        .returning('*');
      return row;
    },

    async listInquiriesForBuyer(trxOrDb, buyerId) {
      return trxOrDb('inquiries as i')
        .join('seller_profiles as sp', 'sp.seller_id', 'i.seller_id')
        .join('users as su', 'su.user_id', 'i.seller_id')
        .leftJoin('listings as l', 'l.listing_id', 'i.listing_id')
        .select(
          'i.*',
          'su.display_name as seller_name',
          'sp.contact_visibility as seller_contact_visibility',
          'sp.contact_phone as seller_contact_phone',
          'sp.contact_email as seller_contact_email',
          'sp.contact_whatsapp as seller_contact_whatsapp',
          'sp.selected_contact_channels as seller_selected_channels',
          'l.title as listing_title',
          'l.moq as listing_moq',
          trxOrDb.raw(
            'EXISTS (SELECT 1 FROM inquiries sub WHERE sub.resubmitted_from_inquiry_id = i.inquiry_id) as already_resubmitted',
          ),
        )
        .where('i.buyer_id', buyerId)
        .orderBy('i.submitted_at', 'desc');
    },

    async listInquiriesForSeller(trxOrDb, sellerId) {
      return trxOrDb('inquiries as i')
        .join('users as su', 'su.user_id', 'i.seller_id')
        .leftJoin('listings as l', 'l.listing_id', 'i.listing_id')
        .select(
          'i.*',
          'su.display_name as seller_name',
          'l.title as listing_title',
          'l.moq as listing_moq',
        )
        .where('i.seller_id', sellerId)
        .orderBy('i.submitted_at', 'desc');
    },

    async listInAppNotifications(trxOrDb, userId) {
      return trxOrDb('notifications')
        .where({ user_id: userId, channel: 'IN_APP' })
        .orderBy('created_at', 'desc')
        .limit(50);
    },

    async markNotificationRead(trxOrDb, userId, notificationId) {
      const [updated] = await trxOrDb('notifications')
        .where({ user_id: userId, notification_id: notificationId })
        .update({ read_at: trxOrDb.fn.now() })
        .returning('*');
      return updated;
    },
  };
}
