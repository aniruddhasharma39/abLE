export type RbacRole = 'GUEST' | 'BUYER' | 'SELLER_APPROVED' | 'SELLER_OTHER' | 'ADMIN';

export type Capability =
  | 'browse_listing_cards'
  | 'view_full_seller_profile'
  | 'view_public_contact'
  | 'submit_inquiry'
  | 'respond_inquiry'
  | 'manage_listing'
  | 'publish_listing'
  | 'submit_report'
  | 'approve_reject_seller'
  | 'manage_user_status'
  | 'moderate_reports_listings'
  | 'view_analytics'
  | 'view_udid_documents'
  | 'read_audit_log';

export interface OwnershipContext {
  isOwner?: boolean;
  isDraftOnly?: boolean;
}

type Rule = 'ALLOW' | 'DENY' | 'OWN' | 'OWN_DRAFT';

const MATRIX: Record<Capability, Record<RbacRole, Rule>> = {
  browse_listing_cards: {
    GUEST: 'ALLOW',
    BUYER: 'ALLOW',
    SELLER_APPROVED: 'ALLOW',
    SELLER_OTHER: 'ALLOW',
    ADMIN: 'ALLOW',
  },
  view_full_seller_profile: {
    GUEST: 'DENY',
    BUYER: 'ALLOW',
    SELLER_APPROVED: 'ALLOW',
    SELLER_OTHER: 'OWN',
    ADMIN: 'ALLOW',
  },
  view_public_contact: {
    GUEST: 'DENY',
    BUYER: 'ALLOW',
    SELLER_APPROVED: 'DENY',
    SELLER_OTHER: 'DENY',
    ADMIN: 'ALLOW',
  },
  submit_inquiry: {
    GUEST: 'DENY',
    BUYER: 'ALLOW',
    SELLER_APPROVED: 'DENY',
    SELLER_OTHER: 'DENY',
    ADMIN: 'DENY',
  },
  respond_inquiry: {
    GUEST: 'DENY',
    BUYER: 'DENY',
    SELLER_APPROVED: 'OWN',
    SELLER_OTHER: 'DENY',
    ADMIN: 'DENY',
  },
  manage_listing: {
    GUEST: 'DENY',
    BUYER: 'DENY',
    SELLER_APPROVED: 'OWN',
    SELLER_OTHER: 'OWN_DRAFT',
    ADMIN: 'DENY',
  },
  publish_listing: {
    GUEST: 'DENY',
    BUYER: 'DENY',
    SELLER_APPROVED: 'ALLOW',
    SELLER_OTHER: 'DENY',
    ADMIN: 'DENY',
  },
  submit_report: {
    GUEST: 'DENY',
    BUYER: 'ALLOW',
    SELLER_APPROVED: 'ALLOW',
    SELLER_OTHER: 'ALLOW',
    ADMIN: 'ALLOW',
  },
  approve_reject_seller: {
    GUEST: 'DENY',
    BUYER: 'DENY',
    SELLER_APPROVED: 'DENY',
    SELLER_OTHER: 'DENY',
    ADMIN: 'ALLOW',
  },
  manage_user_status: {
    GUEST: 'DENY',
    BUYER: 'DENY',
    SELLER_APPROVED: 'DENY',
    SELLER_OTHER: 'DENY',
    ADMIN: 'ALLOW',
  },
  moderate_reports_listings: {
    GUEST: 'DENY',
    BUYER: 'DENY',
    SELLER_APPROVED: 'DENY',
    SELLER_OTHER: 'DENY',
    ADMIN: 'ALLOW',
  },
  view_analytics: {
    GUEST: 'DENY',
    BUYER: 'DENY',
    SELLER_APPROVED: 'DENY',
    SELLER_OTHER: 'DENY',
    ADMIN: 'ALLOW',
  },
  view_udid_documents: {
    GUEST: 'DENY',
    BUYER: 'DENY',
    SELLER_APPROVED: 'OWN',
    SELLER_OTHER: 'OWN',
    ADMIN: 'ALLOW',
  },
  read_audit_log: {
    GUEST: 'DENY',
    BUYER: 'DENY',
    SELLER_APPROVED: 'DENY',
    SELLER_OTHER: 'DENY',
    ADMIN: 'ALLOW',
  },
};

export const ALL_CAPABILITIES = Object.keys(MATRIX) as Capability[];
export const ALL_ROLES: RbacRole[] = ['GUEST', 'BUYER', 'SELLER_APPROVED', 'SELLER_OTHER', 'ADMIN'];

export function authorize(
  role: RbacRole,
  capability: Capability,
  ownership: OwnershipContext = {},
): boolean {
  const rule = MATRIX[capability][role];
  if (rule === 'ALLOW') return true;
  if (rule === 'DENY') return false;
  if (rule === 'OWN') return Boolean(ownership.isOwner);
  if (rule === 'OWN_DRAFT') return Boolean(ownership.isOwner && ownership.isDraftOnly);
  return false;
}
