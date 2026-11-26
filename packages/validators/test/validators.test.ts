import { describe, expect, it } from 'vitest';
import {
  CreateOrganizationSchema,
  RecordConsumptionSchema,
  RegisterBloodUnitSchema,
  validateUnitExpiryWindow,
} from '../src/index.js';

describe('@bloodnet/validators', () => {
  it('validates organization creation payload', () => {
    const parsed = CreateOrganizationSchema.parse({
      name: 'AIIMS Regional Blood Centre',
      type: 'BLOOD_BANK',
      address: 'Ansari Nagar East',
      city: 'New Delhi',
      state: 'Delhi',
      coordinates: { latitude: 28.5672, longitude: 77.21 },
      contactEmail: 'bloodbank@aiims.example',
      contactPhone: '+91-11-26588500',
      isSimulated: true,
    });
    expect(parsed.isSimulated).toBe(true);
    expect(parsed.type).toBe('BLOOD_BANK');
  });

  it('rejects invalid blood group and negative consumption', () => {
    expect(() =>
      RecordConsumptionSchema.parse({
        organizationId: 'org-1',
        bloodGroup: 'X+',
        component: 'RBC',
        quantityUnits: -2,
        consumedAt: '2026-11-26T10:00:00.000Z',
      })
    ).toThrow();
  });

  it('validates blood unit expiry ordering', () => {
    const payload = RegisterBloodUnitSchema.parse({
      unitCode: 'UNIT-DEL-0001',
      organizationId: 'org-1',
      bloodGroup: 'O-',
      component: 'RBC',
      screeningStatus: 'CLEARED',
      collectedAt: '2026-11-20T08:00:00.000Z',
      expiresAt: '2026-12-25T08:00:00.000Z',
      storageLocation: 'Fridge-A2',
      volumeMl: 350,
      dataSource: 'SIMULATED',
    });
    expect(validateUnitExpiryWindow(payload.collectedAt, payload.expiresAt)).toBe(true);
    expect(validateUnitExpiryWindow(payload.expiresAt, payload.collectedAt)).toBe(false);
  });
});
