import type { ServerEnv } from '@bloodnet/config';
import { HealthCheckResponseSchema } from '@bloodnet/contracts';
import { type DatabaseConnection, pingDatabase } from '@bloodnet/database';
import fastifyCors from '@fastify/cors';
import fastifyJwt from '@fastify/jwt';
import fastifySwagger from '@fastify/swagger';
import fastifySwaggerUi from '@fastify/swagger-ui';
import fastifyWebsocket from '@fastify/websocket';
import Fastify, { type FastifyInstance } from 'fastify';
import {
  jsonSchemaTransform,
  serializerCompiler,
  validatorCompiler,
  type ZodTypeProvider,
} from 'fastify-type-provider-zod';
import { registerAuthAndOrgRoutes } from './routes/auth-org.js';
import { registerCoordinationRoutes } from './routes/coordination.js';
import type { WsBroadcaster } from './routes/helpers.js';
import { registerIntelligenceRoutes } from './routes/intelligence.js';
import { registerInventoryAndConsumptionRoutes } from './routes/inventory-consumption.js';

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
    methods: ['GET', 'POST', 'PATCH', 'PUT', 'DELETE', 'OPTIONS'],
  });

  await app.register(fastifyJwt, {
    secret: env.JWT_SECRET,
  });

  await app.register(fastifyWebsocket);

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
    transform: jsonSchemaTransform,
  });

  await app.register(fastifySwaggerUi, {
    routePrefix: '/docs',
  });

  const wsClients = new Set<{ readyState: number; send: (data: string) => void }>();
  const broadcast: WsBroadcaster = (event) => {
    const serialized = JSON.stringify({ ...event, timestamp: new Date().toISOString() });
    for (const socket of wsClients) {
      if (socket.readyState === 1) {
        socket.send(serialized);
      }
    }
  };

  app.get('/ws', { websocket: true }, (socket) => {
    wsClients.add(socket);
    socket.send(JSON.stringify({ type: 'connected', timestamp: new Date().toISOString() }));
    socket.on('close', () => {
      wsClients.delete(socket);
    });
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

  registerAuthAndOrgRoutes(app, dbConnection);
  registerInventoryAndConsumptionRoutes(app, dbConnection, env, broadcast);
  registerCoordinationRoutes(app, dbConnection, broadcast);
  registerIntelligenceRoutes(app, dbConnection, env, broadcast);

  return app;
}
