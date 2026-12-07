import { describe, expect, it } from 'vitest';
import {
  CAPABILITIES,
  DISCLAIMERS,
  INQUIRY_STATES,
  isAllowedInquiryTransition,
  isAllowedVerificationTransition,
  LIMITS,
  RBAC_ACTORS,
  RBAC_DECISION,
  RBAC_MATRIX,
  USER_ROLES,
  VERIFICATION_STATES,
} from '../src/index.js';

describe('@divyang/shared definitions', () => {
  it('defines immutable user roles and Phase 1a/1b limits', () => {
    expect(Object.values(USER_ROLES)).toEqual(['ADMIN', 'SELLER', 'BUYER']);
    expect(LIMITS.PASSWORD_MIN).toBe(10);
    expect(LIMITS.OTP_LENGTH).toBe(6);
    expect(LIMITS.UDID_FILE_MAX_BYTES).toBe(5 * 1024 * 1024);
    expect(LIMITS.UDID_REJECT_NOTE_MIN).toBe(20);
    expect(LIMITS.UDID_SIGNED_URL_MAX_SECONDS).toBe(300);
    expect(LIMITS.HEADLINE_MAX).toBe(120);
    expect(LIMITS.BIO_MAX).toBe(2000);
    expect(LIMITS.ALT_TEXT_MAX).toBe(250);
    expect(LIMITS.LISTING_TITLE_MAX).toBe(100);
    expect(LIMITS.SEARCH_PAGE_SIZE).toBe(20);
    expect(LIMITS.INQUIRY_MESSAGE_MIN).toBe(30);
    expect(LIMITS.INQUIRY_MESSAGE_MAX).toBe(1000);
    expect(LIMITS.INQUIRY_EXPIRY_DAYS).toBe(7);
    expect(LIMITS.REVEAL_RETENTION_DAYS).toBe(90);
    expect(DISCLAIMERS.NON_TRANSACTIONAL).toContain('not a party to the transaction');
  });

  it('defines every cell in the SRS 4.0 RBAC matrix', () => {
    const capabilities = Object.values(CAPABILITIES);
    const actors = Object.values(RBAC_ACTORS);
    expect(capabilities).toHaveLength(14);
    expect(actors).toHaveLength(5);

    for (const cap of capabilities) {
      for (const actor of actors) {
        expect(Object.values(RBAC_DECISION)).toContain(RBAC_MATRIX[cap][actor]);
      }
    }
  });

  it('enforces SRS Section 3.2 Seller Verification state machine transitions', () => {
    expect(
      isAllowedVerificationTransition(
        VERIFICATION_STATES.DRAFT,
        VERIFICATION_STATES.PENDING_VERIFICATION,
      ),
    ).toBe(true);
    expect(
      isAllowedVerificationTransition(VERIFICATION_STATES.DRAFT, VERIFICATION_STATES.APPROVED),
    ).toBe(false);
    expect(
      isAllowedVerificationTransition(
        VERIFICATION_STATES.PENDING_VERIFICATION,
        VERIFICATION_STATES.REJECTED,
      ),
    ).toBe(true);
    expect(
      isAllowedVerificationTransition(
        VERIFICATION_STATES.APPROVED,
        VERIFICATION_STATES.PENDING_VERIFICATION,
      ),
    ).toBe(false);
  });

  it('enforces SRS Section 3.3 Inquiry and Contact-Reveal state machine transitions', () => {
    expect(isAllowedInquiryTransition(INQUIRY_STATES.SUBMITTED, INQUIRY_STATES.ACCEPTED)).toBe(
      true,
    );
    expect(isAllowedInquiryTransition(INQUIRY_STATES.SUBMITTED, INQUIRY_STATES.EXPIRED)).toBe(true);
    expect(isAllowedInquiryTransition(INQUIRY_STATES.ACCEPTED, INQUIRY_STATES.REPORTED)).toBe(true);
    expect(isAllowedInquiryTransition(INQUIRY_STATES.ACCEPTED, INQUIRY_STATES.DECLINED)).toBe(
      false,
    );
    expect(isAllowedInquiryTransition(INQUIRY_STATES.EXPIRED, INQUIRY_STATES.ACCEPTED)).toBe(false);
    expect(isAllowedInquiryTransition(INQUIRY_STATES.DECLINED, INQUIRY_STATES.ACCEPTED)).toBe(
      false,
    );
  });

  it('enforces SRS Section 3.3 Inquiry and Contact-Reveal state machine transitions', () => {
    expect(
      isAllowedInquiryTransition(INQUIRY_STATES.SUBMITTED, INQUIRY_STATES.ACCEPTED),
    ).toBe(true);
    expect(
      isAllowedInquiryTransition(INQUIRY_STATES.SUBMITTED, INQUIRY_STATES.EXPIRED),
    ).toBe(true);
    expect(
      isAllowedInquiryTransition(INQUIRY_STATES.ACCEPTED, INQUIRY_STATES.REPORTED),
    ).toBe(true);
    expect(
      isAllowedInquiryTransition(INQUIRY_STATES.ACCEPTED, INQUIRY_STATES.DECLINED),
    ).toBe(false);
    expect(
      isAllowedInquiryTransition(INQUIRY_STATES.EXPIRED, INQUIRY_STATES.ACCEPTED),
    ).toBe(false);
    expect(
      isAllowedInquiryTransition(INQUIRY_STATES.DECLINED, INQUIRY_STATES.ACCEPTED),
    ).toBe(false);
  });
});
