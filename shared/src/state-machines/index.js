import { VERIFICATION_STATES } from '../enums/index.js';

/**
 * SRS Section 3.2 Seller Verification State Machine transition table.
 * Any transition not listed MUST be refused with HTTP 409 and an audit entry.
 */
export const VERIFICATION_TRANSITIONS = Object.freeze({
  [VERIFICATION_STATES.DRAFT]: Object.freeze([VERIFICATION_STATES.PENDING_VERIFICATION]),
  [VERIFICATION_STATES.PENDING_VERIFICATION]: Object.freeze([
    VERIFICATION_STATES.APPROVED,
    VERIFICATION_STATES.REJECTED,
  ]),
  [VERIFICATION_STATES.REJECTED]: Object.freeze([VERIFICATION_STATES.PENDING_VERIFICATION]),
  [VERIFICATION_STATES.APPROVED]: Object.freeze([
    VERIFICATION_STATES.SUSPENDED,
    VERIFICATION_STATES.UDID_EXPIRED,
  ]),
  [VERIFICATION_STATES.SUSPENDED]: Object.freeze([
    VERIFICATION_STATES.APPROVED,
    VERIFICATION_STATES.UDID_EXPIRED,
  ]),
  [VERIFICATION_STATES.UDID_EXPIRED]: Object.freeze([VERIFICATION_STATES.PENDING_VERIFICATION]),
});

export function isAllowedVerificationTransition(fromState, toState) {
  const allowed = VERIFICATION_TRANSITIONS[fromState];
  return Array.isArray(allowed) && allowed.includes(toState);
}
