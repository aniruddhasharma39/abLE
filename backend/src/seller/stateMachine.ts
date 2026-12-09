export type SellerVerificationState =
  | 'DRAFT'
  | 'PENDING_VERIFICATION'
  | 'APPROVED'
  | 'REJECTED'
  | 'SUSPENDED'
  | 'UDID_EXPIRED';

export const ALL_SELLER_STATES: SellerVerificationState[] = [
  'DRAFT',
  'PENDING_VERIFICATION',
  'APPROVED',
  'REJECTED',
  'SUSPENDED',
  'UDID_EXPIRED',
];

const ALLOWED_TRANSITIONS: Record<SellerVerificationState, SellerVerificationState[]> = {
  DRAFT: ['PENDING_VERIFICATION'],
  PENDING_VERIFICATION: ['APPROVED', 'REJECTED'],
  APPROVED: ['SUSPENDED', 'UDID_EXPIRED'],
  REJECTED: ['PENDING_VERIFICATION'],
  SUSPENDED: ['APPROVED', 'UDID_EXPIRED'],
  UDID_EXPIRED: ['PENDING_VERIFICATION'],
};

export class IllegalStateTransitionError extends Error {
  readonly statusCode = 409;
  readonly from: SellerVerificationState;
  readonly to: SellerVerificationState;

  constructor(from: SellerVerificationState, to: SellerVerificationState) {
    super(`Illegal seller state transition from ${from} to ${to}`);
    this.from = from;
    this.to = to;
  }
}

export function canTransitionSellerState(
  from: SellerVerificationState,
  to: SellerVerificationState,
): boolean {
  return ALLOWED_TRANSITIONS[from].includes(to);
}

export function transitionSellerState(
  from: SellerVerificationState,
  to: SellerVerificationState,
): SellerVerificationState {
  if (!canTransitionSellerState(from, to)) {
    throw new IllegalStateTransitionError(from, to);
  }
  return to;
}
