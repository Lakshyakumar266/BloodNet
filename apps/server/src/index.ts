import { loadServerEnv } from '@bloodnet/config';
import { connectDatabase, ensureIndexes } from '@bloodnet/database';
import { buildApp } from './app.js';

async function main() {
  const env = loadServerEnv();
  let dbConnection = null;

  try {
    dbConnection = await connectDatabase(env.MONGODB_URI, env.MONGODB_DB_NAME);
    await ensureIndexes(dbConnection.db);
  } catch (error) {
    console.warn(
      '[bloodnet-server] Starting in degraded mode: MongoDB connection failed:',
      error instanceof Error ? error.message : String(error)
    );
  }

  const app = await buildApp({ env, dbConnection });

  const shutdown = async () => {
    await app.close();
    if (dbConnection) {
      await dbConnection.close();
    }
    process.exit(0);
  };

  process.on('SIGINT', () => void shutdown());
  process.on('SIGTERM', () => void shutdown());

  await app.listen({ host: env.SERVER_HOST, port: env.SERVER_PORT });
}

void main();
