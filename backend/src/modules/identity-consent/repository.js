import { USER_ROLES } from '@divyang/shared';

export function createIdentityRepository(db) {
  return {
    async transaction(fn) {
      return db.transaction(fn);
    },

    async findActiveUserByContact(trx, { email, mobile }) {
      const query = trx('users').whereNull('deleted_at');
      query.where((qb) => {
        let hasClause = false;
        if (email) {
          qb.whereRaw('LOWER(email) = LOWER(?)', [email]);
          hasClause = true;
        }
        if (mobile) {
          if (hasClause) {
            qb.orWhere('mobile', mobile);
          } else {
            qb.where('mobile', mobile);
          }
        }
      });
      return query.first();
    },

    async findUserWithProfileById(trx, userId) {
      return trx('users as u')
        .leftJoin('seller_profiles as sp', 'sp.seller_id', 'u.user_id')
        .select('u.*', 'sp.verification_state as seller_verification_state')
        .where('u.user_id', userId)
        .whereNull('u.deleted_at')
        .first();
    },

    async findUserByEmail(trx, email) {
      return trx('users as u')
        .leftJoin('seller_profiles as sp', 'sp.seller_id', 'u.user_id')
        .select('u.*', 'sp.verification_state as seller_verification_state')
        .whereRaw('LOWER(u.email) = LOWER(?)', [email])
        .whereNull('u.deleted_at')
        .first();
    },

    async findUserByMobile(trx, mobile) {
      return trx('users as u')
        .leftJoin('seller_profiles as sp', 'sp.seller_id', 'u.user_id')
        .select('u.*', 'sp.verification_state as seller_verification_state')
        .where('u.mobile', mobile)
        .whereNull('u.deleted_at')
        .first();
    },

    async insertUser(trx, userRow) {
      const [row] = await trx('users').insert(userRow).returning('*');
      return row;
    },

    async insertSellerProfile(trx, profileRow) {
      const [row] = await trx('seller_profiles').insert(profileRow).returning('*');
      return row;
    },

    async insertConsentRecords(trx, rows) {
      return trx('consent_records').insert(rows).returning('*');
    },

    async insertOtpChallenge(trx, row) {
      const [inserted] = await trx('otp_challenges').insert(row).returning('*');
      return inserted;
    },

    async findOtpChallengeById(trx, challengeId) {
      return trx('otp_challenges').where('challenge_id', challengeId).first();
    },

    async updateOtpChallenge(trx, challengeId, patch) {
      const [updated] = await trx('otp_challenges')
        .where('challenge_id', challengeId)
        .update({ ...patch, updated_at: trx.fn.now() })
        .returning('*');
      return updated;
    },

    async markUserChannelVerified(trx, userId, channel) {
      const patch =
        channel === 'MOBILE'
          ? { mobile_verified: true, updated_at: trx.fn.now() }
          : { email_verified: true, updated_at: trx.fn.now() };
      const [updated] = await trx('users').where('user_id', userId).update(patch).returning('*');
      return updated;
    },

    async updateUserLastLogin(trx, userId) {
      await trx('users')
        .where('user_id', userId)
        .update({ last_login_at: trx.fn.now(), updated_at: trx.fn.now() });
    },

    async updateSellerDraft(trx, sellerId, { userPatch, profilePatch }) {
      if (Object.keys(userPatch).length > 0) {
        await trx('users')
          .where({ user_id: sellerId, role: USER_ROLES.SELLER })
          .update({ ...userPatch, updated_at: trx.fn.now() });
      }
      if (Object.keys(profilePatch).length > 0) {
        await trx('seller_profiles')
          .where('seller_id', sellerId)
          .update({ ...profilePatch, updated_at: trx.fn.now() });
      }
      return this.findUserWithProfileById(trx, sellerId);
    },

    async insertSession(trx, sessionRow) {
      const [row] = await trx('sessions').insert(sessionRow).returning('*');
      return row;
    },

    async findActiveSessionById(sessionId) {
      return db('sessions as s')
        .join('users as u', 'u.user_id', 's.user_id')
        .leftJoin('seller_profiles as sp', 'sp.seller_id', 'u.user_id')
        .select(
          's.session_id',
          's.user_id',
          's.expires_at',
          's.revoked_at',
          'u.role',
          'u.admin_scopes',
          'u.email_verified',
          'u.mobile_verified',
          'u.account_status',
          'sp.verification_state as seller_verification_state',
        )
        .where('s.session_id', sessionId)
        .whereNull('u.deleted_at')
        .first();
    },

    async findSessionById(trx, sessionId) {
      return trx('sessions').where('session_id', sessionId).first();
    },

    async rotateSessionRefreshToken(trx, sessionId, newHash, newExpiresAt) {
      const [row] = await trx('sessions')
        .where('session_id', sessionId)
        .update({
          refresh_token_hash: newHash,
          expires_at: newExpiresAt,
          updated_at: trx.fn.now(),
        })
        .returning('*');
      return row;
    },

    async revokeSession(trx, sessionId, reason) {
      await trx('sessions').where('session_id', sessionId).whereNull('revoked_at').update({
        revoked_at: trx.fn.now(),
        revoke_reason: reason,
        updated_at: trx.fn.now(),
      });
    },

    async revokeAllUserSessions(trx, userId, reason) {
      await trx('sessions').where('user_id', userId).whereNull('revoked_at').update({
        revoked_at: trx.fn.now(),
        revoke_reason: reason,
        updated_at: trx.fn.now(),
      });
    },

    async listConsentsByUser(userId) {
      return db('consent_records')
        .where('user_id', userId)
        .orderBy('granted_at', 'desc')
        .select('*');
    },
  };
}
