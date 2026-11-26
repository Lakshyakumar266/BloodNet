import type { RequestStatus, TransferStatus, UnitStatus } from './domain.js';

const UNIT_TRANSITIONS: Record<UnitStatus, readonly UnitStatus[]> = {
  AVAILABLE: ['RESERVED', 'REQUESTED', 'ISSUED', 'EXPIRED', 'DISCARDED', 'QUARANTINED'],
  RESERVED: ['AVAILABLE', 'IN_TRANSIT', 'ISSUED', 'EXPIRED', 'DISCARDED', 'QUARANTINED'],
  REQUESTED: ['AVAILABLE', 'RESERVED', 'IN_TRANSIT', 'EXPIRED', 'DISCARDED', 'QUARANTINED'],
  IN_TRANSIT: ['AVAILABLE', 'ISSUED', 'EXPIRED', 'DISCARDED', 'QUARANTINED'],
  ISSUED: [],
  EXPIRED: ['DISCARDED'],
  DISCARDED: [],
  QUARANTINED: ['AVAILABLE', 'DISCARDED', 'EXPIRED'],
};

const REQUEST_TRANSITIONS: Record<RequestStatus, readonly RequestStatus[]> = {
  PENDING: ['UNDER_REVIEW', 'MATCHED', 'CANCELLED', 'EXPIRED'],
  UNDER_REVIEW: ['MATCHED', 'APPROVED', 'REJECTED', 'CANCELLED', 'EXPIRED'],
  MATCHED: ['APPROVED', 'REJECTED', 'CANCELLED', 'EXPIRED'],
  APPROVED: ['FULFILLED', 'CANCELLED', 'EXPIRED'],
  REJECTED: [],
  FULFILLED: [],
  CANCELLED: [],
  EXPIRED: [],
};

const TRANSFER_TRANSITIONS: Record<TransferStatus, readonly TransferStatus[]> = {
  PROPOSED: ['AWAITING_APPROVAL', 'APPROVED', 'CANCELLED'],
  AWAITING_APPROVAL: ['APPROVED', 'CANCELLED'],
  APPROVED: ['IN_TRANSIT', 'CANCELLED', 'FAILED'],
  IN_TRANSIT: ['RECEIVED', 'FAILED'],
  RECEIVED: [],
  CANCELLED: [],
  FAILED: [],
};

export function canTransitionUnitStatus(from: UnitStatus, to: UnitStatus): boolean {
  return UNIT_TRANSITIONS[from].includes(to);
}

export function canTransitionRequestStatus(from: RequestStatus, to: RequestStatus): boolean {
  return REQUEST_TRANSITIONS[from].includes(to);
}

export function canTransitionTransferStatus(from: TransferStatus, to: TransferStatus): boolean {
  return TRANSFER_TRANSITIONS[from].includes(to);
}
