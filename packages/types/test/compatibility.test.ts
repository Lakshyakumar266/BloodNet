import { describe, expect, it } from 'vitest';
import {
  canTransitionTransferStatus,
  canTransitionUnitStatus,
  evaluateComponentCompatibility,
  getCompatibleDonorGroups,
  isUnitEligibleForSupply,
} from '../src/index.js';

describe('component-specific compatibility rules', () => {
  it('enforces RBC ABO and Rh(D) rules', () => {
    expect(evaluateComponentCompatibility('RBC', 'O-', 'A+').compatible).toBe(true);
    expect(evaluateComponentCompatibility('RBC', 'O+', 'A-').compatible).toBe(false);
    expect(evaluateComponentCompatibility('RBC', 'AB+', 'O+').compatible).toBe(false);
    expect(evaluateComponentCompatibility('RBC', 'A+', 'A+').tier).toBe('EXACT');
  });

  it('enforces reversed ABO compatibility for Plasma', () => {
    // AB plasma is universal plasma donor
    expect(evaluateComponentCompatibility('PLASMA', 'AB+', 'O-').compatible).toBe(true);
    // O plasma is NOT compatible with AB recipient
    expect(evaluateComponentCompatibility('PLASMA', 'O-', 'AB+').compatible).toBe(false);
    expect(getCompatibleDonorGroups('PLASMA', 'AB+')).toEqual(['AB-', 'AB+']);
  });

  it('flags Platelet cross-matches with clinical warnings rather than blindly treating as exact', () => {
    const exact = evaluateComponentCompatibility('PLATELETS', 'A+', 'A+');
    expect(exact.tier).toBe('EXACT');

    const rhMismatch = evaluateComponentCompatibility('PLATELETS', 'A+', 'A-');
    expect(rhMismatch.tier).toBe('REVIEW_REQUIRED');
    expect(rhMismatch.warnings.some((w) => w.includes('RhIG'))).toBe(true);
  });

  it('excludes expired, unscreened, or reserved units from eligible supply', () => {
    const now = new Date('2026-11-26T10:00:00.000Z');
    expect(
      isUnitEligibleForSupply(
        {
          status: 'AVAILABLE',
          screeningStatus: 'CLEARED',
          expiresAt: '2026-12-01T10:00:00.000Z',
          reservedForRequestId: null,
        },
        now
      )
    ).toBe(true);

    expect(
      isUnitEligibleForSupply(
        {
          status: 'AVAILABLE',
          screeningStatus: 'PENDING',
          expiresAt: '2026-12-01T10:00:00.000Z',
          reservedForRequestId: null,
        },
        now
      )
    ).toBe(false);

    expect(
      isUnitEligibleForSupply(
        {
          status: 'AVAILABLE',
          screeningStatus: 'CLEARED',
          expiresAt: '2026-11-26T09:00:00.000Z',
          reservedForRequestId: null,
        },
        now
      )
    ).toBe(false);
  });

  it('validates unit and transfer state transitions', () => {
    expect(canTransitionUnitStatus('AVAILABLE', 'RESERVED')).toBe(true);
    expect(canTransitionUnitStatus('ISSUED', 'AVAILABLE')).toBe(false);
    expect(canTransitionTransferStatus('PROPOSED', 'APPROVED')).toBe(true);
    expect(canTransitionTransferStatus('RECEIVED', 'IN_TRANSIT')).toBe(false);
  });
});
