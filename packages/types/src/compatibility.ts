import type {
  BloodComponent,
  BloodGroup,
  BloodUnit,
  CompatibilityTier,
} from './domain.js';

export interface ParsedBloodGroup {
  abo: 'O' | 'A' | 'B' | 'AB';
  rh: '+' | '-';
}

export interface CompatibilityResult {
  compatible: boolean;
  tier: CompatibilityTier;
  rankScore: number;
  warnings: string[];
  disclaimer: string;
}

const OPERATIONAL_DISCLAIMER =
  'Operational matching assistance only. Serologic crossmatching and authorized clinical verification are mandatory prior to transfusion.';

export function parseBloodGroup(group: BloodGroup): ParsedBloodGroup {
  const rh = group.endsWith('+') ? '+' : '-';
  const abo = group.slice(0, -1) as ParsedBloodGroup['abo'];
  return { abo, rh };
}

const RBC_ABO_COMPATIBLE_DONORS: Record<ParsedBloodGroup['abo'], readonly ParsedBloodGroup['abo'][]> = {
  O: ['O'],
  A: ['A', 'O'],
  B: ['B', 'O'],
  AB: ['AB', 'A', 'B', 'O'],
};

const PLASMA_ABO_COMPATIBLE_DONORS: Record<
  ParsedBloodGroup['abo'],
  readonly ParsedBloodGroup['abo'][]
> = {
  O: ['O', 'A', 'B', 'AB'],
  A: ['A', 'AB'],
  B: ['B', 'AB'],
  AB: ['AB'],
};

/**
 * Evaluates component-specific donor -> recipient compatibility based on NBTC India / AABB principles.
 * Never treats RBC, Plasma, and Platelets identically.
 */
export function evaluateComponentCompatibility(
  component: BloodComponent,
  donorGroup: BloodGroup,
  recipientGroup: BloodGroup
): CompatibilityResult {
  const donor = parseBloodGroup(donorGroup);
  const recipient = parseBloodGroup(recipientGroup);
  const warnings: string[] = [];

  if (component === 'RBC') {
    const aboOk = RBC_ABO_COMPATIBLE_DONORS[recipient.abo].includes(donor.abo);
    const rhOk = recipient.rh === '+' || donor.rh === '-';

    if (!aboOk || !rhOk) {
      return {
        compatible: false,
        tier: 'INCOMPATIBLE',
        rankScore: 0,
        warnings: ['ABO/Rh(D) mismatch for RBC component.'],
        disclaimer: OPERATIONAL_DISCLAIMER,
      };
    }

    if (donorGroup === recipientGroup) {
      return {
        compatible: true,
        tier: 'EXACT',
        rankScore: 100,
        warnings,
        disclaimer: OPERATIONAL_DISCLAIMER,
      };
    }

    if (recipient.abo === 'O') {
      warnings.push('Verify recipient does not carry rare Bombay (hh/Oh) phenotype before RBC issue.');
    }

    return {
      compatible: true,
      tier: 'COMPATIBLE_ALTERNATIVE',
      rankScore: donor.abo === recipient.abo ? 85 : 70,
      warnings,
      disclaimer: OPERATIONAL_DISCLAIMER,
    };
  }

  if (component === 'PLASMA') {
    const aboOk = PLASMA_ABO_COMPATIBLE_DONORS[recipient.abo].includes(donor.abo);
    if (!aboOk) {
      return {
        compatible: false,
        tier: 'INCOMPATIBLE',
        rankScore: 0,
        warnings: ['Donor plasma antibodies are incompatible with recipient RBC antigens.'],
        disclaimer: OPERATIONAL_DISCLAIMER,
      };
    }

    if (donor.rh !== recipient.rh) {
      warnings.push('Rh(D) differs; Rh typing is not strictly required for cell-free plasma.');
    }

    const isExact = donor.abo === recipient.abo && donor.rh === recipient.rh;
    const isSameAbo = donor.abo === recipient.abo;

    return {
      compatible: true,
      tier: isExact ? 'EXACT' : 'COMPATIBLE_ALTERNATIVE',
      rankScore: isExact ? 100 : isSameAbo ? 90 : 75,
      warnings,
      disclaimer: OPERATIONAL_DISCLAIMER,
    };
  }

  // PLATELETS
  if (donorGroup === recipientGroup) {
    return {
      compatible: true,
      tier: 'EXACT',
      rankScore: 100,
      warnings,
      disclaimer: OPERATIONAL_DISCLAIMER,
    };
  }

  const sameAbo = donor.abo === recipient.abo;
  const plasmaCompatible = PLASMA_ABO_COMPATIBLE_DONORS[recipient.abo].includes(donor.abo);

  if (sameAbo && recipient.rh === '+' && donor.rh === '-') {
    return {
      compatible: true,
      tier: 'COMPATIBLE_ALTERNATIVE',
      rankScore: 88,
      warnings,
      disclaimer: OPERATIONAL_DISCLAIMER,
    };
  }

  if (recipient.rh === '-' && donor.rh === '+') {
    warnings.push(
      'Rh(D)+ platelets for Rh(D)- recipient carry sensitization risk; RhIG prophylaxis review required for females of childbearing potential.'
    );
  }

  if (!sameAbo) {
    warnings.push(
      plasmaCompatible
        ? 'Major ABO platelet mismatch (recipient antibodies vs donor platelet antigens): monitor post-transfusion increment.'
        : 'Minor ABO platelet mismatch (donor plasma antibodies vs recipient RBCs): requires low-titer anti-A/B verification or clinical review.'
    );
  }

  return {
    compatible: true,
    tier: 'REVIEW_REQUIRED',
    rankScore: sameAbo ? 65 : plasmaCompatible ? 50 : 35,
    warnings,
    disclaimer: OPERATIONAL_DISCLAIMER,
  };
}

export function getCompatibleDonorGroups(
  component: BloodComponent,
  recipientGroup: BloodGroup,
  includeReviewRequired = false
): BloodGroup[] {
  const allGroups: readonly BloodGroup[] = ['O-', 'O+', 'A-', 'A+', 'B-', 'B+', 'AB-', 'AB+'];
  return allGroups.filter((donor) => {
    const res = evaluateComponentCompatibility(component, donor, recipientGroup);
    if (!res.compatible) return false;
    if (!includeReviewRequired && res.tier === 'REVIEW_REQUIRED') return false;
    return true;
  });
}

export function isUnitEligibleForSupply(
  unit: Pick<BloodUnit, 'status' | 'screeningStatus' | 'expiresAt' | 'reservedForRequestId'>,
  referenceTime: Date = new Date(),
  minRemainingShelfLifeHours = 0
): boolean {
  if (unit.status !== 'AVAILABLE') {
    return false;
  }
  if (unit.screeningStatus !== 'CLEARED') {
    return false;
  }
  if (unit.reservedForRequestId !== null) {
    return false;
  }
  const expiresMs = new Date(unit.expiresAt).getTime();
  if (Number.isNaN(expiresMs)) {
    return false;
  }
  const minThresholdMs = referenceTime.getTime() + minRemainingShelfLifeHours * 60 * 60 * 1000;
  return expiresMs > minThresholdMs;
}
