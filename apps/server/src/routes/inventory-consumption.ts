import type { ServerEnv } from '@bloodnet/config';
import {
  ApiErrorResponseSchema,
  BloodUnitDtoSchema,
  ConsumptionRecordDtoSchema,
  InventoryMovementDtoSchema,
} from '@bloodnet/contracts';
import {
  type DatabaseConnection,
  runForecastAndRiskForCombo,
} from '@bloodnet/database';
import { canTransitionUnitStatus, type MovementType, type UnitStatus } from '@bloodnet/types';
import {
  ImportConsumptionSchema,
  RecordConsumptionSchema,
  RegisterBloodUnitSchema,
  SimulateSpikeSchema,
  UpdateBloodUnitStatusSchema,
  validateUnitExpiryWindow,
} from '@bloodnet/validators';
import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { canAccessOrganization, requireAuth, requireRoles } from '../auth.js';
import {
  emitOutboxEvent,
  requireDb,
  type WsBroadcaster,
  writeAuditLog,
} from './helpers.js';

function mapStatusToMovement(previous: UnitStatus, next: UnitStatus): MovementType {
  if (next === 'RESERVED') return 'RESERVATION';
  if (previous === 'RESERVED' && next === 'AVAILABLE') return 'RESERVATION_RELEASE';
  if (next === 'ISSUED') return 'ISSUED';
  if (next === 'EXPIRED') return 'EXPIRED';
  if (next === 'DISCARDED') return 'DISCARDED';
  if (next === 'QUARANTINED') return 'QUARANTINED';
  if (next === 'IN_TRANSIT') return 'TRANSFER_OUT';
  return 'STOCK_ADDITION';
}

export function registerInventoryAndConsumptionRoutes(
  app: FastifyInstance,
  dbConnection: DatabaseConnection | null,
  env: ServerEnv,
  broadcast: WsBroadcaster
): void {
  const typed = app.withTypeProvider<ZodTypeProvider>();

  typed.get(
    '/api/v1/inventory/units',
    {
      preHandler: [requireAuth()],
      schema: {
        tags: ['Inventory'],
        summary: 'List unit-level blood inventory within authorized scope',
        querystring: z.object({
          organizationId: z.string().optional(),
        }),
        response: {
          200: z.object({ items: z.array(BloodUnitDtoSchema) }),
          403: ApiErrorResponseSchema,
          503: ApiErrorResponseSchema,
        },
      },
    },
    async (request, reply) => {
      if (!requireDb(dbConnection, reply)) return;
      const requestedOrgId = request.query.organizationId;

      if (requestedOrgId && !canAccessOrganization(request.user, requestedOrgId)) {
        return reply.code(403).send({
          error: {
            code: 'FORBIDDEN_ORGANIZATION',
            message: 'Cannot access another organization’s restricted inventory.',
          },
        });
      }

      const filter =
        request.user.role === 'NETWORK_ADMIN'
          ? requestedOrgId
            ? { organizationId: requestedOrgId }
            : {}
          : { organizationId: request.user.organizationId ?? '__none__' };

      const items = await dbConnection.collections.bloodUnits
        .find(filter)
        .sort({ expiresAt: 1 })
        .limit(2000)
        .toArray();

      return { items };
    }
  );

  typed.get(
    '/api/v1/inventory/units/:id',
    {
      preHandler: [requireAuth()],
      schema: {
        tags: ['Inventory'],
        summary: 'Get a single blood component unit by ID',
        params: z.object({ id: z.string().min(1) }),
        response: {
          200: BloodUnitDtoSchema,
          403: ApiErrorResponseSchema,
          404: ApiErrorResponseSchema,
          503: ApiErrorResponseSchema,
        },
      },
    },
    async (request, reply) => {
      if (!requireDb(dbConnection, reply)) return;
      const unit = await dbConnection.collections.bloodUnits.findOne({ id: request.params.id });
      if (!unit) {
        return reply.code(404).send({
          error: { code: 'UNIT_NOT_FOUND', message: 'Blood unit not found.' },
        });
      }
      if (!canAccessOrganization(request.user, unit.organizationId)) {
        return reply.code(403).send({
          error: { code: 'FORBIDDEN_ORGANIZATION', message: 'Access denied.' },
        });
      }
      return unit;
    }
  );

  typed.post(
    '/api/v1/inventory/units',
    {
      preHandler: [
        requireAuth(),
        requireRoles('NETWORK_ADMIN', 'ORGANIZATION_ADMIN', 'INVENTORY_OPERATOR'),
      ],
      schema: {
        tags: ['Inventory'],
        summary: 'Register a blood component unit',
        body: RegisterBloodUnitSchema,
        response: {
          201: BloodUnitDtoSchema,
          400: ApiErrorResponseSchema,
          403: ApiErrorResponseSchema,
          409: ApiErrorResponseSchema,
          503: ApiErrorResponseSchema,
        },
      },
    },
    async (request, reply) => {
      const payload = request.body;
      if (!canAccessOrganization(request.user, payload.organizationId)) {
        return reply.code(403).send({
          error: {
            code: 'FORBIDDEN_ORGANIZATION',
            message: 'Users may only register units for their own organization.',
          },
        });
      }

      if (!validateUnitExpiryWindow(payload.collectedAt, payload.expiresAt)) {
        return reply.code(400).send({
          error: {
            code: 'INVALID_EXPIRY_WINDOW',
            message: 'Expiry timestamp must be later than collection timestamp.',
          },
        });
      }

      if (!requireDb(dbConnection, reply)) return;

      const org = await dbConnection.collections.organizations.findOne({
        id: payload.organizationId,
      });
      if (!org || !org.isActive) {
        return reply.code(403).send({
          error: {
            code: 'ORGANIZATION_INACTIVE',
            message: 'Disabled or unknown organizations cannot register blood units.',
          },
        });
      }

      const existing = await dbConnection.collections.bloodUnits.findOne({
        unitCode: payload.unitCode,
      });
      if (existing) {
        return reply.code(409).send({
          error: {
            code: 'DUPLICATE_UNIT_CODE',
            message: `Blood unit code ${payload.unitCode} is already registered.`,
          },
        });
      }

      const now = new Date().toISOString();
      const unitId = randomUUID();
      const initialStatus =
        payload.screeningStatus === 'REACTIVE'
          ? ('QUARANTINED' as const)
          : ('AVAILABLE' as const);

      const unitDoc = {
        id: unitId,
        ...payload,
        status: initialStatus,
        reservedForRequestId: null,
        createdAt: now,
        updatedAt: now,
      };

      await dbConnection.collections.bloodUnits.insertOne(unitDoc);
      await dbConnection.collections.inventoryMovements.insertOne({
        id: randomUUID(),
        unitId,
        organizationId: payload.organizationId,
        movementType: 'STOCK_ADDITION',
        previousStatus: null,
        newStatus: initialStatus,
        performedByUserId: request.user.userId,
        relatedRequestId: null,
        relatedTransferId: null,
        reason: 'Initial unit registration',
        occurredAt: now,
      });

      await emitOutboxEvent(dbConnection, {
        eventType: 'blood.unit.registered',
        idempotencyKey: `unit-reg:${unitId}`,
        organizationId: payload.organizationId,
        payload: {
          unitId,
          bloodGroup: payload.bloodGroup,
          component: payload.component,
          status: initialStatus,
        },
      });

      await writeAuditLog(dbConnection, {
        actorUserId: request.user.userId,
        actorRole: request.user.role,
        organizationId: payload.organizationId,
        action: 'UNIT_REGISTERED',
        resourceType: 'BloodUnit',
        resourceId: unitId,
        metadata: { unitCode: payload.unitCode, bloodGroup: payload.bloodGroup, component: payload.component },
      });

      broadcast({
        type: 'inventory.updated',
        payload: { organizationId: payload.organizationId, unitId },
      });

      return reply.code(201).send(unitDoc);
    }
  );

  typed.patch(
    '/api/v1/inventory/units/:id/status',
    {
      preHandler: [
        requireAuth(),
        requireRoles(
          'NETWORK_ADMIN',
          'ORGANIZATION_ADMIN',
          'INVENTORY_OPERATOR',
          'MEDICAL_COORDINATOR'
        ),
      ],
      schema: {
        tags: ['Inventory'],
        summary: 'Transition blood unit status through validated state rules',
        params: z.object({ id: z.string().min(1) }),
        body: UpdateBloodUnitStatusSchema,
        response: {
          200: BloodUnitDtoSchema,
          400: ApiErrorResponseSchema,
          403: ApiErrorResponseSchema,
          404: ApiErrorResponseSchema,
          503: ApiErrorResponseSchema,
        },
      },
    },
    async (request, reply) => {
      if (!requireDb(dbConnection, reply)) return;
      const existing = await dbConnection.collections.bloodUnits.findOne({ id: request.params.id });
      if (!existing) {
        return reply.code(404).send({
          error: { code: 'UNIT_NOT_FOUND', message: 'Blood unit not found.' },
        });
      }

      if (!canAccessOrganization(request.user, existing.organizationId)) {
        return reply.code(403).send({
          error: {
            code: 'FORBIDDEN_ORGANIZATION',
            message: 'Cannot modify units belonging to another organization.',
          },
        });
      }

      if (!canTransitionUnitStatus(existing.status, request.body.status)) {
        return reply.code(400).send({
          error: {
            code: 'INVALID_STATUS_TRANSITION',
            message: `Transition from ${existing.status} to ${request.body.status} is not allowed.`,
          },
        });
      }

      const now = new Date().toISOString();
      const updated = await dbConnection.collections.bloodUnits.findOneAndUpdate(
        { id: existing.id, status: existing.status },
        {
          $set: {
            status: request.body.status,
            reservedForRequestId:
              request.body.status === 'AVAILABLE'
                ? null
                : (request.body.relatedRequestId ?? existing.reservedForRequestId),
            updatedAt: now,
          },
        },
        { returnDocument: 'after' }
      );

      if (!updated) {
        return reply.code(400).send({
          error: { code: 'CONCURRENT_UPDATE', message: 'Unit status changed concurrently; retry.' },
        });
      }

      await dbConnection.collections.inventoryMovements.insertOne({
        id: randomUUID(),
        unitId: existing.id,
        organizationId: existing.organizationId,
        movementType: mapStatusToMovement(existing.status, request.body.status),
        previousStatus: existing.status,
        newStatus: request.body.status,
        performedByUserId: request.user.userId,
        relatedRequestId: request.body.relatedRequestId ?? null,
        relatedTransferId: request.body.relatedTransferId ?? null,
        reason: request.body.reason,
        occurredAt: now,
      });

      await emitOutboxEvent(dbConnection, {
        eventType: 'blood.unit.status_changed',
        idempotencyKey: `unit-status:${existing.id}:${now}`,
        organizationId: existing.organizationId,
        payload: {
          unitId: existing.id,
          bloodGroup: existing.bloodGroup,
          component: existing.component,
          previousStatus: existing.status,
          newStatus: request.body.status,
        },
      });

      broadcast({
        type: 'inventory.updated',
        payload: { organizationId: existing.organizationId, unitId: existing.id },
      });

      return updated;
    }
  );

  typed.get(
    '/api/v1/inventory/movements',
    {
      preHandler: [requireAuth()],
      schema: {
        tags: ['Inventory'],
        summary: 'List immutable inventory movement audit trail',
        querystring: z.object({ unitId: z.string().optional() }),
        response: {
          200: z.object({ items: z.array(InventoryMovementDtoSchema) }),
          503: ApiErrorResponseSchema,
        },
      },
    },
    async (request, reply) => {
      if (!requireDb(dbConnection, reply)) return;
      const filter: Record<string, unknown> = {};
      if (request.user.role !== 'NETWORK_ADMIN') {
        filter.organizationId = request.user.organizationId ?? '__none__';
      }
      if (request.query.unitId) {
        filter.unitId = request.query.unitId;
      }

      const items = await dbConnection.collections.inventoryMovements
        .find(filter)
        .sort({ occurredAt: -1 })
        .limit(200)
        .toArray();

      return { items };
    }
  );

  typed.get(
    '/api/v1/consumption',
    {
      preHandler: [requireAuth()],
      schema: {
        tags: ['Consumption'],
        summary: 'List historical blood consumption records',
        querystring: z.object({ organizationId: z.string().optional() }),
        response: {
          200: z.object({ items: z.array(ConsumptionRecordDtoSchema) }),
          403: ApiErrorResponseSchema,
          503: ApiErrorResponseSchema,
        },
      },
    },
    async (request, reply) => {
      if (!requireDb(dbConnection, reply)) return;
      const reqOrg = request.query.organizationId;
      if (reqOrg && !canAccessOrganization(request.user, reqOrg)) {
        return reply.code(403).send({
          error: { code: 'FORBIDDEN_ORGANIZATION', message: 'Cannot inspect another organization’s consumption.' },
        });
      }

      const filter =
        request.user.role === 'NETWORK_ADMIN'
          ? reqOrg
            ? { organizationId: reqOrg }
            : {}
          : { organizationId: request.user.organizationId ?? '__none__' };

      const items = await dbConnection.collections.consumptionRecords
        .find(filter)
        .sort({ consumedAt: -1 })
        .limit(1000)
        .toArray();

      return { items };
    }
  );

  typed.post(
    '/api/v1/consumption',
    {
      preHandler: [
        requireAuth(),
        requireRoles('NETWORK_ADMIN', 'ORGANIZATION_ADMIN', 'INVENTORY_OPERATOR'),
      ],
      schema: {
        tags: ['Consumption'],
        summary: 'Record blood component consumption',
        body: RecordConsumptionSchema,
        response: {
          201: ConsumptionRecordDtoSchema,
          403: ApiErrorResponseSchema,
          503: ApiErrorResponseSchema,
        },
      },
    },
    async (request, reply) => {
      if (!requireDb(dbConnection, reply)) return;
      if (!canAccessOrganization(request.user, request.body.organizationId)) {
        return reply.code(403).send({
          error: {
            code: 'FORBIDDEN_ORGANIZATION',
            message: 'Cannot record consumption for another organization.',
          },
        });
      }

      const now = new Date().toISOString();
      const doc = {
        id: randomUUID(),
        ...request.body,
        createdAt: now,
      };
      await dbConnection.collections.consumptionRecords.insertOne(doc);

      const org = await dbConnection.collections.organizations.findOne({ id: doc.organizationId });
      let alertCreated = false;
      if (org) {
        for (const horizon of ['24H', '72H', '7D'] as const) {
          const res = await runForecastAndRiskForCombo({
            collections: dbConnection.collections,
            mlServiceUrl: env.ML_SERVICE_URL,
            mlTimeoutMs: env.ML_REQUEST_TIMEOUT_MS,
            organizationId: org.id,
            organizationName: org.name,
            bloodGroup: doc.bloodGroup,
            component: doc.component,
            horizon,
          });
          if (res.alertCreated) alertCreated = true;
        }
      }

      await emitOutboxEvent(dbConnection, {
        eventType: 'blood.consumption.recorded',
        idempotencyKey: `cons:${doc.id}`,
        organizationId: doc.organizationId,
        payload: {
          consumptionId: doc.id,
          bloodGroup: doc.bloodGroup,
          component: doc.component,
          quantityUnits: doc.quantityUnits,
        },
      });

      if (alertCreated) {
        broadcast({
          type: 'alert.created',
          payload: {
            organizationName: org?.name,
            title: `Shortage Threshold Reached (${doc.bloodGroup} ${doc.component})`,
            severity: 'HIGH',
          },
        });
      } else {
        broadcast({
          type: 'consumption.recorded',
          payload: { organizationId: doc.organizationId },
        });
      }

      return reply.code(201).send(doc);
    }
  );

  typed.post(
    '/api/v1/consumption/import',
    {
      preHandler: [
        requireAuth(),
        requireRoles('NETWORK_ADMIN', 'ORGANIZATION_ADMIN', 'INVENTORY_OPERATOR'),
      ],
      schema: {
        tags: ['Consumption'],
        summary: 'Batch import historical blood consumption records',
        body: ImportConsumptionSchema,
        response: {
          201: z.object({ importedCount: z.number().int().nonnegative() }),
          403: ApiErrorResponseSchema,
          503: ApiErrorResponseSchema,
        },
      },
    },
    async (request, reply) => {
      if (!requireDb(dbConnection, reply)) return;

      for (const item of request.body.items) {
        if (!canAccessOrganization(request.user, item.organizationId)) {
          return reply.code(403).send({
            error: {
              code: 'FORBIDDEN_ORGANIZATION',
              message: 'Cannot import consumption records for another organization.',
            },
          });
        }
      }

      const now = new Date().toISOString();
      const docs = request.body.items.map((item) => ({
        id: randomUUID(),
        ...item,
        createdAt: now,
      }));
      await dbConnection.collections.consumptionRecords.insertMany(docs);

      return reply.code(201).send({ importedCount: docs.length });
    }
  );

  typed.post(
    '/api/v1/consumption/simulate-spike',
    {
      preHandler: [
        requireAuth(),
        requireRoles(
          'NETWORK_ADMIN',
          'ORGANIZATION_ADMIN',
          'INVENTORY_OPERATOR',
          'MEDICAL_COORDINATOR'
        ),
      ],
      schema: {
        tags: ['Consumption'],
        summary: 'Simulate a demand spike and re-run forecasting & shortage risk evaluation',
        body: SimulateSpikeSchema,
        response: {
          201: z.object({
            recorded: ConsumptionRecordDtoSchema,
            forecastsGenerated: z.number().int().nonnegative(),
            alertsCreated: z.number().int().nonnegative(),
          }),
          403: ApiErrorResponseSchema,
          404: ApiErrorResponseSchema,
          503: ApiErrorResponseSchema,
        },
      },
    },
    async (request, reply) => {
      if (!requireDb(dbConnection, reply)) return;
      const { organizationId, bloodGroup, component, spikeUnits } = request.body;

      if (!canAccessOrganization(request.user, organizationId)) {
        return reply.code(403).send({
          error: {
            code: 'FORBIDDEN_ORGANIZATION',
            message: 'Cannot simulate spikes for another organization.',
          },
        });
      }

      const org = await dbConnection.collections.organizations.findOne({ id: organizationId });
      if (!org) {
        return reply.code(404).send({
          error: { code: 'ORGANIZATION_NOT_FOUND', message: 'Organization not found.' },
        });
      }

      const now = new Date().toISOString();
      const recorded = {
        id: randomUUID(),
        organizationId,
        bloodGroup,
        component,
        quantityUnits: spikeUnits,
        consumedAt: now,
        dataSource: 'SIMULATED' as const,
        notes: `Simulated emergency demand surge (+${spikeUnits} units)`,
        createdAt: now,
      };
      await dbConnection.collections.consumptionRecords.insertOne(recorded);

      let forecastsGenerated = 0;
      let alertsCreated = 0;
      for (const horizon of ['24H', '72H', '7D'] as const) {
        const res = await runForecastAndRiskForCombo({
          collections: dbConnection.collections,
          mlServiceUrl: env.ML_SERVICE_URL,
          mlTimeoutMs: env.ML_REQUEST_TIMEOUT_MS,
          organizationId,
          organizationName: org.name,
          bloodGroup,
          component,
          horizon,
        });
        forecastsGenerated += 1;
        if (res.alertCreated) alertsCreated += 1;
      }

      if (alertsCreated > 0) {
        broadcast({
          type: 'alert.created',
          payload: {
            organizationId,
            title: `Demand Spike Alert (${spikeUnits}u ${bloodGroup} ${component})`,
            severity: 'CRITICAL',
          },
        });
      } else {
        broadcast({
          type: 'shortage.updated',
          payload: { organizationId, bloodGroup, component },
        });
      }

      return reply.code(201).send({ recorded, forecastsGenerated, alertsCreated });
    }
  );
}
