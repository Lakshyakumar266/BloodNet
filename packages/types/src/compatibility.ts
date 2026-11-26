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

export interface ComponentStorageStandard {
  component: BloodComponent;
  storageTempRange: string;
  shelfLifeDays: number;
  handlingNote: string;
}

export const COMPONENT_STORAGE_STANDARDS: Record<BloodComponent, ComponentStorageStandard> = {
  RBC: {
    component: 'RBC',
    storageTempRange: '+2°C to +6°C',
    shelfLifeDays: 42,
    handlingNote: 'SAGM additive solution; monitored blood bank refrigerator.',
  },
  PLASMA: {
    component: 'PLASMA',
    storageTempRange: '<= -30°C',
    shelfLifeDays: 365,
    handlingNote: 'Fresh Frozen Plasma; thaw at 30°C to 37°C prior to clinical issue.',
  },
  PLATELETS: {
    component: 'PLATELETS',
    storageTempRange: '+20°C to +24°C',
    shelfLifeDays: 5,
    handlingNote: 'Requires continuous gentle agitation on platelet incubator/agitator.',
  },
};

export const INDIA_BLOOD_GROUP_DISTRIBUTION: Record<BloodGroup, number> = {
  'O+': 0.351,
  'B+': 0.305,
  'A+': 0.216,
  'AB+': 0.073,
  'O-': 0.019,
  'B-': 0.013,
  'A-': 0.011,
  'AB-': 0.006,
};

export function haversineDistanceKm(
  a: { latitude: number; longitude: number },
  b: { latitude: number; longitude: number }
): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const earthRadiusKm = 6371;
  const dLat = toRad(b.latitude - a.latitude);
  const dLon = toRad(b.longitude - a.longitude);
  const lat1 = toRad(a.latitude);
  const lat2 = toRad(b.latitude);

  const sinDLat = Math.sin(dLat / 2);
  const sinDLon = Math.sin(dLon / 2);
  const h = sinDLat * sinDLat + Math.cos(lat1) * Math.cos(lat2) * sinDLon * sinDLon;
  return Number((2 * earthRadiusKm * Math.asin(Math.min(1, Math.sqrt(h)))).toFixed(1));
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
