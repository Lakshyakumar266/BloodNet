import { loadServerEnv } from '@bloodnet/config';
import {
  connectDatabase,
  ensureIndexes,
  runForecastAndRiskForCombo,
  upsertLogicalAlert,
} from '@bloodnet/database';
import {
  type BloodComponent,
  type BloodGroup,
  COMPONENT_STORAGE_STANDARDS,
} from '@bloodnet/types';
import { randomBytes, randomUUID, scryptSync } from 'node:crypto';

function hashPassword(password: string): string {
  const salt = randomBytes(16).toString('hex');
  const derived = scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

interface SeedOrgSpec {
  id: string;
  name: string;
  type: 'HOSPITAL' | 'BLOOD_BANK';
  address: string;
  city: string;
  state: string;
  latitude: number;
  longitude: number;
  email: string;
  phone: string;
}

const INDIAN_HOSPITALS_AND_BLOOD_BANKS: readonly SeedOrgSpec[] = [
  {
    id: 'org-aiims-delhi',
    name: 'AIIMS Regional Blood Centre',
    type: 'BLOOD_BANK',
    address: 'Ansari Nagar East, Aurobindo Marg',
    city: 'New Delhi',
    state: 'Delhi',
    latitude: 28.565,
    longitude: 77.21,
    email: 'bloodbank@aiims.example',
    phone: '+91-11-26588500',
  },
  {
    id: 'org-safdarjung-delhi',
    name: 'Safdarjung Hospital Blood Bank',
    type: 'HOSPITAL',
    address: 'Ansari Nagar West, Ring Road',
    city: 'New Delhi',
    state: 'Delhi',
    latitude: 28.5672,
    longitude: 77.2044,
    email: 'trauma-bb@safdarjung.example',
    phone: '+91-11-26165060',
  },
  {
    id: 'org-lnjp-delhi',
    name: 'Lok Nayak Hospital Blood Centre',
    type: 'HOSPITAL',
    address: 'Jawaharlal Nehru Marg, Delhi Gate',
    city: 'New Delhi',
    state: 'Delhi',
    latitude: 28.6383,
    longitude: 77.2397,
    email: 'bloodbank@lnjp.example',
    phone: '+91-11-23232400',
  },
  {
    id: 'org-kem-mumbai',
    name: 'KEM Hospital Blood Centre',
    type: 'HOSPITAL',
    address: 'Acharya Donde Marg, Parel',
    city: 'Mumbai',
    state: 'Maharashtra',
    latitude: 19.0014,
    longitude: 72.8422,
    email: 'bloodcentre@kem.example',
    phone: '+91-22-24107000',
  },
  {
    id: 'org-tmh-mumbai',
    name: 'Tata Memorial Transfusion Centre',
    type: 'BLOOD_BANK',
    address: 'Dr E Borges Road, Parel',
    city: 'Mumbai',
    state: 'Maharashtra',
    latitude: 19.0049,
    longitude: 72.8432,
    email: 'transfusion@tmh.example',
    phone: '+91-22-24177000',
  },
  {
    id: 'org-ruby-pune',
    name: 'Ruby Hall Clinic Blood Bank',
    type: 'HOSPITAL',
    address: '40 Sassoon Road, Sangamvadi',
    city: 'Pune',
    state: 'Maharashtra',
    latitude: 18.5335,
    longitude: 73.8772,
    email: 'bloodbank@rubyhall.example',
    phone: '+91-20-66455100',
  },
  {
    id: 'org-nimhans-bengaluru',
    name: 'NIMHANS Blood Bank',
    type: 'HOSPITAL',
    address: 'Hosur Road, Lakkasandra',
    city: 'Bengaluru',
    state: 'Karnataka',
    latitude: 12.9396,
    longitude: 77.5988,
    email: 'bloodbank@nimhans.example',
    phone: '+91-80-26995000',
  },
  {
    id: 'org-victoria-bengaluru',
    name: 'BMCRI Victoria Hospital Blood Bank',
    type: 'HOSPITAL',
    address: 'Fort Road, K R Market',
    city: 'Bengaluru',
    state: 'Karnataka',
    latitude: 12.9634,
    longitude: 77.5736,
    email: 'victoria-bb@bmcri.example',
    phone: '+91-80-26701150',
  },
  {
    id: 'org-cmc-vellore',
    name: 'CMC Vellore Transfusion Medicine',
    type: 'BLOOD_BANK',
    address: 'Ida Scudder Road',
    city: 'Vellore',
    state: 'Tamil Nadu',
    latitude: 12.9249,
    longitude: 79.1359,
    email: 'transfusion@cmc.example',
    phone: '+91-416-2281000',
  },
  {
    id: 'org-apollo-chennai',
    name: 'Apollo Hospitals Blood Bank',
    type: 'HOSPITAL',
    address: '21 Greams Lane, Off Greams Road',
    city: 'Chennai',
    state: 'Tamil Nadu',
    latitude: 13.0605,
    longitude: 80.2527,
    email: 'bloodbank@apollo.example',
    phone: '+91-44-28290200',
  },
  {
    id: 'org-pgimer-chandigarh',
    name: 'PGIMER Blood Transfusion Dept',
    type: 'HOSPITAL',
    address: 'Madhya Marg, Sector 12',
    city: 'Chandigarh',
    state: 'Chandigarh',
    latitude: 30.7644,
    longitude: 76.7763,
    email: 'ihbt@pgimer.example',
    phone: '+91-172-2747585',
  },
  {
    id: 'org-sskm-kolkata',
    name: 'IPGMER & SSKM Blood Bank',
    type: 'BLOOD_BANK',
    address: '244 AJC Bose Road',
    city: 'Kolkata',
    state: 'West Bengal',
    latitude: 22.5343,
    longitude: 88.3245,
    email: 'bloodbank@sskm.example',
    phone: '+91-33-22041100',
  },
  {
    id: 'org-gandhi-hyderabad',
    name: 'Gandhi Hospital Blood Bank',
    type: 'HOSPITAL',
    address: 'Musheerabad',
    city: 'Hyderabad',
    state: 'Telangana',
    latitude: 17.4332,
    longitude: 78.4977,
    email: 'bloodbank@gandhi.example',
    phone: '+91-40-27505566',
  },
  {
    id: 'org-sms-jaipur',
    name: 'SMS Hospital Blood Bank',
    type: 'HOSPITAL',
    address: 'Jawahar Lal Nehru Marg',
    city: 'Jaipur',
    state: 'Rajasthan',
    latitude: 26.9073,
    longitude: 75.8146,
    email: 'bloodbank@smsjaipur.example',
    phone: '+91-141-2518222',
  },
  {
    id: 'org-civil-ahmedabad',
    name: 'Civil Hospital Asarwa Blood Centre',
    type: 'HOSPITAL',
    address: 'Haripura, Asarwa',
    city: 'Ahmedabad',
    state: 'Gujarat',
    latitude: 23.0525,
    longitude: 72.6028,
    email: 'bloodcentre@civilahm.example',
    phone: '+91-79-22683721',
  },
  {
    id: 'org-kgmu-lucknow',
    name: 'KGMU Transfusion Medicine Centre',
    type: 'BLOOD_BANK',
    address: 'Shah Mina Road, Chowk',
    city: 'Lucknow',
    state: 'Uttar Pradesh',
    latitude: 26.8691,
    longitude: 80.9163,
    email: 'transfusion@kgmu.example',
    phone: '+91-522-2257540',
  },
  {
    id: 'org-amrita-kochi',
    name: 'Amrita Institute Blood Centre',
    type: 'HOSPITAL',
    address: 'Ponekkara, Edappally',
    city: 'Kochi',
    state: 'Kerala',
    latitude: 10.0329,
    longitude: 76.2923,
    email: 'bloodbank@amritakochi.example',
    phone: '+91-484-2851234',
  },
  {
    id: 'org-aiims-bhubaneswar',
    name: 'AIIMS Bhubaneswar Blood Bank',
    type: 'BLOOD_BANK',
    address: 'Sijua, Patrapada',
    city: 'Bhubaneswar',
    state: 'Odisha',
    latitude: 20.2314,
    longitude: 85.7755,
    email: 'bloodbank@aiimsbhubaneswar.example',
    phone: '+91-674-2476789',
  },
];

async function seedDemoData() {
  const env = loadServerEnv();
  const conn = await connectDatabase(env.MONGODB_URI, env.MONGODB_DB_NAME);
  await ensureIndexes(conn.db);

  const now = new Date();
  const nowIso = now.toISOString();

  await Promise.all([
    conn.collections.organizations.deleteMany({}),
    conn.collections.bloodUnits.deleteMany({}),
    conn.collections.consumptionRecords.deleteMany({}),
    conn.collections.predictions.deleteMany({}),
    conn.collections.shortageRisks.deleteMany({}),
    conn.collections.alerts.deleteMany({}),
    conn.collections.bloodRequests.deleteMany({}),
    conn.collections.recommendations.deleteMany({}),
    conn.collections.inventoryMovements.deleteMany({}),
    conn.collections.events.deleteMany({}),
  ]);

  await conn.collections.organizations.insertMany(
    INDIAN_HOSPITALS_AND_BLOOD_BANKS.map((o) => ({
      id: o.id,
      name: o.name,
      type: o.type,
      address: o.address,
      city: o.city,
      state: o.state,
      coordinates: { latitude: o.latitude, longitude: o.longitude },
      contactEmail: o.email,
      contactPhone: o.phone,
      isActive: true,
      isSimulated: false,
      createdAt: nowIso,
      updatedAt: nowIso,
    }))
  );

  const demoPasswordHash = hashPassword('BloodNet@2026');
  const demoUsers = [
    {
      id: 'user-net-admin',
      email: 'admin@bloodnet.example',
      fullName: 'Dr. Kavita Deshmukh (Network Admin)',
      role: 'NETWORK_ADMIN' as const,
      organizationId: null,
    },
    {
      id: 'user-safdarjung-coord',
      email: 'coordinator@safdarjung.example',
      fullName: 'Dr. Arjun Mehta (Safdarjung Coordinator)',
      role: 'MEDICAL_COORDINATOR' as const,
      organizationId: 'org-safdarjung-delhi',
    },
    {
      id: 'user-aiims-operator',
      email: 'operator@aiims.example',
      fullName: 'Priya Nair (AIIMS Inventory Operator)',
      role: 'INVENTORY_OPERATOR' as const,
      organizationId: 'org-aiims-delhi',
    },
    {
      id: 'user-kem-admin',
      email: 'admin@kem.example',
      fullName: 'Dr. Rohan Kulkarni (KEM Org Admin)',
      role: 'ORGANIZATION_ADMIN' as const,
      organizationId: 'org-kem-mumbai',
    },
    {
      id: 'user-nimhans-coord',
      email: 'coordinator@nimhans.example',
      fullName: 'Dr. Ananya Rao (NIMHANS Coordinator)',
      role: 'MEDICAL_COORDINATOR' as const,
      organizationId: 'org-nimhans-bengaluru',
    },
  ];

  for (const u of demoUsers) {
    await conn.collections.users.updateOne(
      { email: u.email },
      {
        $set: {
          ...u,
          isActive: true,
          passwordHash: demoPasswordHash,
          updatedAt: nowIso,
        },
        $setOnInsert: { createdAt: nowIso },
      },
      { upsert: true }
    );
  }

  const unitsToInsert = [];
  const movementsToInsert = [];
  let seq = 1000;

  function addUnit(params: {
    orgId: string;
    bloodGroup: BloodGroup;
    component: BloodComponent;
    expiresInDays: number;
    status?: 'AVAILABLE' | 'RESERVED' | 'IN_TRANSIT' | 'QUARANTINED';
    screening?: 'CLEARED' | 'PENDING' | 'REACTIVE';
  }) {
    seq += 1;
    const std = COMPONENT_STORAGE_STANDARDS[params.component];
    const expiresAt = new Date(now.getTime() + params.expiresInDays * 24 * 60 * 60 * 1000);
    const collectedAt = new Date(
      expiresAt.getTime() - std.shelfLifeDays * 24 * 60 * 60 * 1000
    );
    const id = randomUUID();
    const status = params.status ?? 'AVAILABLE';
    const unitCode = `IND-${params.orgId.replace('org-', '').slice(0, 4).toUpperCase()}-${params.component}-${seq}`;

    unitsToInsert.push({
      id,
      unitCode,
      organizationId: params.orgId,
      bloodGroup: params.bloodGroup,
      component: params.component,
      status,
      screeningStatus: params.screening ?? 'CLEARED',
      collectedAt: collectedAt.toISOString(),
      expiresAt: expiresAt.toISOString(),
      storageLocation:
        params.component === 'PLATELETS'
          ? 'Agitator-22C-A1'
          : params.component === 'PLASMA'
            ? 'DeepFreezer-30C-B2'
            : 'ColdRoom-4C-R1',
      volumeMl: params.component === 'RBC' ? 350 : params.component === 'PLASMA' ? 220 : 60,
      reservedForRequestId: null,
      dataSource: 'ACTUAL' as const,
      createdAt: nowIso,
      updatedAt: nowIso,
    });

    movementsToInsert.push({
      id: randomUUID(),
      unitId: id,
      organizationId: params.orgId,
      movementType: 'STOCK_ADDITION' as const,
      previousStatus: null,
      newStatus: status,
      performedByUserId: 'user-net-admin',
      relatedRequestId: null,
      relatedTransferId: null,
      reason: 'Component intake & screening verification',
      occurredAt: nowIso,
    });
  }

  // National baseline stock across all 18 hubs & 8 blood groups
  const baselineStock: Array<{ group: BloodGroup; rbc: number; plasma: number }> = [
    { group: 'O+', rbc: 7, plasma: 2 },
    { group: 'B+', rbc: 6, plasma: 2 },
    { group: 'A+', rbc: 5, plasma: 2 },
    { group: 'AB+', rbc: 3, plasma: 2 },
    { group: 'A-', rbc: 2, plasma: 1 },
    { group: 'B-', rbc: 2, plasma: 1 },
    { group: 'AB-', rbc: 1, plasma: 1 },
  ];

  for (const org of INDIAN_HOSPITALS_AND_BLOOD_BANKS) {
    for (const item of baselineStock) {
      for (let i = 0; i < item.rbc; i += 1) {
        addUnit({
          orgId: org.id,
          bloodGroup: item.group,
          component: 'RBC',
          expiresInDays: 5 + ((i * 6) % 31),
        });
      }
      for (let j = 0; j < item.plasma; j += 1) {
        addUnit({
          orgId: org.id,
          bloodGroup: item.group,
          component: 'PLASMA',
          expiresInDays: 90 + (j * 45 + item.rbc * 7),
        });
      }
    }
    // Platelets (5-day total shelf life) across O+, B+, A+
    addUnit({ orgId: org.id, bloodGroup: 'O+', component: 'PLATELETS', expiresInDays: 1.4 });
    addUnit({ orgId: org.id, bloodGroup: 'B+', component: 'PLATELETS', expiresInDays: 2.3 });
    addUnit({ orgId: org.id, bloodGroup: 'A+', component: 'PLATELETS', expiresInDays: 3.8 });
  }

  // Multi-hub O- scarcity vs regional surplus setup:
  // Scarcity: Safdarjung Delhi (2 O- RBC), KGMU Lucknow (1 O- RBC), Gandhi Hyderabad (2 O- RBC)
  addUnit({ orgId: 'org-safdarjung-delhi', bloodGroup: 'O-', component: 'RBC', expiresInDays: 11 });
  addUnit({ orgId: 'org-safdarjung-delhi', bloodGroup: 'O-', component: 'RBC', expiresInDays: 17 });
  addUnit({
    orgId: 'org-safdarjung-delhi',
    bloodGroup: 'O-',
    component: 'RBC',
    expiresInDays: 21,
    status: 'QUARANTINED',
    screening: 'PENDING',
  });
  addUnit({ orgId: 'org-kgmu-lucknow', bloodGroup: 'O-', component: 'RBC', expiresInDays: 9 });
  addUnit({ orgId: 'org-gandhi-hyderabad', bloodGroup: 'O-', component: 'RBC', expiresInDays: 12 });
  addUnit({ orgId: 'org-gandhi-hyderabad', bloodGroup: 'O-', component: 'RBC', expiresInDays: 19 });

  // Surplus hubs: AIIMS Delhi (9 O- RBC), PGIMER Chandigarh (6 O- RBC), KEM Mumbai (7 O- RBC), CMC Vellore (6 O- RBC), Apollo Chennai (5 O- RBC)
  addUnit({ orgId: 'org-aiims-delhi', bloodGroup: 'O-', component: 'RBC', expiresInDays: 1.8 });
  addUnit({ orgId: 'org-aiims-delhi', bloodGroup: 'O-', component: 'RBC', expiresInDays: 2.4 });
  for (let i = 0; i < 7; i += 1) {
    addUnit({ orgId: 'org-aiims-delhi', bloodGroup: 'O-', component: 'RBC', expiresInDays: 10 + i * 3 });
  }
  for (let i = 0; i < 6; i += 1) {
    addUnit({ orgId: 'org-pgimer-chandigarh', bloodGroup: 'O-', component: 'RBC', expiresInDays: 9 + i * 4 });
    addUnit({ orgId: 'org-cmc-vellore', bloodGroup: 'O-', component: 'RBC', expiresInDays: 8 + i * 4 });
  }
  for (let i = 0; i < 7; i += 1) {
    addUnit({ orgId: 'org-kem-mumbai', bloodGroup: 'O-', component: 'RBC', expiresInDays: 11 + i * 3 });
  }
  for (let i = 0; i < 5; i += 1) {
    addUnit({ orgId: 'org-apollo-chennai', bloodGroup: 'O-', component: 'RBC', expiresInDays: 12 + i * 4 });
    addUnit({ orgId: 'org-amrita-kochi', bloodGroup: 'B-', component: 'RBC', expiresInDays: 7 + i * 4 });
  }

  await conn.collections.bloodUnits.insertMany(unitsToInsert);
  await conn.collections.inventoryMovements.insertMany(movementsToInsert);

  // 14 time-series consumption profiles across regional trauma & oncology centres
  const consumptionToInsert = [];
  const forecastTargets: Array<{
    orgId: string;
    orgName: string;
    bloodGroup: BloodGroup;
    component: BloodComponent;
    baseDaily: number;
  }> = [
    { orgId: 'org-safdarjung-delhi', orgName: 'Safdarjung Hospital Blood Bank', bloodGroup: 'O-', component: 'RBC', baseDaily: 3.4 },
    { orgId: 'org-safdarjung-delhi', orgName: 'Safdarjung Hospital Blood Bank', bloodGroup: 'O+', component: 'RBC', baseDaily: 5.5 },
    { orgId: 'org-aiims-delhi', orgName: 'AIIMS Regional Blood Centre', bloodGroup: 'O-', component: 'RBC', baseDaily: 1.8 },
    { orgId: 'org-lnjp-delhi', orgName: 'Lok Nayak Hospital Blood Centre', bloodGroup: 'B+', component: 'RBC', baseDaily: 4.1 },
    { orgId: 'org-kem-mumbai', orgName: 'KEM Hospital Blood Centre', bloodGroup: 'B+', component: 'RBC', baseDaily: 4.2 },
    { orgId: 'org-tmh-mumbai', orgName: 'Tata Memorial Transfusion Centre', bloodGroup: 'A+', component: 'PLATELETS', baseDaily: 2.6 },
    { orgId: 'org-ruby-pune', orgName: 'Ruby Hall Clinic Blood Bank', bloodGroup: 'O+', component: 'RBC', baseDaily: 3.0 },
    { orgId: 'org-nimhans-bengaluru', orgName: 'NIMHANS Blood Bank', bloodGroup: 'O+', component: 'PLATELETS', baseDaily: 2.2 },
    { orgId: 'org-victoria-bengaluru', orgName: 'BMCRI Victoria Hospital Blood Bank', bloodGroup: 'O+', component: 'RBC', baseDaily: 4.4 },
    { orgId: 'org-cmc-vellore', orgName: 'CMC Vellore Transfusion Medicine', bloodGroup: 'A-', component: 'RBC', baseDaily: 2.1 },
    { orgId: 'org-gandhi-hyderabad', orgName: 'Gandhi Hospital Blood Bank', bloodGroup: 'O-', component: 'RBC', baseDaily: 2.8 },
    { orgId: 'org-sms-jaipur', orgName: 'SMS Hospital Blood Bank', bloodGroup: 'B+', component: 'RBC', baseDaily: 4.5 },
    { orgId: 'org-civil-ahmedabad', orgName: 'Civil Hospital Asarwa Blood Centre', bloodGroup: 'O+', component: 'PLATELETS', baseDaily: 2.4 },
    { orgId: 'org-kgmu-lucknow', orgName: 'KGMU Transfusion Medicine Centre', bloodGroup: 'O-', component: 'RBC', baseDaily: 2.5 },
  ];

  for (const target of forecastTargets) {
    for (let dayOffset = 34; dayOffset >= 0; dayOffset -= 1) {
      const d = new Date(now.getTime() - dayOffset * 24 * 60 * 60 * 1000);
      const weeklyWave = Math.sin((2 * Math.PI * dayOffset) / 7) * 0.9;
      const qty = Math.max(1, Math.round(target.baseDaily + weeklyWave));
      consumptionToInsert.push({
        id: randomUUID(),
        organizationId: target.orgId,
        bloodGroup: target.bloodGroup,
        component: target.component,
        quantityUnits: qty,
        consumedAt: d.toISOString(),
        dataSource: 'ACTUAL' as const,
        notes: 'Daily clinical transfusion issue',
        createdAt: nowIso,
      });
    }
  }

  await conn.collections.consumptionRecords.insertMany(consumptionToInsert);

  for (const target of forecastTargets) {
    for (const horizon of ['24H', '72H', '7D'] as const) {
      await runForecastAndRiskForCombo({
        collections: conn.collections,
        mlServiceUrl: env.ML_SERVICE_URL,
        mlTimeoutMs: env.ML_REQUEST_TIMEOUT_MS,
        organizationId: target.orgId,
        organizationName: target.orgName,
        bloodGroup: target.bloodGroup,
        component: target.component,
        horizon,
      });
    }
  }

  // Active emergency & urgent requests + FEFO matched transfers across North & West/South India
  const req1 = 'req-safdarjung-oneg';
  const req2 = 'req-kgmu-oneg';
  const req3 = 'req-tmh-aplatelets';

  await conn.collections.bloodRequests.insertMany([
    {
      id: req1,
      requestingOrganizationId: 'org-safdarjung-delhi',
      bloodGroup: 'O-',
      component: 'RBC',
      quantityUnits: 4,
      requiredBy: new Date(now.getTime() + 8 * 60 * 60 * 1000).toISOString(),
      status: 'MATCHED',
      priority: 'EMERGENCY',
      createdByUserId: 'user-safdarjung-coord',
      isSimulated: false,
      createdAt: nowIso,
      updatedAt: nowIso,
    },
    {
      id: req2,
      requestingOrganizationId: 'org-kgmu-lucknow',
      bloodGroup: 'O-',
      component: 'RBC',
      quantityUnits: 3,
      requiredBy: new Date(now.getTime() + 18 * 60 * 60 * 1000).toISOString(),
      status: 'MATCHED',
      priority: 'URGENT',
      createdByUserId: 'user-net-admin',
      isSimulated: false,
      createdAt: nowIso,
      updatedAt: nowIso,
    },
    {
      id: req3,
      requestingOrganizationId: 'org-tmh-mumbai',
      bloodGroup: 'A+',
      component: 'PLATELETS',
      quantityUnits: 2,
      requiredBy: new Date(now.getTime() + 10 * 60 * 60 * 1000).toISOString(),
      status: 'APPROVED',
      priority: 'URGENT',
      createdByUserId: 'user-kem-admin',
      isSimulated: false,
      createdAt: nowIso,
      updatedAt: nowIso,
    },
  ]);

  const aiimsONegUnits = unitsToInsert
    .filter((u) => u.organizationId === 'org-aiims-delhi' && u.bloodGroup === 'O-' && u.component === 'RBC')
    .sort((a, b) => new Date(a.expiresAt).getTime() - new Date(b.expiresAt).getTime())
    .slice(0, 4);

  const pgimerONegUnits = unitsToInsert
    .filter((u) => u.organizationId === 'org-pgimer-chandigarh' && u.bloodGroup === 'O-' && u.component === 'RBC')
    .slice(0, 3);

  const rubyPlatelets = unitsToInsert
    .filter((u) => u.organizationId === 'org-ruby-pune' && u.bloodGroup === 'A+' && u.component === 'PLATELETS')
    .slice(0, 1);

  await conn.collections.recommendations.insertMany([
    {
      id: 'rec-aiims-to-safdarjung',
      requestId: req1,
      sourceOrganizationId: 'org-aiims-delhi',
      destinationOrganizationId: 'org-safdarjung-delhi',
      bloodGroup: 'O-',
      component: 'RBC',
      recommendedUnitIds: aiimsONegUnits.map((u) => u.id),
      quantityUnits: aiimsONegUnits.length,
      transferStatus: 'AWAITING_APPROVAL',
      distanceKm: 0.6,
      compatibilityTier: 'EXACT',
      clinicalWarnings: ['Verify recipient does not carry rare Bombay (hh/Oh) phenotype before RBC issue.'],
      rationale:
        'Selected 4/4 cleared O- RBC units via FEFO from AIIMS Regional Blood Centre (0.6 km away, prioritizing 2 units expiring in <60h).',
      approvedByUserId: null,
      createdAt: nowIso,
      updatedAt: nowIso,
    },
    {
      id: 'rec-pgimer-to-kgmu',
      requestId: req2,
      sourceOrganizationId: 'org-pgimer-chandigarh',
      destinationOrganizationId: 'org-kgmu-lucknow',
      bloodGroup: 'O-',
      component: 'RBC',
      recommendedUnitIds: pgimerONegUnits.map((u) => u.id),
      quantityUnits: pgimerONegUnits.length,
      transferStatus: 'AWAITING_APPROVAL',
      distanceKm: 594.2,
      compatibilityTier: 'EXACT',
      clinicalWarnings: ['Maintain cold chain +2°C to +6°C with validated temperature logger during transit.'],
      rationale:
        'Matched 3 O- RBC units from PGIMER Chandigarh surplus bank to cover KGMU Lucknow deficit.',
      approvedByUserId: null,
      createdAt: nowIso,
      updatedAt: nowIso,
    },
    {
      id: 'rec-ruby-to-tmh',
      requestId: req3,
      sourceOrganizationId: 'org-ruby-pune',
      destinationOrganizationId: 'org-tmh-mumbai',
      bloodGroup: 'A+',
      component: 'PLATELETS',
      recommendedUnitIds: rubyPlatelets.map((u) => u.id),
      quantityUnits: Math.max(1, rubyPlatelets.length),
      transferStatus: 'IN_TRANSIT',
      distanceKm: 121.5,
      compatibilityTier: 'EXACT',
      clinicalWarnings: ['Transport platelet concentrates at +20°C to +24°C under gentle agitation.'],
      rationale:
        'Approved transfer en route from Ruby Hall Clinic Pune to Tata Memorial Mumbai.',
      approvedByUserId: 'user-net-admin',
      createdAt: nowIso,
      updatedAt: nowIso,
    },
  ]);

  await upsertLogicalAlert(conn.collections, {
    dedupeKey: `seed:expiry:aiims:${nowIso.slice(0, 10)}`,
    organizationId: 'org-aiims-delhi',
    alertType: 'APPROACHING_EXPIRY',
    severity: 'HIGH',
    bloodGroup: 'O-',
    component: 'RBC',
    title: '2 O- RBC Units Expiring Within 60 Hours',
    message:
      'AIIMS Regional Blood Centre has 2 cleared O- RBC units approaching expiry; prioritized for Safdarjung redistribution.',
  });

  await upsertLogicalAlert(conn.collections, {
    dedupeKey: `seed:platelets:tmh:${nowIso.slice(0, 10)}`,
    organizationId: 'org-tmh-mumbai',
    alertType: 'LOW_INVENTORY',
    severity: 'CRITICAL',
    bloodGroup: 'A+',
    component: 'PLATELETS',
    title: 'Oncology Platelet Reserve Below 48h Safety Floor',
    message:
      'Tata Memorial Transfusion Centre shows elevated 48h platelet demand; cold-chain courier inbound from Pune.',
  });

  console.info(
    `Seeded ${INDIAN_HOSPITALS_AND_BLOOD_BANKS.length} Indian facilities, ${demoUsers.length} users, ${unitsToInsert.length} blood units, and ${consumptionToInsert.length} historical consumption records.`
  );
  await conn.close();
}

void seedDemoData();
