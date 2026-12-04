import { LIMITS, VERIFICATION_RECORD_STATUS, VERIFICATION_REJECT_REASONS } from '@divyang/shared';

/**
 * UdidVerifier interface + Manual Admin implementation in v1 (AM-02, FR-UDID-07).
 * A government UDID-portal API implementation will replace/extend this in v2.
 */
export function createManualUdidVerifier() {
  const validReasons = new Set(Object.values(VERIFICATION_REJECT_REASONS));

  return {
    mode: 'MANUAL_ADMIN',

    async decide({ decision, reasonCode = null, note = null }) {
      if (
        decision !== VERIFICATION_RECORD_STATUS.APPROVED &&
        decision !== VERIFICATION_RECORD_STATUS.REJECTED
      ) {
        return {
          ok: false,
          error: 'INVALID_DECISION',
          message: 'Decision must be APPROVED or REJECTED.',
        };
      }

      if (decision === VERIFICATION_RECORD_STATUS.REJECTED) {
        if (!reasonCode || !validReasons.has(reasonCode)) {
          return {
            ok: false,
            error: 'REASON_CODE_REQUIRED',
            message: 'A valid rejection reason code is mandatory (FR-UDID-07).',
          };
        }
        const trimmedNote = typeof note === 'string' ? note.trim() : '';
        if (trimmedNote.length < LIMITS.UDID_REJECT_NOTE_MIN) {
          return {
            ok: false,
            error: 'REASON_NOTE_TOO_SHORT',
            message: `Rejection note must be at least ${LIMITS.UDID_REJECT_NOTE_MIN} characters (FR-UDID-07).`,
          };
        }
        return {
          ok: true,
          status: VERIFICATION_RECORD_STATUS.REJECTED,
          reasonCode,
          note: trimmedNote,
          mode: 'MANUAL_ADMIN',
        };
      }

      return {
        ok: true,
        status: VERIFICATION_RECORD_STATUS.APPROVED,
        reasonCode: reasonCode || null,
        note: typeof note === 'string' && note.trim() ? note.trim() : null,
        mode: 'MANUAL_ADMIN',
      };
    },
  };
}
