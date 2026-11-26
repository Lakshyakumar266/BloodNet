import type { DatabaseConnection } from '@bloodnet/database';
import type { Organization, UserRole } from '@bloodnet/types';
import type { AssistantActor } from './tool-definitions.js';

export function orgScopeFilter(user: AssistantActor): Record<string, unknown> {
  return user.role === 'NETWORK_ADMIN'
    ? {}
    : { organizationId: user.organizationId ?? '__none__' };
}

export function hasRole(user: AssistantActor, ...roles: UserRole[]): boolean {
  return roles.includes(user.role);
}

export async function loadOrgNameMap(dbConnection: DatabaseConnection): Promise<Map<string, string>> {
  const orgs = await dbConnection.collections.organizations
    .find({}, { projection: { id: 1, name: 1 } })
    .toArray();
  return new Map(orgs.map((o) => [o.id, o.name]));
}

export async function resolveOrganization(
  dbConnection: DatabaseConnection,
  user: AssistantActor,
  query?: string
): Promise<Organization | null> {
  const orgs = await dbConnection.collections.organizations.find({}).toArray();
  if (!query || !query.trim()) {
    if (user.organizationId) {
      return orgs.find((o) => o.id === user.organizationId) ?? null;
    }
    return null;
  }
  const q = query.trim().toLowerCase();
  return (
    orgs.find((o) => o.id.toLowerCase() === q) ??
    orgs.find((o) => o.name.toLowerCase() === q) ??
    orgs.find(
      (o) =>
        o.name.toLowerCase().includes(q) ||
        o.city.toLowerCase().includes(q) ||
        o.state.toLowerCase().includes(q)
    ) ??
    null
  );
}
