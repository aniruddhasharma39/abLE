import { describe, expect, it } from 'vitest';
import { ADMIN_SCOPES, CAPABILITIES, USER_ROLES, VERIFICATION_STATES } from '@divyang/shared';
import { evaluateCapability } from '../src/common/rbac/index.js';

const guest = null;
const buyer = { userId: 'u-buyer', role: USER_ROLES.BUYER, adminScopes: [] };
const sellerApproved = { userId: 'u-seller-1', role: USER_ROLES.SELLER, adminScopes: [] };
const sellerDraft = { userId: 'u-seller-2', role: USER_ROLES.SELLER, adminScopes: [] };
const adminReviewer = {
  userId: 'u-admin-1',
  role: USER_ROLES.ADMIN,
  adminScopes: [ADMIN_SCOPES.REVIEWER],
};
const adminSuper = {
  userId: 'u-admin-2',
  role: USER_ROLES.ADMIN,
  adminScopes: [ADMIN_SCOPES.SUPER_ADMIN],
};

describe('SRS Section 4.0 RBAC Matrix (FR-AUTH-09)', () => {
  const cases = [
    // [capability, actorLabel, user, sellerState, isOwner, isDraft, expected]
    [CAPABILITIES.BROWSE_CARDS, 'Guest', guest, null, false, false, true],
    [CAPABILITIES.BROWSE_CARDS, 'Buyer', buyer, null, false, false, true],
    [
      CAPABILITIES.BROWSE_CARDS,
      'Seller(Approved)',
      sellerApproved,
      VERIFICATION_STATES.APPROVED,
      false,
      false,
      true,
    ],
    [
      CAPABILITIES.BROWSE_CARDS,
      'Seller(Draft)',
      sellerDraft,
      VERIFICATION_STATES.DRAFT,
      false,
      false,
      true,
    ],
    [CAPABILITIES.BROWSE_CARDS, 'Admin', adminReviewer, null, false, false, true],

    [CAPABILITIES.VIEW_FULL_PROFILE, 'Guest', guest, null, false, false, false],
    [CAPABILITIES.VIEW_FULL_PROFILE, 'Buyer', buyer, null, false, false, true],
    [
      CAPABILITIES.VIEW_FULL_PROFILE,
      'Seller(Approved)',
      sellerApproved,
      VERIFICATION_STATES.APPROVED,
      false,
      false,
      true,
    ],
    [
      CAPABILITIES.VIEW_FULL_PROFILE,
      'Seller(Other) own',
      sellerDraft,
      VERIFICATION_STATES.DRAFT,
      true,
      false,
      true,
    ],
    [
      CAPABILITIES.VIEW_FULL_PROFILE,
      'Seller(Other) others',
      sellerDraft,
      VERIFICATION_STATES.DRAFT,
      false,
      false,
      false,
    ],
    [CAPABILITIES.VIEW_FULL_PROFILE, 'Admin', adminReviewer, null, false, false, true],

    [CAPABILITIES.VIEW_PUBLIC_CONTACT, 'Guest', guest, null, false, false, false],
    [CAPABILITIES.VIEW_PUBLIC_CONTACT, 'Buyer', buyer, null, false, false, true],
    [
      CAPABILITIES.VIEW_PUBLIC_CONTACT,
      'Seller(Approved) others',
      sellerApproved,
      VERIFICATION_STATES.APPROVED,
      false,
      false,
      false,
    ],
    [
      CAPABILITIES.VIEW_PUBLIC_CONTACT,
      'Seller(Approved) own',
      sellerApproved,
      VERIFICATION_STATES.APPROVED,
      true,
      false,
      true,
    ],
    [
      CAPABILITIES.VIEW_PUBLIC_CONTACT,
      'Seller(Other) others',
      sellerDraft,
      VERIFICATION_STATES.DRAFT,
      false,
      false,
      false,
    ],
    [CAPABILITIES.VIEW_PUBLIC_CONTACT, 'Admin', adminReviewer, null, false, false, true],

    [CAPABILITIES.SUBMIT_INQUIRY, 'Guest', guest, null, false, false, false],
    [CAPABILITIES.SUBMIT_INQUIRY, 'Buyer', buyer, null, false, false, true],
    [
      CAPABILITIES.SUBMIT_INQUIRY,
      'Seller(Approved)',
      sellerApproved,
      VERIFICATION_STATES.APPROVED,
      false,
      false,
      false,
    ],
    [
      CAPABILITIES.SUBMIT_INQUIRY,
      'Seller(Other)',
      sellerDraft,
      VERIFICATION_STATES.DRAFT,
      false,
      false,
      false,
    ],
    [CAPABILITIES.SUBMIT_INQUIRY, 'Admin', adminSuper, null, false, false, false],

    [CAPABILITIES.RESPOND_INQUIRY, 'Guest', guest, null, false, false, false],
    [CAPABILITIES.RESPOND_INQUIRY, 'Buyer', buyer, null, false, false, false],
    [
      CAPABILITIES.RESPOND_INQUIRY,
      'Seller(Approved) own',
      sellerApproved,
      VERIFICATION_STATES.APPROVED,
      true,
      false,
      true,
    ],
    [
      CAPABILITIES.RESPOND_INQUIRY,
      'Seller(Approved) others',
      sellerApproved,
      VERIFICATION_STATES.APPROVED,
      false,
      false,
      false,
    ],
    [
      CAPABILITIES.RESPOND_INQUIRY,
      'Seller(Other) own',
      sellerDraft,
      VERIFICATION_STATES.DRAFT,
      true,
      false,
      false,
    ],
    [CAPABILITIES.RESPOND_INQUIRY, 'Admin', adminSuper, null, false, false, false],

    [CAPABILITIES.MANAGE_LISTING, 'Guest', guest, null, false, false, false],
    [CAPABILITIES.MANAGE_LISTING, 'Buyer', buyer, null, false, false, false],
    [
      CAPABILITIES.MANAGE_LISTING,
      'Seller(Approved) own',
      sellerApproved,
      VERIFICATION_STATES.APPROVED,
      true,
      false,
      true,
    ],
    [
      CAPABILITIES.MANAGE_LISTING,
      'Seller(Other) own draft',
      sellerDraft,
      VERIFICATION_STATES.DRAFT,
      true,
      true,
      true,
    ],
    [
      CAPABILITIES.MANAGE_LISTING,
      'Seller(Other) own non-draft',
      sellerDraft,
      VERIFICATION_STATES.DRAFT,
      true,
      false,
      false,
    ],
    [CAPABILITIES.MANAGE_LISTING, 'Admin', adminSuper, null, false, false, false],

    [CAPABILITIES.PUBLISH_LISTING, 'Guest', guest, null, false, false, false],
    [CAPABILITIES.PUBLISH_LISTING, 'Buyer', buyer, null, false, false, false],
    [
      CAPABILITIES.PUBLISH_LISTING,
      'Seller(Approved)',
      sellerApproved,
      VERIFICATION_STATES.APPROVED,
      true,
      false,
      true,
    ],
    [
      CAPABILITIES.PUBLISH_LISTING,
      'Seller(Other)',
      sellerDraft,
      VERIFICATION_STATES.DRAFT,
      true,
      false,
      false,
    ],
    [CAPABILITIES.PUBLISH_LISTING, 'Admin', adminSuper, null, false, false, false],

    [CAPABILITIES.SUBMIT_REPORT, 'Guest', guest, null, false, false, false],
    [CAPABILITIES.SUBMIT_REPORT, 'Buyer', buyer, null, false, false, true],
    [
      CAPABILITIES.SUBMIT_REPORT,
      'Seller(Approved)',
      sellerApproved,
      VERIFICATION_STATES.APPROVED,
      false,
      false,
      true,
    ],
    [
      CAPABILITIES.SUBMIT_REPORT,
      'Seller(Other)',
      sellerDraft,
      VERIFICATION_STATES.DRAFT,
      false,
      false,
      true,
    ],
    [CAPABILITIES.SUBMIT_REPORT, 'Admin', adminReviewer, null, false, false, true],

    [CAPABILITIES.APPROVE_REJECT_SELLER, 'Guest', guest, null, false, false, false],
    [CAPABILITIES.APPROVE_REJECT_SELLER, 'Buyer', buyer, null, false, false, false],
    [
      CAPABILITIES.APPROVE_REJECT_SELLER,
      'Seller(Approved)',
      sellerApproved,
      VERIFICATION_STATES.APPROVED,
      false,
      false,
      false,
    ],
    [
      CAPABILITIES.APPROVE_REJECT_SELLER,
      'Seller(Other)',
      sellerDraft,
      VERIFICATION_STATES.DRAFT,
      false,
      false,
      false,
    ],
    [CAPABILITIES.APPROVE_REJECT_SELLER, 'Admin', adminReviewer, null, false, false, true],

    [CAPABILITIES.MANAGE_USERS, 'Guest', guest, null, false, false, false],
    [CAPABILITIES.MANAGE_USERS, 'Buyer', buyer, null, false, false, false],
    [
      CAPABILITIES.MANAGE_USERS,
      'Seller(Approved)',
      sellerApproved,
      VERIFICATION_STATES.APPROVED,
      false,
      false,
      false,
    ],
    [
      CAPABILITIES.MANAGE_USERS,
      'Seller(Other)',
      sellerDraft,
      VERIFICATION_STATES.DRAFT,
      false,
      false,
      false,
    ],
    [CAPABILITIES.MANAGE_USERS, 'Admin', adminSuper, null, false, false, true],

    [CAPABILITIES.MODERATE_CONTENT, 'Guest', guest, null, false, false, false],
    [CAPABILITIES.MODERATE_CONTENT, 'Buyer', buyer, null, false, false, false],
    [
      CAPABILITIES.MODERATE_CONTENT,
      'Seller(Approved)',
      sellerApproved,
      VERIFICATION_STATES.APPROVED,
      false,
      false,
      false,
    ],
    [
      CAPABILITIES.MODERATE_CONTENT,
      'Seller(Other)',
      sellerDraft,
      VERIFICATION_STATES.DRAFT,
      false,
      false,
      false,
    ],
    [CAPABILITIES.MODERATE_CONTENT, 'Admin', adminSuper, null, false, false, true],

    [CAPABILITIES.VIEW_ANALYTICS, 'Guest', guest, null, false, false, false],
    [CAPABILITIES.VIEW_ANALYTICS, 'Buyer', buyer, null, false, false, false],
    [
      CAPABILITIES.VIEW_ANALYTICS,
      'Seller(Approved)',
      sellerApproved,
      VERIFICATION_STATES.APPROVED,
      false,
      false,
      false,
    ],
    [
      CAPABILITIES.VIEW_ANALYTICS,
      'Seller(Other)',
      sellerDraft,
      VERIFICATION_STATES.DRAFT,
      false,
      false,
      false,
    ],
    [CAPABILITIES.VIEW_ANALYTICS, 'Admin', adminSuper, null, false, false, true],

    [CAPABILITIES.VIEW_UDID_DOCUMENTS, 'Guest', guest, null, false, false, false],
    [CAPABILITIES.VIEW_UDID_DOCUMENTS, 'Buyer', buyer, null, false, false, false],
    [
      CAPABILITIES.VIEW_UDID_DOCUMENTS,
      'Seller(Approved) own',
      sellerApproved,
      VERIFICATION_STATES.APPROVED,
      true,
      false,
      true,
    ],
    [
      CAPABILITIES.VIEW_UDID_DOCUMENTS,
      'Seller(Approved) others',
      sellerApproved,
      VERIFICATION_STATES.APPROVED,
      false,
      false,
      false,
    ],
    [
      CAPABILITIES.VIEW_UDID_DOCUMENTS,
      'Seller(Other) own',
      sellerDraft,
      VERIFICATION_STATES.DRAFT,
      true,
      false,
      true,
    ],
    [CAPABILITIES.VIEW_UDID_DOCUMENTS, 'Admin', adminReviewer, null, false, false, true],

    [CAPABILITIES.READ_AUDIT_LOG, 'Guest', guest, null, false, false, false],
    [CAPABILITIES.READ_AUDIT_LOG, 'Buyer', buyer, null, false, false, false],
    [
      CAPABILITIES.READ_AUDIT_LOG,
      'Seller(Approved)',
      sellerApproved,
      VERIFICATION_STATES.APPROVED,
      false,
      false,
      false,
    ],
    [
      CAPABILITIES.READ_AUDIT_LOG,
      'Seller(Other)',
      sellerDraft,
      VERIFICATION_STATES.DRAFT,
      false,
      false,
      false,
    ],
    [CAPABILITIES.READ_AUDIT_LOG, 'Admin', adminSuper, null, false, false, true],
  ];

  it.each(cases)(
    '%s for %s -> %s',
    (capability, _label, user, sellerVerificationState, isOwner, isDraft, expected) => {
      expect(
        evaluateCapability({
          user,
          sellerVerificationState,
          capability,
          isOwner,
          isDraft,
        }),
      ).toBe(expected);
    },
  );

  it('enforces Admin sub-role scopes while allowing SuperAdmin (FR-ADM-04, AM-04)', () => {
    expect(
      evaluateCapability({
        user: adminReviewer,
        capability: CAPABILITIES.MODERATE_CONTENT,
        adminScope: ADMIN_SCOPES.MODERATOR,
      }),
    ).toBe(false);

    expect(
      evaluateCapability({
        user: adminReviewer,
        capability: CAPABILITIES.APPROVE_REJECT_SELLER,
        adminScope: ADMIN_SCOPES.REVIEWER,
      }),
    ).toBe(true);

    expect(
      evaluateCapability({
        user: adminSuper,
        capability: CAPABILITIES.MODERATE_CONTENT,
        adminScope: ADMIN_SCOPES.MODERATOR,
      }),
    ).toBe(true);
  });
});
