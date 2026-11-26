import { loadWorkerEnv } from '@bloodnet/config';
import { connectDatabase, ensureIndexes, type DatabaseConnection } from '@bloodnet/database';
import { computeRetryBackoffMs } from './risk-engine.js';

async function processPendingEventsOnce(dbConnection: DatabaseConnection): Promise<number> {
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

async function main() {
  const env = loadWorkerEnv();
  let running = true;
  let dbConnection: DatabaseConnection | null = null;
  let consecutiveFailures = 0;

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

      const count = await processPendingEventsOnce(dbConnection);
      consecutiveFailures = 0;
      if (count > 0) {
        console.info(`[bloodnet-worker:${env.WORKER_ID}] Processed ${count} persisted events.`);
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
