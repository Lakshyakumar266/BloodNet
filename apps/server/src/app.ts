import type { ServerEnv } from '@bloodnet/config';
import {
  ApiErrorResponseSchema,
  HealthCheckResponseSchema,
  OrganizationDtoSchema,
  ShortageRiskDtoSchema,
} from '@bloodnet/contracts';
import { type DatabaseConnection, pingDatabase } from '@bloodnet/database';
import {
  CreateOrganizationSchema,
  RegisterBloodUnitSchema,
  validateUnitExpiryWindow,
} from '@bloodnet/validators';
import fastifyCors from '@fastify/cors';
import fastifyJwt from '@fastify/jwt';
import fastifySwagger from '@fastify/swagger';
import fastifySwaggerUi from '@fastify/swagger-ui';
import Fastify, { type FastifyInstance } from 'fastify';
import {
  createJsonSchemaTransform,
  serializerCompiler,
  validatorCompiler,
  type ZodTypeProvider,
} from 'fastify-type-provider-zod';
import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { canAccessOrganization, requireAuth, requireRoles } from './auth.js';

export interface BuildAppOptions {
  env: ServerEnv;
  dbConnection?: DatabaseConnection | null;
}

export async function buildApp(options: BuildAppOptions): Promise<FastifyInstance> {
  const { env, dbConnection = null } = options;

  const app = Fastify({
    logger: env.NODE_ENV !== 'test',
  });

  app.setValidatorCompiler(validatorCompiler);
  app.setSerializerCompiler(serializerCompiler);

  await app.register(fastifyCors, {
    origin: env.CORS_ORIGIN,
  });

  await app.register(fastifyJwt, {
    secret: env.JWT_SECRET,
  });

  await app.register(fastifySwagger, {
    openapi: {
      info: {
        title: 'BloodNet Management API',
        description:
          'Predictive Emergency Blood Shortage Network operational management API.',
        version: '0.1.0',
      },
      components: {
        securitySchemes: {
          bearerAuth: {
            type: 'http',
            scheme: 'bearer',
            bearerFormat: 'JWT',
          },
        },
      },
    },
    transform: createJsonSchemaTransform(),
  });

  await app.register(fastifySwaggerUi, {
    routePrefix: '/docs',
  });

  const typedApp = app.withTypeProvider<ZodTypeProvider>();

  typedApp.get(
    '/health',
    {
      schema: {
        tags: ['System'],
        summary: 'Service health check',
        response: {
          200: HealthCheckResponseSchema,
        },
      },
    },
    async () => {
      let mongoStatus: 'connected' | 'disconnected' | 'not_configured' = 'not_configured';
      if (dbConnection) {
        const ok = await pingDatabase(dbConnection.db);
        mongoStatus = ok ? 'connected' : 'disconnected';
      }

      return {
        status: mongoStatus === 'disconnected' ? ('degraded' as const) : ('ok' as const),
        service: 'bloodnet-server',
        version: '0.1.0',
        timestamp: new Date().toISOString(),
        dependencies: {
          mongodb: mongoStatus,
        },
      };
    }
  );

  typedApp.get(
    '/api/v1/organizations',
    {
      preHandler: [requireAuth()],
      schema: {
        tags: ['Organizations'],
        summary: 'List participating organizations accessible to the user',
        response: {
          200: z.object({
            items: z.array(OrganizationDtoSchema),
          }),
          401: ApiErrorResponseSchema,
          503: ApiErrorResponseSchema,
        },
      },
    },
    async (request, reply) => {
      if (!dbConnection) {
        return reply.code(503).send({
          error: {
            code: 'DATABASE_UNAVAILABLE',
            message: 'Database connection is not initialized.',
          },
        });
      }

      const filter =
        request.user.role === 'NETWORK_ADMIN'
          ? {}
          : { id: request.user.organizationId ?? '__none__' };

      const items = await dbConnection.collections.organizations.find(filter).toArray();
      return { items };
    }
  );

  typedApp.post(
    '/api/v1/organizations',
    {
      preHandler: [requireAuth(), requireRoles('NETWORK_ADMIN')],
      schema: {
        tags: ['Organizations'],
        summary: 'Create a participating hospital or blood bank',
        body: CreateOrganizationSchema,
        response: {
          201: OrganizationDtoSchema,
          401: ApiErrorResponseSchema,
          403: ApiErrorResponseSchema,
          503: ApiErrorResponseSchema,
        },
      },
    },
    async (request, reply) => {
      if (!dbConnection) {
        return reply.code(503).send({
          error: {
            code: 'DATABASE_UNAVAILABLE',
            message: 'Database connection is not initialized.',
          },
        });
      }

      const now = new Date().toISOString();
      const org = {
        id: randomUUID(),
        ...request.body,
        isActive: true,
        createdAt: now,
        updatedAt: now,
      };

      await dbConnection.collections.organizations.insertOne(org);
      await dbConnection.collections.auditLogs.insertOne({
        id: randomUUID(),
        actorUserId: request.user.userId,
        actorRole: request.user.role,
        organizationId: org.id,
        action: 'ORGANIZATION_CREATED',
        resourceType: 'Organization',
        resourceId: org.id,
        metadata: { name: org.name, type: org.type, isSimulated: org.isSimulated },
        occurredAt: now,
      });

      return reply.code(201).send(org);
    }
  );

  typedApp.post(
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
          201: z.object({ id: z.string(), unitCode: z.string(), status: z.string() }),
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

      if (!dbConnection) {
        return reply.code(503).send({
          error: {
            code: 'DATABASE_UNAVAILABLE',
            message: 'Database connection is not initialized.',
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
      const initialStatus = payload.screeningStatus === 'REACTIVE' ? 'QUARANTINED' : 'AVAILABLE';

      await dbConnection.collections.bloodUnits.insertOne({
        id: unitId,
        ...payload,
        status: initialStatus,
        reservedForRequestId: null,
        createdAt: now,
        updatedAt: now,
      });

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

      await dbConnection.collections.events.insertOne({
        id: randomUUID(),
        eventType: 'blood.unit.registered',
        idempotencyKey: `unit-reg:${unitId}`,
        organizationId: payload.organizationId,
        payload: {
          unitId,
          bloodGroup: payload.bloodGroup,
          component: payload.component,
          status: initialStatus,
        },
        status: 'PENDING',
        attempts: 0,
        lastError: null,
        occurredAt: now,
        processedAt: null,
      });

      return reply.code(201).send({
        id: unitId,
        unitCode: payload.unitCode,
        status: initialStatus,
      });
    }
  );

  typedApp.get(
    '/api/v1/shortage-risks',
    {
      preHandler: [requireAuth()],
      schema: {
        tags: ['Intelligence'],
        summary: 'List persisted shortage risk assessments',
        response: {
          200: z.object({
            items: z.array(ShortageRiskDtoSchema),
          }),
          503: ApiErrorResponseSchema,
        },
      },
    },
    async (request, reply) => {
      if (!dbConnection) {
        return reply.code(503).send({
          error: {
            code: 'DATABASE_UNAVAILABLE',
            message: 'Database connection is not initialized.',
          },
        });
      }

      const filter =
        request.user.role === 'NETWORK_ADMIN'
          ? {}
          : { organizationId: request.user.organizationId ?? '__none__' };

      const items = await dbConnection.collections.shortageRisks
        .find(filter)
        .sort({ calculatedAt: -1 })
        .limit(100)
        .toArray();
      return { items };
    }
  );

  return app;
}
