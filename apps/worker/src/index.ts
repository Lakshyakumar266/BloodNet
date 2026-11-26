import { loadWorkerEnv, type WorkerEnv } from '@bloodnet/config';
import {
  connectDatabase,
  type DatabaseConnection,
  ensureIndexes,
  runForecastAndRiskForCombo,
  upsertLogicalAlert,
} from '@bloodnet/database';
import type { BloodComponent, BloodGroup } from '@bloodnet/types';
import { randomUUID } from 'node:crypto';
import { computeRetryBackoffMs } from './risk-engine.js';

async function scanExpiringInventory(dbConnection: DatabaseConnection): Promise<number> {
  const now = new Date();
  const nowIso = now.toISOString();
  const soonIso = new Date(now.getTime() + 72 * 60 * 60 * 1000).toISOString();

  // 1. Batch-transition past-expiry AVAILABLE units to EXPIRED and write audit movements
  const expiredUnits = await dbConnection.collections.bloodUnits
    .find(
      { status: 'AVAILABLE', expiresAt: { $lte: nowIso } },
      { projection: { id: 1, organizationId: 1 } }
    )
    .limit(100)
    .toArray();

  if (expiredUnits.length > 0) {
    const expiredIds = expiredUnits.map((unit) => unit.id);
    const updateResult = await dbConnection.collections.bloodUnits.updateMany(
      { id: { $in: expiredIds }, status: 'AVAILABLE' },
      { $set: { status: 'EXPIRED', updatedAt: nowIso } }
    );

    if (updateResult.modifiedCount > 0) {
      await dbConnection.collections.inventoryMovements.insertMany(
        expiredUnits.map((unit) => ({
          id: randomUUID(),
          unitId: unit.id,
          organizationId: unit.organizationId,
          movementType: 'EXPIRED' as const,
          previousStatus: 'AVAILABLE' as const,
          newStatus: 'EXPIRED' as const,
          performedByUserId: 'system-worker',
          relatedRequestId: null,
          relatedTransferId: null,
          reason: 'Automated expiry reconciliation',
          occurredAt: nowIso,
        })),
        { ordered: false }
      );
    }
  }

  // 2. Flag units approaching expiry within 72 hours with projected fields
  const approaching = await dbConnection.collections.bloodUnits
    .find(
      {
        status: 'AVAILABLE',
        screeningStatus: 'CLEARED',
        expiresAt: { $gt: nowIso, $lte: soonIso },
      },
      { projection: { organizationId: 1, bloodGroup: 1, component: 1 } }
    )
    .limit(200)
    .toArray();

  const grouped = new Map<string, { organizationId: string; bloodGroup: BloodGroup; component: BloodComponent; count: number }>();
  for (const u of approaching) {
    const key = `${u.organizationId}:${u.bloodGroup}:${u.component}`;
    const existing = grouped.get(key) ?? {
      organizationId: u.organizationId,
      bloodGroup: u.bloodGroup,
      component: u.component,
      count: 0,
    };
    existing.count += 1;
    grouped.set(key, existing);
  }

  const dayBucket = nowIso.slice(0, 10);
  const alertResults = await Promise.all(
    Array.from(grouped.values()).map((item) =>
      upsertLogicalAlert(dbConnection.collections, {
        dedupeKey: `expiry:${item.organizationId}:${item.bloodGroup}:${item.component}:${dayBucket}`,
        organizationId: item.organizationId,
        alertType: 'APPROACHING_EXPIRY',
        severity: item.component === 'PLATELETS' ? 'HIGH' : 'MEDIUM',
        bloodGroup: item.bloodGroup,
        component: item.component,
        title: `${item.count} ${item.bloodGroup} ${item.component} Unit(s) Approaching Expiry`,
        message: `${item.count} cleared unit(s) expire within 72 hours; prioritize local issue or redistribution.`,
      })
    )
  );
  const alertsCreated = alertResults.filter(Boolean).length;

  return expiredUnits.length + alertsCreated;
}

async function processPendingEventsOnce(
  dbConnection: DatabaseConnection,
  env: WorkerEnv
): Promise<number> {
  const pendingEvents = await dbConnection.collections.events
    .find({ status: 'PENDING' })
    .sort({ occurredAt: 1 })
    .limit(20)
    .toArray();

  let processedCount = 0;

  for (const event of pendingEvents) {
    const claimed = await dbConnection.collections.events.findOneAndUpdate(
      { id: event.id, status: 'PENDING' },
      { $set: { status: 'PROCESSING' }, $inc: { attempts: 1 } },
      { returnDocument: 'after' }
    );

    if (!claimed) {
      continue;
    }

    try {
      const payload = claimed.payload as {
        bloodGroup?: BloodGroup;
        component?: BloodComponent;
      };

      if (
        claimed.organizationId &&
        payload.bloodGroup &&
        payload.component &&
        (claimed.eventType === 'blood.unit.registered' ||
          claimed.eventType === 'blood.unit.status_changed' ||
          claimed.eventType === 'blood.consumption.recorded')
      ) {
        const org = await dbConnection.collections.organizations.findOne({
          id: claimed.organizationId,
        });
        if (org) {
          await runForecastAndRiskForCombo({
            collections: dbConnection.collections,
            mlServiceUrl: env.ML_SERVICE_URL,
            mlTimeoutMs: env.ML_REQUEST_TIMEOUT_MS,
            organizationId: org.id,
            organizationName: org.name,
            bloodGroup: payload.bloodGroup,
            component: payload.component,
            horizon: '72H',
          });
        }
      }

      await dbConnection.collections.events.updateOne(
        { id: event.id },
        {
          $set: {
            status: 'PROCESSED',
            processedAt: new Date().toISOString(),
            lastError: null,
          },
        }
      );
      processedCount += 1;
    } catch (error) {
      const nextStatus = claimed.attempts >= 5 ? 'FAILED' : 'PENDING';
      await dbConnection.collections.events.updateOne(
        { id: event.id },
        {
          $set: {
            status: nextStatus,
            lastError: error instanceof Error ? error.message : String(error),
          },
        }
      );
    }
  }

  return processedCount;
}

async function recordHeartbeat(
  dbConnection: DatabaseConnection,
  workerId: string
): Promise<void> {
  const now = new Date().toISOString();
  await dbConnection.collections.jobs.updateOne(
    { idempotencyKey: `heartbeat:${workerId}` },
    {
      $set: {
        jobType: 'WORKER_HEARTBEAT',
        status: 'COMPLETED',
        lockedBy: workerId,
        lockedAt: now,
        updatedAt: now,
      },
      $setOnInsert: {
        id: `worker-heartbeat-${workerId}`,
        idempotencyKey: `heartbeat:${workerId}`,
        payload: {},
        attempts: 0,
        maxAttempts: 1,
        runAt: now,
        lastError: null,
        createdAt: now,
      },
    },
    { upsert: true }
  );
}

async function processPendingJobsOnce(
  dbConnection: DatabaseConnection,
  env: WorkerEnv
): Promise<number> {
  const nowIso = new Date().toISOString();
  const pendingJobs = await dbConnection.collections.jobs
    .find({
      jobType: { $ne: 'WORKER_HEARTBEAT' },
      status: 'QUEUED',
      runAt: { $lte: nowIso },
    })
    .sort({ runAt: 1 })
    .limit(10)
    .toArray();

  let doneCount = 0;
  for (const job of pendingJobs) {
    const claimed = await dbConnection.collections.jobs.findOneAndUpdate(
      { id: job.id, status: 'QUEUED' },
      {
        $set: { status: 'RUNNING', lockedBy: env.WORKER_ID, lockedAt: nowIso, updatedAt: nowIso },
        $inc: { attempts: 1 },
      },
      { returnDocument: 'after' }
    );
    if (!claimed) continue;

    try {
      if (claimed.jobType === 'SCAN_EXPIRING_UNITS') {
        await scanExpiringInventory(dbConnection);
      } else if (claimed.jobType === 'RECONCILE_EVENTS') {
        await processPendingEventsOnce(dbConnection, env);
      }
      await dbConnection.collections.jobs.updateOne(
        { id: claimed.id },
        { $set: { status: 'COMPLETED', lastError: null, updatedAt: new Date().toISOString() } }
      );
      doneCount += 1;
    } catch (error) {
      const nextAttempts = claimed.attempts;
      const exhausted = nextAttempts >= claimed.maxAttempts;
      const nextRunAt = new Date(
        Date.now() + computeRetryBackoffMs(nextAttempts, env.WORKER_POLL_INTERVAL_MS)
      ).toISOString();
      await dbConnection.collections.jobs.updateOne(
        { id: claimed.id },
        {
          $set: {
            status: exhausted ? 'FAILED' : 'QUEUED',
            runAt: nextRunAt,
            lockedBy: null,
            lastError: error instanceof Error ? error.message : String(error),
            updatedAt: new Date().toISOString(),
          },
        }
      );
    }
  }
  return doneCount;
}

async function main() {
  const env = loadWorkerEnv();
  let running = true;
  let dbConnection: DatabaseConnection | null = null;
  let consecutiveFailures = 0;
  let tick = 0;

  const shutdown = async () => {
    running = false;
    if (dbConnection) {
      await dbConnection.close();
    }
    process.exit(0);
  };

  process.on('SIGINT', () => void shutdown());
  process.on('SIGTERM', () => void shutdown());

  while (running) {
    try {
      if (!dbConnection) {
        dbConnection = await connectDatabase(env.MONGODB_URI, env.MONGODB_DB_NAME);
        await ensureIndexes(dbConnection.db);
      }

      await recordHeartbeat(dbConnection, env.WORKER_ID);
      const processed = await processPendingEventsOnce(dbConnection, env);
      const processedJobs = await processPendingJobsOnce(dbConnection, env);
      tick += 1;
      if (tick % 6 === 1) {
        await scanExpiringInventory(dbConnection);
      }

      consecutiveFailures = 0;
      if (processed > 0 || processedJobs > 0) {
        console.info(
          `[bloodnet-worker:${env.WORKER_ID}] Processed ${processed} event(s), ${processedJobs} job(s).`
        );
      }
      await new Promise((resolve) => setTimeout(resolve, env.WORKER_POLL_INTERVAL_MS));
    } catch (error) {
      consecutiveFailures += 1;
      const delayMs = computeRetryBackoffMs(consecutiveFailures, env.WORKER_POLL_INTERVAL_MS);
      console.warn(
        `[bloodnet-worker:${env.WORKER_ID}] Loop error (attempt ${consecutiveFailures}), retrying in ${delayMs}ms:`,
        error instanceof Error ? error.message : String(error)
      );
      dbConnection = null;
      await new Promise((resolve) => setTimeout(resolve, delayMs));
    }
  }
}

void main();
