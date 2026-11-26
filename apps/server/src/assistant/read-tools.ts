import type { LlmToolExecutionResult } from '@bloodnet/llm';
import {
  BLOOD_GROUPS,
  COMPONENT_STORAGE_STANDARDS,
  INDIA_BLOOD_GROUP_DISTRIBUTION,
  isUnitEligibleForSupply,
} from '@bloodnet/types';
import { canAccessOrganization } from '../auth.js';
import { loadOrgNameMap, orgScopeFilter, resolveOrganization } from './helpers.js';
import type { AssistantToolContext } from './tool-definitions.js';

export async function executeReadTool(
  ctx: AssistantToolContext,
  name: string,
  args: Record<string, unknown>,
  now: Date
): Promise<LlmToolExecutionResult | null> {
  const { dbConnection, user } = ctx;
  const nowIso = now.toISOString();

  if (name === 'get_network_overview') {
    const scope = orgScopeFilter(user);
    const soonIso = new Date(now.getTime() + 72 * 60 * 60 * 1000).toISOString();
    const eligibleFilter = {
      ...scope,
      status: 'AVAILABLE' as const,
      screeningStatus: 'CLEARED' as const,
      reservedForRequestId: null,
      expiresAt: { $gt: nowIso },
    };

    const [
      activeFacilities,
      totalTrackedUnits,
      readyUnits,
      expiringWithin72h,
      groupCounts,
      criticalRisks,
      highRisks,
      unreadActiveAlerts,
      openRequests,
      activeTransfers,
    ] = await Promise.all([
      dbConnection.collections.organizations.countDocuments({ isActive: true }),
      dbConnection.collections.bloodUnits.countDocuments(scope),
      dbConnection.collections.bloodUnits.countDocuments(eligibleFilter),
      dbConnection.collections.bloodUnits.countDocuments({
        ...eligibleFilter,
        expiresAt: { $gt: nowIso, $lte: soonIso },
      }),
      dbConnection.collections.bloodUnits
        .aggregate<{ _id: string; count: number }>([
          { $match: eligibleFilter },
          { $group: { _id: '$bloodGroup', count: { $sum: 1 } } },
        ])
        .toArray(),
      dbConnection.collections.shortageRisks.countDocuments({ ...scope, riskLevel: 'CRITICAL' }),
      dbConnection.collections.shortageRisks.countDocuments({ ...scope, riskLevel: 'HIGH' }),
      dbConnection.collections.alerts.countDocuments({ ...scope, isRead: false, isResolved: false }),
      dbConnection.collections.bloodRequests.countDocuments(
        user.role === 'NETWORK_ADMIN'
          ? { status: { $in: ['PENDING', 'UNDER_REVIEW', 'MATCHED', 'APPROVED'] } }
          : {
              requestingOrganizationId: user.organizationId ?? '__none__',
              status: { $in: ['PENDING', 'UNDER_REVIEW', 'MATCHED', 'APPROVED'] },
            }
      ),
      dbConnection.collections.recommendations.countDocuments(
        user.role === 'NETWORK_ADMIN'
          ? { transferStatus: { $in: ['PROPOSED', 'AWAITING_APPROVAL', 'APPROVED', 'IN_TRANSIT'] } }
          : {
              $or: [
                { destinationOrganizationId: user.organizationId ?? '__none__' },
                { sourceOrganizationId: user.organizationId ?? '__none__' },
              ],
              transferStatus: { $in: ['PROPOSED', 'AWAITING_APPROVAL', 'APPROVED', 'IN_TRANSIT'] },
            }
      ),
    ]);

    const groupMap = new Map(groupCounts.map((g) => [g._id, g.count]));
    const byGroup = Object.fromEntries(BLOOD_GROUPS.map((g) => [g, groupMap.get(g) ?? 0]));

    return {
      summary: `Checked live overview (${readyUnits} ready units across ${activeFacilities} hubs)`,
      output: {
        activeFacilities,
        readyUnits,
        totalTrackedUnits,
        expiringWithin72h,
        criticalRisks,
        highRisks,
        unreadActiveAlerts,
        openRequests,
        activeTransfers,
        readyByBloodGroup: byGroup,
      },
    };
  }

  if (name === 'list_hospitals') {
    const search = typeof args.search === 'string' ? args.search.trim().toLowerCase() : '';
    const onlyActive = args.onlyActive !== false;
    const all = await dbConnection.collections.organizations
      .find(onlyActive ? { isActive: true } : {})
      .toArray();
    const filtered = search
      ? all.filter(
          (o) =>
            o.name.toLowerCase().includes(search) ||
            o.city.toLowerCase().includes(search) ||
            o.state.toLowerCase().includes(search) ||
            o.id.toLowerCase().includes(search)
        )
      : all;

    return {
      summary: `Listed ${filtered.length} hospitals & blood banks`,
      output: {
        count: filtered.length,
        facilities: filtered.map((o) => ({
          id: o.id,
          name: o.name,
          type: o.type,
          city: o.city,
          state: o.state,
          contactEmail: o.contactEmail,
          contactPhone: o.contactPhone,
          isActive: o.isActive,
        })),
      },
    };
  }

  if (name === 'query_blood_inventory') {
    const orgQuery = typeof args.organizationQuery === 'string' ? args.organizationQuery : undefined;
    const matchedOrg = orgQuery ? await resolveOrganization(dbConnection, user, orgQuery) : null;
    if (orgQuery && !matchedOrg) {
      return {
        summary: `No facility matched "${orgQuery}"`,
        output: { count: 0, message: `No hospital or blood bank matched "${orgQuery}".` },
      };
    }
    if (matchedOrg && !canAccessOrganization(user, matchedOrg.id)) {
      return {
        summary: 'Organization scope restricted',
        output: { error: `Access denied for ${matchedOrg.name}.` },
      };
    }

    const query: Record<string, unknown> =
      user.role === 'NETWORK_ADMIN'
        ? matchedOrg
          ? { organizationId: matchedOrg.id }
          : {}
        : { organizationId: user.organizationId ?? '__none__' };

    if (typeof args.bloodGroup === 'string') query.bloodGroup = args.bloodGroup;
    if (typeof args.component === 'string') query.component = args.component;
    if (typeof args.status === 'string') query.status = args.status;

    const expHours = typeof args.expiringWithinHours === 'number' ? args.expiringWithinHours : null;
    if (expHours !== null) {
      const cutoffIso = new Date(now.getTime() + expHours * 3600 * 1000).toISOString();
      query.status = 'AVAILABLE';
      query.screeningStatus = 'CLEARED';
      query.reservedForRequestId = null;
      query.expiresAt = { $gt: nowIso, $lte: cutoffIso };
    }

    const [orgMap, filtered] = await Promise.all([
      loadOrgNameMap(dbConnection),
      dbConnection.collections.bloodUnits.find(query).sort({ expiresAt: 1 }).limit(200).toArray(),
    ]);

    const byFacility: Record<string, number> = {};
    for (const u of filtered) {
      const facility = orgMap.get(u.organizationId) ?? u.organizationId;
      byFacility[facility] = (byFacility[facility] ?? 0) + 1;
    }

    return {
      summary: `Queried inventory (${filtered.length} matching units)`,
      output: {
        totalMatching: filtered.length,
        readyCount: filtered.filter((u) => isUnitEligibleForSupply(u, now)).length,
        byFacility,
        sampleUnits: filtered.slice(0, 20).map((u) => ({
          id: u.id,
          unitCode: u.unitCode,
          hospital: orgMap.get(u.organizationId) ?? u.organizationId,
          bloodGroup: u.bloodGroup,
          component: u.component,
          status: u.status,
          screeningStatus: u.screeningStatus,
          expiresAt: u.expiresAt.slice(0, 10),
          storageLocation: u.storageLocation,
        })),
      },
    };
  }

  if (name === 'list_shortage_risks') {
    const orgQuery = typeof args.organizationQuery === 'string' ? args.organizationQuery : undefined;
    const matchedOrg = orgQuery ? await resolveOrganization(dbConnection, user, orgQuery) : null;
    const query: Record<string, unknown> =
      user.role === 'NETWORK_ADMIN'
        ? matchedOrg
          ? { organizationId: matchedOrg.id }
          : {}
        : { organizationId: user.organizationId ?? '__none__' };
    if (typeof args.riskLevel === 'string') query.riskLevel = args.riskLevel;
    if (typeof args.bloodGroup === 'string') query.bloodGroup = args.bloodGroup;

    const [orgMap, risks] = await Promise.all([
      loadOrgNameMap(dbConnection),
      dbConnection.collections.shortageRisks
        .find(query)
        .sort({ netBalanceUnits: 1 })
        .limit(40)
        .toArray(),
    ]);

    return {
      summary: `Checked ${risks.length} shortage risk assessments`,
      output: {
        count: risks.length,
        risks: risks.map((r) => ({
          hospital: orgMap.get(r.organizationId) ?? r.organizationId,
          bloodGroup: r.bloodGroup,
          component: r.component,
          horizon: r.horizon,
          riskLevel: r.riskLevel,
          eligibleSupplyUnits: r.eligibleSupplyUnits,
          projectedDemandUnits: r.projectedDemandUnits,
          netBalanceUnits: r.netBalanceUnits,
          summary: r.explanationSummary,
        })),
      },
    };
  }

  if (name === 'list_alerts') {
    const onlyActive = args.onlyActive !== false;
    const orgQuery = typeof args.organizationQuery === 'string' ? args.organizationQuery : undefined;
    const matchedOrg = orgQuery ? await resolveOrganization(dbConnection, user, orgQuery) : null;
    const query: Record<string, unknown> =
      user.role === 'NETWORK_ADMIN'
        ? matchedOrg
          ? { organizationId: matchedOrg.id }
          : {}
        : { organizationId: user.organizationId ?? '__none__' };
    if (onlyActive) query.isResolved = false;
    if (typeof args.severity === 'string') query.severity = args.severity;

    const [orgMap, alerts] = await Promise.all([
      loadOrgNameMap(dbConnection),
      dbConnection.collections.alerts.find(query).sort({ createdAt: -1 }).limit(30).toArray(),
    ]);

    return {
      summary: `Fetched ${alerts.length} alerts`,
      output: {
        count: alerts.length,
        alerts: alerts.map((a) => ({
          id: a.id,
          hospital: orgMap.get(a.organizationId) ?? a.organizationId,
          severity: a.severity,
          type: a.alertType,
          title: a.title,
          message: a.message,
          isRead: a.isRead,
          isResolved: a.isResolved,
          createdAt: a.createdAt,
        })),
      },
    };
  }

  if (name === 'list_requests_and_transfers') {
    const onlyPending = Boolean(args.onlyPending);
    const reqFilter =
      user.role === 'NETWORK_ADMIN'
        ? {}
        : { requestingOrganizationId: user.organizationId ?? '__none__' };
    const recFilter =
      user.role === 'NETWORK_ADMIN'
        ? {}
        : {
            $or: [
              { destinationOrganizationId: user.organizationId ?? '__none__' },
              { sourceOrganizationId: user.organizationId ?? '__none__' },
            ],
          };

    const [orgMap, reqs, recs] = await Promise.all([
      loadOrgNameMap(dbConnection),
      dbConnection.collections.bloodRequests.find(reqFilter).sort({ createdAt: -1 }).limit(30).toArray(),
      dbConnection.collections.recommendations.find(recFilter).sort({ createdAt: -1 }).limit(30).toArray(),
    ]);

    const visibleReqs = onlyPending
      ? reqs.filter((r) => !['FULFILLED', 'CANCELLED', 'REJECTED', 'EXPIRED'].includes(r.status))
      : reqs;
    const visibleRecs = onlyPending
      ? recs.filter((r) => ['PROPOSED', 'AWAITING_APPROVAL', 'APPROVED', 'IN_TRANSIT'].includes(r.transferStatus))
      : recs;

    return {
      summary: `Loaded ${visibleReqs.length} requests and ${visibleRecs.length} transfers`,
      output: {
        requests: visibleReqs.map((r) => ({
          id: r.id,
          hospital: orgMap.get(r.requestingOrganizationId) ?? r.requestingOrganizationId,
          bloodGroup: r.bloodGroup,
          component: r.component,
          quantityUnits: r.quantityUnits,
          priority: r.priority,
          status: r.status,
          requiredBy: r.requiredBy,
        })),
        transfers: visibleRecs.map((t) => ({
          id: t.id,
          requestId: t.requestId,
          fromHospital: orgMap.get(t.sourceOrganizationId) ?? t.sourceOrganizationId,
          toHospital: orgMap.get(t.destinationOrganizationId) ?? t.destinationOrganizationId,
          bloodGroup: t.bloodGroup,
          component: t.component,
          quantityUnits: t.quantityUnits,
          transferStatus: t.transferStatus,
          distanceKm: t.distanceKm,
          compatibilityTier: t.compatibilityTier,
          rationale: t.rationale,
        })),
      },
    };
  }

  if (name === 'get_application_guide') {
    return {
      summary: 'Consulted BloodNet platform guide & NBTC standards',
      output: {
        workspaces: {
          Overview: 'Coordinator greeting, urgent action banner, 4 live KPI cards, usage vs 72h demand chart, and priority shortages.',
          'Stock & Usage': 'Unit-level blood inventory with search/filters, Add Blood Unit modal, Log Blood Usage modal, and immutable Custody Trail.',
          'Requests & Transfers': '3-step inter-hospital coordination workflow: raise request, auto-match cleared FEFO donor stock, approve & dispatch.',
          'Map & Forecasts': 'Interactive India map showing facility risk & transfer routes, 24H/72H/7D Holt-Winters demand forecasts, and NBTC cold-chain matrix.',
          Alerts: 'Real-time WebSocket + sound alert ping notifications for critical shortages, expiring platelets/RBCs, and emergency requests.',
          'BloodNet AI': 'Full-context conversational AI copilot with live read & action tools powered by OpenRouter / Mistral.',
          'Hospitals & Team': 'Participating hospital directory, role-scoped team accounts, worker queue telemetry, and audit logs.',
        },
        roles: {
          NETWORK_ADMIN: 'National network visibility; manages hospitals, users, requests, transfers, inventory, and forecasts.',
          ORGANIZATION_ADMIN: 'Manages team & operations strictly within their assigned hospital/blood bank.',
          MEDICAL_COORDINATOR: 'Raises requests, triggers donor matches, approves transfers, resolves alerts, refreshes forecasts.',
          INVENTORY_OPERATOR: 'Adds/reserves/quarantines units and records daily transfusion usage within their facility.',
        },
        nbtcStorageStandards: COMPONENT_STORAGE_STANDARDS,
        indiaBloodGroupDistribution: INDIA_BLOOD_GROUP_DISTRIBUTION,
        matchingRules:
          'Component-specific ABO/Rh matching (RBC vs Plasma vs Platelets treated separately), FEFO expiry ordering (units closest to expiry prioritized when safe), and straight-line distance optimization.',
      },
    };
  }

  return null;
}
