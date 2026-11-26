import type { UserRole } from '@bloodnet/types';
import type { FastifyReply, FastifyRequest } from 'fastify';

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
