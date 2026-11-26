import type { UserRole } from '@bloodnet/types';
import type { FastifyReply, FastifyRequest } from 'fastify';
import { randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';

export interface AuthPrincipal {
  userId: string;
  email: string;
  role: UserRole;
  organizationId: string | null;
}

declare module '@fastify/jwt' {
  interface FastifyJWT {
    payload: AuthPrincipal;
    user: AuthPrincipal;
  }
}

export function hashPassword(password: string): string {
  const salt = randomBytes(16).toString('hex');
  const derived = scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, expectedHex] = parts;
  if (!salt || !expectedHex) return false;

  const actualBuf = scryptSync(password, salt, 64);
  const expectedBuf = Buffer.from(expectedHex, 'hex');
  if (actualBuf.length !== expectedBuf.length) return false;
  return timingSafeEqual(actualBuf, expectedBuf);
}

export function requireAuth() {
  return async (request: FastifyRequest, reply: FastifyReply) => {
    try {
      await request.jwtVerify();
    } catch {
      return reply.code(401).send({
        error: {
          code: 'UNAUTHORIZED',
          message: 'Valid authentication token is required.',
        },
      });
    }
  };
}

export function requireRoles(...allowedRoles: readonly UserRole[]) {
  return async (request: FastifyRequest, reply: FastifyReply) => {
    if (!request.user) {
      return reply.code(401).send({
        error: {
          code: 'UNAUTHORIZED',
          message: 'Authentication required.',
        },
      });
    }
    if (!allowedRoles.includes(request.user.role)) {
      return reply.code(403).send({
        error: {
          code: 'FORBIDDEN',
          message: 'Insufficient role permissions for this operation.',
        },
      });
    }
  };
}

export function canAccessOrganization(
  principal: AuthPrincipal,
  targetOrganizationId: string
): boolean {
  if (principal.role === 'NETWORK_ADMIN') {
    return true;
  }
  return principal.organizationId === targetOrganizationId;
}
