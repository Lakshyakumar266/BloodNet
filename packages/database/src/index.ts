import type {
  Alert,
  AuditLog,
  BloodRequest,
  BloodUnit,
  ConsumptionRecord,
  EventRecord,
  InventoryMovement,
  JobRecord,
  Organization,
  PredictionRecord,
  ShortageRisk,
  TransferRecommendation,
  User,
} from '@bloodnet/types';
import dns from 'node:dns';
import { type Collection, type Db, MongoClient } from 'mongodb';

export const COLLECTIONS = {
  organizations: 'organizations',
  users: 'users',
  bloodUnits: 'bloodUnits',
  inventoryMovements: 'inventoryMovements',
  consumptionRecords: 'consumptionRecords',
  bloodRequests: 'bloodRequests',
  predictions: 'predictions',
  shortageRisks: 'shortageRisks',
  alerts: 'alerts',
  recommendations: 'recommendations',
  events: 'events',
  jobs: 'jobs',
  auditLogs: 'auditLogs',
} as const;

export interface UserDocument extends User {
  passwordHash: string;
}

export interface BloodNetCollections {
  organizations: Collection<Organization>;
  users: Collection<UserDocument>;
  bloodUnits: Collection<BloodUnit>;
  inventoryMovements: Collection<InventoryMovement>;
  consumptionRecords: Collection<ConsumptionRecord>;
  bloodRequests: Collection<BloodRequest>;
  predictions: Collection<PredictionRecord>;
  shortageRisks: Collection<ShortageRisk>;
  alerts: Collection<Alert>;
  recommendations: Collection<TransferRecommendation>;
  events: Collection<EventRecord>;
  jobs: Collection<JobRecord>;
  auditLogs: Collection<AuditLog>;
}

export interface DatabaseConnection {
  client: MongoClient;
  db: Db;
  collections: BloodNetCollections;
  close: () => Promise<void>;
}

export function getCollections(db: Db): BloodNetCollections {
  return {
    organizations: db.collection<Organization>(COLLECTIONS.organizations),
    users: db.collection<UserDocument>(COLLECTIONS.users),
    bloodUnits: db.collection<BloodUnit>(COLLECTIONS.bloodUnits),
    inventoryMovements: db.collection<InventoryMovement>(COLLECTIONS.inventoryMovements),
    consumptionRecords: db.collection<ConsumptionRecord>(COLLECTIONS.consumptionRecords),
    bloodRequests: db.collection<BloodRequest>(COLLECTIONS.bloodRequests),
    predictions: db.collection<PredictionRecord>(COLLECTIONS.predictions),
    shortageRisks: db.collection<ShortageRisk>(COLLECTIONS.shortageRisks),
    alerts: db.collection<Alert>(COLLECTIONS.alerts),
    recommendations: db.collection<TransferRecommendation>(COLLECTIONS.recommendations),
    events: db.collection<EventRecord>(COLLECTIONS.events),
    jobs: db.collection<JobRecord>(COLLECTIONS.jobs),
    auditLogs: db.collection<AuditLog>(COLLECTIONS.auditLogs),
  };
}

export async function connectDatabase(uri: string, dbName: string): Promise<DatabaseConnection> {
  if (uri.startsWith('mongodb+srv://')) {
    const servers = dns.getServers();
    if (servers.length === 0 || servers.every((s) => s === '127.0.0.1' || s === '::1')) {
      dns.setServers(['8.8.8.8', '1.1.1.1']);
    }
  }

  const client = new MongoClient(uri, {
    serverSelectionTimeoutMS: 5000,
  });
  await client.connect();
  const db = client.db(dbName);
  const collections = getCollections(db);

  return {
    client,
    db,
    collections,
    close: async () => {
      await client.close();
    },
  };
}

export async function pingDatabase(db: Db): Promise<boolean> {
  try {
    await db.command({ ping: 1 });
    return true;
  } catch {
    return false;
  }
}

export async function ensureIndexes(db: Db): Promise<void> {
  const cols = getCollections(db);

  await Promise.all([
    cols.organizations.createIndex({ id: 1 }, { unique: true }),
    cols.organizations.createIndex({ isActive: 1 }),
    cols.users.createIndex({ id: 1 }, { unique: true }),
    cols.users.createIndex({ email: 1 }, { unique: true }),
    cols.users.createIndex({ organizationId: 1 }),
    cols.bloodUnits.createIndex({ id: 1 }, { unique: true }),
    cols.bloodUnits.createIndex({ unitCode: 1 }, { unique: true }),
    cols.bloodUnits.createIndex({ organizationId: 1, component: 1, bloodGroup: 1, status: 1 }),
    cols.bloodUnits.createIndex({ expiresAt: 1 }),
    cols.inventoryMovements.createIndex({ id: 1 }, { unique: true }),
    cols.inventoryMovements.createIndex({ unitId: 1, occurredAt: -1 }),
    cols.inventoryMovements.createIndex({ organizationId: 1, occurredAt: -1 }),
    cols.consumptionRecords.createIndex({ id: 1 }, { unique: true }),
    cols.consumptionRecords.createIndex({
      organizationId: 1,
      bloodGroup: 1,
      component: 1,
      consumedAt: -1,
    }),
    cols.bloodRequests.createIndex({ id: 1 }, { unique: true }),
    cols.bloodRequests.createIndex({ requestingOrganizationId: 1, status: 1, createdAt: -1 }),
    cols.predictions.createIndex({ id: 1 }, { unique: true }),
    cols.predictions.createIndex({
      organizationId: 1,
      bloodGroup: 1,
      component: 1,
      horizon: 1,
      generatedAt: -1,
    }),
    cols.shortageRisks.createIndex({ id: 1 }, { unique: true }),
    cols.shortageRisks.createIndex({
      organizationId: 1,
      bloodGroup: 1,
      component: 1,
      horizon: 1,
      calculatedAt: -1,
    }),
    cols.shortageRisks.createIndex({ riskLevel: 1 }),
    cols.alerts.createIndex({ id: 1 }, { unique: true }),
    cols.alerts.createIndex({ dedupeKey: 1 }, { unique: true }),
    cols.alerts.createIndex({ organizationId: 1, isResolved: 1, createdAt: -1 }),
    cols.recommendations.createIndex({ id: 1 }, { unique: true }),
    cols.recommendations.createIndex({ requestId: 1 }),
    cols.recommendations.createIndex({ destinationOrganizationId: 1, transferStatus: 1 }),
    cols.events.createIndex({ id: 1 }, { unique: true }),
    cols.events.createIndex({ idempotencyKey: 1 }, { unique: true }),
    cols.events.createIndex({ status: 1, occurredAt: 1 }),
    cols.jobs.createIndex({ id: 1 }, { unique: true }),
    cols.jobs.createIndex({ idempotencyKey: 1 }, { unique: true }),
    cols.jobs.createIndex({ status: 1, runAt: 1 }),
    cols.auditLogs.createIndex({ id: 1 }, { unique: true }),
    cols.auditLogs.createIndex({ organizationId: 1, occurredAt: -1 }),
    cols.auditLogs.createIndex({ actorUserId: 1, occurredAt: -1 }),
  ]);
}

export * from './intelligence.js';
