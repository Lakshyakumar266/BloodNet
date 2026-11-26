import { type BloodRequest, type BloodUnit, type Organization } from '@bloodnet/types';
import { describe, expect, it } from 'vitest';
import { buildTransferRecommendations } from '../src/matching.js';

const NOW = new Date('2026-11-26T10:00:00.000Z');

const DEST_ORG: Organization = {
  id: 'org-safdarjung',
  name: 'Safdarjung Hospital Blood Bank',
  type: 'HOSPITAL',
  address: 'Ansari Nagar West',
  city: 'New Delhi',
  state: 'Delhi',
  coordinates: { latitude: 28.5672, longitude: 77.2044 },
  contactEmail: 'bb@safdarjung.example',
  contactPhone: '+91-11-26165060',
  isActive: true,
  isSimulated: true,
  createdAt: NOW.toISOString(),
  updatedAt: NOW.toISOString(),
};

const AIIMS_ORG: Organization = {
  ...DEST_ORG,
  id: 'org-aiims',
  name: 'AIIMS Regional Blood Centre',
  type: 'BLOOD_BANK',
  coordinates: { latitude: 28.565, longitude: 77.21 },
};

const KEM_ORG: Organization = {
  ...DEST_ORG,
  id: 'org-kem',
  name: 'KEM Hospital Blood Centre',
  type: 'HOSPITAL',
  city: 'Mumbai',
  state: 'Maharashtra',
  coordinates: { latitude: 19.0014, longitude: 72.8422 },
};

function makeUnit(overrides: Partial<BloodUnit>): BloodUnit {
  return {
    id: 'u-1',
    unitCode: 'CODE-1',
    organizationId: AIIMS_ORG.id,
    bloodGroup: 'O-',
    component: 'RBC',
    status: 'AVAILABLE',
    screeningStatus: 'CLEARED',
    collectedAt: '2026-11-10T10:00:00.000Z',
    expiresAt: '2026-12-15T10:00:00.000Z',
    storageLocation: 'Fridge-1',
    volumeMl: 350,
    reservedForRequestId: null,
    dataSource: 'SIMULATED',
    createdAt: NOW.toISOString(),
    updatedAt: NOW.toISOString(),
    ...overrides,
  };
}

describe('cross-organization matching engine', () => {
  it('excludes expired, unscreened, and incompatible units and ranks nearby FEFO matches higher', () => {
    const req: BloodRequest = {
      id: 'req-1',
      requestingOrganizationId: DEST_ORG.id,
      bloodGroup: 'O-',
      component: 'RBC',
      quantityUnits: 2,
      requiredBy: '2026-11-27T10:00:00.000Z',
      status: 'PENDING',
      priority: 'EMERGENCY',
      createdByUserId: 'user-1',
      isSimulated: true,
      createdAt: NOW.toISOString(),
      updatedAt: NOW.toISOString(),
    };

    const units: BloodUnit[] = [
      // Incompatible O+ for O- RBC
      makeUnit({ id: 'bad-group', bloodGroup: 'O+' }),
      // Unscreened unit
      makeUnit({ id: 'bad-screen', screeningStatus: 'PENDING' }),
      // Expired unit
      makeUnit({ id: 'bad-exp', expiresAt: '2026-11-25T10:00:00.000Z' }),
      // Valid closer AIIMS unit (expiring sooner -> FEFO)
      makeUnit({ id: 'aiims-fefo', expiresAt: '2026-11-29T10:00:00.000Z' }),
      makeUnit({ id: 'aiims-later', expiresAt: '2026-12-10T10:00:00.000Z' }),
      // Valid farther KEM unit
      makeUnit({
        id: 'kem-1',
        organizationId: KEM_ORG.id,
        expiresAt: '2026-12-12T10:00:00.000Z',
      }),
    ];

    const recs = buildTransferRecommendations({
      request: req,
      destinationOrg: DEST_ORG,
      organizations: [DEST_ORG, AIIMS_ORG, KEM_ORG],
      units,
      referenceTime: NOW,
    });

    expect(recs).toHaveLength(2);
    expect(recs[0]?.sourceOrganizationId).toBe(AIIMS_ORG.id);
    expect(recs[0]?.recommendedUnitIds).toEqual(['aiims-fefo', 'aiims-later']);
    expect(recs[0]?.compatibilityTier).toBe('EXACT');
    expect(recs[0]?.distanceKm).toBeLessThan(2);
    expect(recs[1]?.sourceOrganizationId).toBe(KEM_ORG.id);
  });
});
