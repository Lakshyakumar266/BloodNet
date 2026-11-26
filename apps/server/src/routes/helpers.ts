import type { DatabaseConnection } from '@bloodnet/database';
import type { UserRole } from '@bloodnet/types';
import type { FastifyReply } from 'fastify';
import { randomUUID } from 'node:crypto';

export type WsBroadcaster = (event: { type: string; payload: Record<string, unknown> }) => void;

export function requireDb(
  dbConnection: DatabaseConnection | null,
  reply: FastifyReply
): dbConnection is DatabaseConnection {
  if (!dbConnection) {
    void reply.code(503).send({
      error: {
        code: 'DATABASE_UNAVAILABLE',
        message: 'Database connection is not initialized.',
      },
    });
    return false;
  }
  return true;
}

export async function writeAuditLog(
  dbConnection: DatabaseConnection,
  params: {
    actorUserId: string;
    actorRole: UserRole;
    organizationId: string | null;
    action: string;
    resourceType: string;
    resourceId: string;
    metadata?: Record<string, unknown>;
  }
): Promise<void> {
  await dbConnection.collections.auditLogs.insertOne({
    id: randomUUID(),
    actorUserId: params.actorUserId,
    actorRole: params.actorRole,
    organizationId: params.organizationId,
    action: params.action,
    resourceType: params.resourceType,
    resourceId: params.resourceId,
    metadata: params.metadata ?? {},
    occurredAt: new Date().toISOString(),
  });
}

export async function emitOutboxEvent(
  dbConnection: DatabaseConnection,
  params: {
    eventType: string;
    idempotencyKey: string;
    organizationId: string | null;
    payload: Record<string, unknown>;
  }
): Promise<void> {
  await dbConnection.collections.events.updateOne(
    { idempotencyKey: params.idempotencyKey },
    {
      $setOnInsert: {
        id: randomUUID(),
        eventType: params.eventType,
        idempotencyKey: params.idempotencyKey,
        organizationId: params.organizationId,
        payload: params.payload,
        status: 'PENDING',
        attempts: 0,
        lastError: null,
        occurredAt: new Date().toISOString(),
        processedAt: null,
      },
    },
    { upsert: true }
  );
}
