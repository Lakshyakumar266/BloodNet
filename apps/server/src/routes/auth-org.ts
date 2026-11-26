import {
  ApiErrorResponseSchema,
  AuthTokenResponseSchema,
  OrganizationDtoSchema,
  UserSummaryDtoSchema,
} from '@bloodnet/contracts';
import type { DatabaseConnection } from '@bloodnet/database';
import {
  CreateOrganizationSchema,
  CreateUserSchema,
  LoginRequestSchema,
  UpdateOrganizationSchema,
  UpdateUserSchema,
} from '@bloodnet/validators';
import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import {
  canAccessOrganization,
  hashPassword,
  requireAuth,
  requireRoles,
  verifyPassword,
} from '../auth.js';
import { requireDb, writeAuditLog } from './helpers.js';
import { createRateLimiter } from '../rate-limit.js';

export function registerAuthAndOrgRoutes(
  app: FastifyInstance,
  dbConnection: DatabaseConnection | null
): void {
  const typed = app.withTypeProvider<ZodTypeProvider>();
  const loginRateLimiter = createRateLimiter({
    keyPrefix: 'auth-login',
    windowMs: 60_000,
    maxRequests: 20,
  });

  typed.post(
    '/api/v1/auth/login',
    {
      preHandler: [loginRateLimiter],
      schema: {
        tags: ['Auth'],
        summary: 'Authenticate user and issue JWT',
        body: LoginRequestSchema,
        response: {
          200: AuthTokenResponseSchema,
          401: ApiErrorResponseSchema,
          403: ApiErrorResponseSchema,
          503: ApiErrorResponseSchema,
        },
      },
    },
    async (request, reply) => {
      if (!requireDb(dbConnection, reply)) return;

      const user = await dbConnection.collections.users.findOne({
        email: request.body.email.toLowerCase(),
      });

      if (!user || !verifyPassword(request.body.password, user.passwordHash)) {
        return reply.code(401).send({
          error: {
            code: 'INVALID_CREDENTIALS',
            message: 'Invalid email or password.',
          },
        });
      }

      if (!user.isActive) {
        return reply.code(403).send({
          error: {
            code: 'ACCOUNT_DISABLED',
            message: 'User account is disabled.',
          },
        });
      }

      const accessToken = app.jwt.sign(
        {
          userId: user.id,
          email: user.email,
          role: user.role,
          organizationId: user.organizationId,
        },
        { expiresIn: '12h' }
      );

      await writeAuditLog(dbConnection, {
        actorUserId: user.id,
        actorRole: user.role,
        organizationId: user.organizationId,
        action: 'USER_LOGIN',
        resourceType: 'User',
        resourceId: user.id,
      });

      return {
        accessToken,
        tokenType: 'Bearer' as const,
        expiresInSeconds: 43200,
        user: {
          id: user.id,
          email: user.email,
          fullName: user.fullName,
          role: user.role,
          organizationId: user.organizationId,
          isActive: user.isActive,
        },
      };
    }
  );

  typed.get(
    '/api/v1/auth/me',
    {
      preHandler: [requireAuth()],
      schema: {
        tags: ['Auth'],
        summary: 'Get authenticated user profile',
        response: {
          200: UserSummaryDtoSchema,
          401: ApiErrorResponseSchema,
          404: ApiErrorResponseSchema,
          503: ApiErrorResponseSchema,
        },
      },
    },
    async (request, reply) => {
      if (!requireDb(dbConnection, reply)) return;
      const user = await dbConnection.collections.users.findOne({ id: request.user.userId });
      if (!user) {
        return reply.code(404).send({
          error: { code: 'USER_NOT_FOUND', message: 'User record not found.' },
        });
      }
      return {
        id: user.id,
        email: user.email,
        fullName: user.fullName,
        role: user.role,
        organizationId: user.organizationId,
        isActive: user.isActive,
      };
    }
  );

  typed.post(
    '/api/v1/auth/logout',
    {
      preHandler: [requireAuth()],
      schema: {
        tags: ['Auth'],
        summary: 'Record user logout in audit trail',
        response: {
          200: z.object({ status: z.string() }),
          503: ApiErrorResponseSchema,
        },
      },
    },
    async (request, reply) => {
      if (!requireDb(dbConnection, reply)) return;
      await writeAuditLog(dbConnection, {
        actorUserId: request.user.userId,
        actorRole: request.user.role,
        organizationId: request.user.organizationId,
        action: 'USER_LOGOUT',
        resourceType: 'User',
        resourceId: request.user.userId,
      });
      return { status: 'logged_out' };
    }
  );

  typed.get(
    '/api/v1/organizations',
    {
      preHandler: [requireAuth()],
      schema: {
        tags: ['Organizations'],
        summary: 'List participating organizations',
        response: {
          200: z.object({ items: z.array(OrganizationDtoSchema) }),
          401: ApiErrorResponseSchema,
          503: ApiErrorResponseSchema,
        },
      },
    },
    async (_request, reply) => {
      if (!requireDb(dbConnection, reply)) return;
      // Directory view shows active participating facilities for coordination & map;
      // sensitive unit inventory remains strictly organization-isolated on inventory endpoints.
      const items = await dbConnection.collections.organizations
        .find({})
        .sort({ name: 1 })
        .toArray();
      return { items };
    }
  );

  typed.post(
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
      if (!requireDb(dbConnection, reply)) return;

      const now = new Date().toISOString();
      const org = {
        id: randomUUID(),
        ...request.body,
        isActive: true,
        createdAt: now,
        updatedAt: now,
      };

      await dbConnection.collections.organizations.insertOne(org);
      await writeAuditLog(dbConnection, {
        actorUserId: request.user.userId,
        actorRole: request.user.role,
        organizationId: org.id,
        action: 'ORGANIZATION_CREATED',
        resourceType: 'Organization',
        resourceId: org.id,
        metadata: { name: org.name, type: org.type, isSimulated: org.isSimulated },
      });

      return reply.code(201).send(org);
    }
  );

  typed.patch(
    '/api/v1/organizations/:id',
    {
      preHandler: [requireAuth(), requireRoles('NETWORK_ADMIN', 'ORGANIZATION_ADMIN')],
      schema: {
        tags: ['Organizations'],
        summary: 'Update or enable/disable an organization',
        params: z.object({ id: z.string().min(1) }),
        body: UpdateOrganizationSchema,
        response: {
          200: OrganizationDtoSchema,
          403: ApiErrorResponseSchema,
          404: ApiErrorResponseSchema,
          503: ApiErrorResponseSchema,
        },
      },
    },
    async (request, reply) => {
      if (!requireDb(dbConnection, reply)) return;
      const { id } = request.params;

      if (!canAccessOrganization(request.user, id)) {
        return reply.code(403).send({
          error: {
            code: 'FORBIDDEN_ORGANIZATION',
            message: 'You may only update your own organization.',
          },
        });
      }

      if (request.body.isActive !== undefined && request.user.role !== 'NETWORK_ADMIN') {
        return reply.code(403).send({
          error: {
            code: 'FORBIDDEN',
            message: 'Only Network Administrators can enable or disable organizations.',
          },
        });
      }

      const updated = await dbConnection.collections.organizations.findOneAndUpdate(
        { id },
        { $set: { ...request.body, updatedAt: new Date().toISOString() } },
        { returnDocument: 'after' }
      );

      if (!updated) {
        return reply.code(404).send({
          error: { code: 'ORGANIZATION_NOT_FOUND', message: 'Organization not found.' },
        });
      }

      await writeAuditLog(dbConnection, {
        actorUserId: request.user.userId,
        actorRole: request.user.role,
        organizationId: id,
        action: 'ORGANIZATION_UPDATED',
        resourceType: 'Organization',
        resourceId: id,
        metadata: request.body,
      });

      return updated;
    }
  );

  typed.get(
    '/api/v1/users',
    {
      preHandler: [requireAuth(), requireRoles('NETWORK_ADMIN', 'ORGANIZATION_ADMIN')],
      schema: {
        tags: ['Users'],
        summary: 'List users accessible to the administrator',
        response: {
          200: z.object({ items: z.array(UserSummaryDtoSchema) }),
          503: ApiErrorResponseSchema,
        },
      },
    },
    async (request, reply) => {
      if (!requireDb(dbConnection, reply)) return;
      const filter =
        request.user.role === 'NETWORK_ADMIN'
          ? {}
          : { organizationId: request.user.organizationId ?? '__none__' };

      const users = await dbConnection.collections.users
        .find(filter, { projection: { passwordHash: 0 } })
        .sort({ fullName: 1 })
        .limit(200)
        .toArray();
      return {
        items: users.map((u) => ({
          id: u.id,
          email: u.email,
          fullName: u.fullName,
          role: u.role,
          organizationId: u.organizationId,
          isActive: u.isActive,
        })),
      };
    }
  );

  typed.post(
    '/api/v1/users',
    {
      preHandler: [requireAuth(), requireRoles('NETWORK_ADMIN', 'ORGANIZATION_ADMIN')],
      schema: {
        tags: ['Users'],
        summary: 'Create an organization or network user',
        body: CreateUserSchema,
        response: {
          201: UserSummaryDtoSchema,
          403: ApiErrorResponseSchema,
          409: ApiErrorResponseSchema,
          503: ApiErrorResponseSchema,
        },
      },
    },
    async (request, reply) => {
      if (!requireDb(dbConnection, reply)) return;
      const payload = request.body;

      if (request.user.role !== 'NETWORK_ADMIN') {
        if (
          payload.role === 'NETWORK_ADMIN' ||
          payload.organizationId !== request.user.organizationId
        ) {
          return reply.code(403).send({
            error: {
              code: 'FORBIDDEN',
              message: 'Organization administrators may only create users within their own organization.',
            },
          });
        }
      }

      const existing = await dbConnection.collections.users.findOne({
        email: payload.email.toLowerCase(),
      });
      if (existing) {
        return reply.code(409).send({
          error: { code: 'DUPLICATE_EMAIL', message: 'A user with this email already exists.' },
        });
      }

      const now = new Date().toISOString();
      const userDoc = {
        id: randomUUID(),
        email: payload.email.toLowerCase(),
        fullName: payload.fullName,
        role: payload.role,
        organizationId: payload.organizationId,
        isActive: true,
        passwordHash: hashPassword(payload.password),
        createdAt: now,
        updatedAt: now,
      };

      await dbConnection.collections.users.insertOne(userDoc);
      await writeAuditLog(dbConnection, {
        actorUserId: request.user.userId,
        actorRole: request.user.role,
        organizationId: userDoc.organizationId,
        action: 'USER_CREATED',
        resourceType: 'User',
        resourceId: userDoc.id,
        metadata: { email: userDoc.email, role: userDoc.role },
      });

      return reply.code(201).send({
        id: userDoc.id,
        email: userDoc.email,
        fullName: userDoc.fullName,
        role: userDoc.role,
        organizationId: userDoc.organizationId,
        isActive: userDoc.isActive,
      });
    }
  );

  typed.patch(
    '/api/v1/users/:id',
    {
      preHandler: [requireAuth(), requireRoles('NETWORK_ADMIN', 'ORGANIZATION_ADMIN')],
      schema: {
        tags: ['Users'],
        summary: 'Update user role or active status',
        params: z.object({ id: z.string().min(1) }),
        body: UpdateUserSchema,
        response: {
          200: UserSummaryDtoSchema,
          403: ApiErrorResponseSchema,
          404: ApiErrorResponseSchema,
          503: ApiErrorResponseSchema,
        },
      },
    },
    async (request, reply) => {
      if (!requireDb(dbConnection, reply)) return;
      const target = await dbConnection.collections.users.findOne({ id: request.params.id });
      if (!target) {
        return reply.code(404).send({
          error: { code: 'USER_NOT_FOUND', message: 'User not found.' },
        });
      }
      if (
        request.user.role !== 'NETWORK_ADMIN' &&
        target.organizationId !== request.user.organizationId
      ) {
        return reply.code(403).send({
          error: { code: 'FORBIDDEN', message: 'Cannot modify users outside your organization.' },
        });
      }

      const updated = await dbConnection.collections.users.findOneAndUpdate(
        { id: target.id },
        { $set: { ...request.body, updatedAt: new Date().toISOString() } },
        { returnDocument: 'after' }
      );
      if (!updated) {
        return reply.code(404).send({
          error: { code: 'USER_NOT_FOUND', message: 'User not found.' },
        });
      }

      return {
        id: updated.id,
        email: updated.email,
        fullName: updated.fullName,
        role: updated.role,
        organizationId: updated.organizationId,
        isActive: updated.isActive,
      };
    }
  );
}
