import { INQUIRY_STATES, VERIFICATION_STATES } from '../enums/index.js';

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

/**
 * SRS Section 3.3 Inquiry and Contact-Reveal State Machine transition table.
 * Declined, Expired, and Reported are final; re-submission creates a new inquiry at Submitted.
 */
export const INQUIRY_TRANSITIONS = Object.freeze({
  [INQUIRY_STATES.SUBMITTED]: Object.freeze([
    INQUIRY_STATES.ACCEPTED,
    INQUIRY_STATES.DECLINED,
    INQUIRY_STATES.EXPIRED,
    INQUIRY_STATES.REPORTED,
  ]),
  [INQUIRY_STATES.ACCEPTED]: Object.freeze([INQUIRY_STATES.REPORTED]),
  [INQUIRY_STATES.DECLINED]: Object.freeze([]),
  [INQUIRY_STATES.EXPIRED]: Object.freeze([]),
  [INQUIRY_STATES.REPORTED]: Object.freeze([]),
});

export function isAllowedInquiryTransition(fromState, toState) {
  const allowed = INQUIRY_TRANSITIONS[fromState];
  return Array.isArray(allowed) && allowed.includes(toState);
}
