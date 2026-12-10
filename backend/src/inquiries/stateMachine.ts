export type InquiryState = 'SUBMITTED' | 'ACCEPTED' | 'DECLINED' | 'EXPIRED' | 'REPORTED';

export const ALL_INQUIRY_STATES: InquiryState[] = [
  'SUBMITTED',
  'ACCEPTED',
  'DECLINED',
  'EXPIRED',
  'REPORTED',
];

const ALLOWED_INQUIRY_TRANSITIONS: Record<InquiryState, InquiryState[]> = {
  SUBMITTED: ['ACCEPTED', 'DECLINED', 'EXPIRED', 'REPORTED'],
  ACCEPTED: ['REPORTED'],
  DECLINED: ['SUBMITTED'], // Only valid within 10s undo window
  EXPIRED: [],
  REPORTED: [],
};

export class IllegalInquiryTransitionError extends Error {
  readonly statusCode = 409;
  readonly from: InquiryState;
  readonly to: InquiryState;

  constructor(from: InquiryState, to: InquiryState) {
    super(`Illegal inquiry state transition from ${from} to ${to}`);
    this.from = from;
    this.to = to;
  }
}

export function canTransitionInquiryState(from: InquiryState, to: InquiryState): boolean {
  return ALLOWED_INQUIRY_TRANSITIONS[from].includes(to);
}

export function transitionInquiryState(from: InquiryState, to: InquiryState): InquiryState {
  if (!canTransitionInquiryState(from, to)) {
    throw new IllegalInquiryTransitionError(from, to);
  }
  return to;
}
