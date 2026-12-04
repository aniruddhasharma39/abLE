export function createVerificationRepository(db) {
  return {
    async transaction(fn) {
      return db.transaction(fn);
    },

    async findSellerWithUser(trx, sellerId) {
      return trx('seller_profiles as sp')
        .join('users as u', 'u.user_id', 'sp.seller_id')
        .select(
          'sp.*',
          'u.display_name',
          'u.email',
          'u.mobile',
          'u.email_verified',
          'u.mobile_verified',
          'u.account_status',
        )
        .where('sp.seller_id', sellerId)
        .whereNull('u.deleted_at')
        .first();
    },

    async findExistingActiveUdidOwner(trx, udidNumberHash, excludeSellerId) {
      return trx('udid_verifications as uv')
        .join('users as u', 'u.user_id', 'uv.seller_id')
        .select('uv.verification_id', 'uv.seller_id')
        .where('uv.udid_number_hash', udidNumberHash)
        .whereIn('uv.status', ['SUBMITTED', 'APPROVED'])
        .whereNull('u.deleted_at')
        .whereNot('u.account_status', 'REMOVED')
        .whereNot('uv.seller_id', excludeSellerId)
        .first();
    },

    async findLatestVerificationForSeller(trx, sellerId) {
      return trx('udid_verifications')
        .where('seller_id', sellerId)
        .orderBy('attempt_no', 'desc')
        .first();
    },

    async insertDuplicateFlag(trx, flagRow) {
      const [row] = await trx('verification_flags').insert(flagRow).returning('*');
      return row;
    },

    async flagSellerProfile(trx, sellerId, fraudFlag) {
      await trx('seller_profiles')
        .where('seller_id', sellerId)
        .update({ fraud_flag: fraudFlag, updated_at: trx.fn.now() });
    },

    async insertVerification(trx, row) {
      const [inserted] = await trx('udid_verifications').insert(row).returning('*');
      return inserted;
    },

    async updateSellerVerificationState(trx, sellerId, { verificationState, verifiedAt = null }) {
      const patch = {
        verification_state: verificationState,
        updated_at: trx.fn.now(),
      };
      if (verifiedAt !== undefined) {
        patch.verified_at = verifiedAt;
      }
      await trx('seller_profiles').where('seller_id', sellerId).update(patch);
    },

    async findVerificationById(trx, verificationId) {
      return trx('udid_verifications as uv')
        .join('seller_profiles as sp', 'sp.seller_id', 'uv.seller_id')
        .join('users as u', 'u.user_id', 'uv.seller_id')
        .select(
          'uv.*',
          'sp.verification_state as seller_verification_state',
          'u.display_name as seller_name',
          'sp.city as seller_city',
          'sp.state as seller_state',
          'u.email as seller_email',
          'u.mobile as seller_mobile',
        )
        .where('uv.verification_id', verificationId)
        .whereNull('u.deleted_at')
        .first();
    },

    async findPriorReviewerForSeller(trx, sellerId, excludeVerificationId) {
      const row = await trx('udid_verifications')
        .where('seller_id', sellerId)
        .whereNot('verification_id', excludeVerificationId)
        .whereNotNull('reviewer_id')
        .orderBy('attempt_no', 'desc')
        .first();
      return row?.reviewer_id || null;
    },

    async updateVerificationDecision(
      trx,
      verificationId,
      { status, reviewerId, reasonCode, note, decidedAt },
    ) {
      const [updated] = await trx('udid_verifications')
        .where('verification_id', verificationId)
        .update({
          status,
          reviewer_id: reviewerId,
          decision_reason_code: reasonCode,
          decision_note: note,
          decided_at: decidedAt,
          updated_at: trx.fn.now(),
        })
        .returning('*');
      return updated;
    },

    async listQueue(filters = {}) {
      const query = db('udid_verifications as uv')
        .join('seller_profiles as sp', 'sp.seller_id', 'uv.seller_id')
        .join('users as u', 'u.user_id', 'uv.seller_id')
        .select(
          'uv.*',
          'u.display_name as seller_name',
          'sp.city as seller_city',
          'sp.state as seller_state',
        )
        .whereNull('u.deleted_at')
        .orderBy('uv.submitted_at', 'asc');

      if (filters.state) {
        query.where('uv.status', filters.state);
      }
      if (filters.flag) {
        query.where('uv.fraud_flag', filters.flag);
      }
      if (filters.reviewerId) {
        query.where('uv.reviewer_id', filters.reviewerId);
      }

      const items = await query;
      const duplicateFlags = await db('verification_flags')
        .orderBy('created_at', 'asc')
        .select('*');
      return { items, duplicateFlags };
    },
  };
}
