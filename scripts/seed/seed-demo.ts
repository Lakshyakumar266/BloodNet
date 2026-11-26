import { loadServerEnv } from '@bloodnet/config';
import { connectDatabase, ensureIndexes } from '@bloodnet/database';
import { randomUUID } from 'node:crypto';

async function seedDemoData() {
  const env = loadServerEnv();
  const conn = await connectDatabase(env.MONGODB_URI, env.MONGODB_DB_NAME);
  await ensureIndexes(conn.db);

  const now = new Date().toISOString();
  const orgs = [
    {
      id: 'org-sim-safdarjung',
      name: 'Safdarjung Trauma Care (Simulated)',
      type: 'HOSPITAL' as const,
      address: 'Ansari Nagar West',
      city: 'New Delhi',
      state: 'Delhi',
      coordinates: { latitude: 28.5679, longitude: 77.2063 },
      contactEmail: 'trauma@safdarjung.example',
      contactPhone: '+91-11-26165060',
      isActive: true,
      isSimulated: true,
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 'org-sim-aiims-bb',
      name: 'AIIMS Regional Blood Centre (Simulated)',
      type: 'BLOOD_BANK' as const,
      address: 'Ansari Nagar East',
      city: 'New Delhi',
      state: 'Delhi',
      coordinates: { latitude: 28.5672, longitude: 77.21 },
      contactEmail: 'bloodbank@aiims.example',
      contactPhone: '+91-11-26588500',
      isActive: true,
      isSimulated: true,
      createdAt: now,
      updatedAt: now,
    },
  ];

  for (const org of orgs) {
    await conn.collections.organizations.updateOne(
      { id: org.id },
      { $setOnInsert: org },
      { upsert: true }
    );
  }

  const unitCode = 'SIM-AIIMS-ONeg-001';
  await conn.collections.bloodUnits.updateOne(
    { unitCode },
    {
      $setOnInsert: {
        id: randomUUID(),
        unitCode,
        organizationId: 'org-sim-aiims-bb',
        bloodGroup: 'O-',
        component: 'RBC',
        status: 'AVAILABLE',
        screeningStatus: 'CLEARED',
        collectedAt: now,
        expiresAt: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString(),
        storageLocation: 'Cold-Room-B1',
        volumeMl: 350,
        reservedForRequestId: null,
        dataSource: 'SIMULATED',
        createdAt: now,
        updatedAt: now,
      },
    },
    { upsert: true }
  );

  console.info('Seeded simulated organizations and sample inventory cleanly.');
  await conn.close();
}

void seedDemoData();
