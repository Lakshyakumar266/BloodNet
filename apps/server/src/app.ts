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
import { registerStaticWebRoutes, resolveStaticWebDir } from './static-web.js';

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

  const corsOrigins = env.CORS_ORIGIN.split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);

  await app.register(fastifyCors, {
    origin: corsOrigins.includes('*')
      ? true
      : corsOrigins.length === 1
        ? corsOrigins[0]
        : corsOrigins,
    methods: ['GET', 'POST', 'PATCH', 'PUT', 'DELETE', 'OPTIONS'],
  });

  app.addHook('onSend', async (request, reply, payload) => {
    reply.header('X-Content-Type-Options', 'nosniff');
    reply.header('X-Frame-Options', 'DENY');
    reply.header('Referrer-Policy', 'strict-origin-when-cross-origin');
    reply.header('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
    reply.header('X-DNS-Prefetch-Control', 'off');
    reply.header('Cross-Origin-Opener-Policy', 'same-origin');

    const pathname = (request.raw.url ?? '').split('?')[0] ?? '';
    if (!pathname.startsWith('/docs')) {
      reply.header(
        'Content-Security-Policy',
        "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com data:; img-src 'self' data: blob:; connect-src 'self' ws: wss: http: https:; frame-ancestors 'none'; object-src 'none'; base-uri 'self'"
      );
    }
    if (env.NODE_ENV === 'production') {
      reply.header('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
    }
    return payload;
  });

  app.setErrorHandler((error, _request, reply) => {
    const statusCode =
      typeof (error as { statusCode?: number }).statusCode === 'number'
        ? (error as { statusCode: number }).statusCode
        : 500;
    if (statusCode >= 500) {
      app.log.error(error);
      return reply.code(statusCode).send({
        error: {
          code: 'INTERNAL_SERVER_ERROR',
          message: 'An unexpected server error occurred.',
        },
      });
    }
    return reply.code(statusCode).send({
      error: {
        code: (error as { code?: string }).code ?? 'REQUEST_ERROR',
        message: error instanceof Error ? error.message : 'Request failed.',
      },
    });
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

  if (env.SERVE_STATIC_WEB) {
    registerStaticWebRoutes(app, resolveStaticWebDir(env.STATIC_WEB_DIR));
  }

  return app;
}
