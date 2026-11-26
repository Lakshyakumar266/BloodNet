import type { ServerEnv } from '@bloodnet/config';
import {
  type DatabaseConnection,
  runForecastAndRiskForCombo,
  upsertLogicalAlert,
} from '@bloodnet/database';
import type { LlmToolDefinition, LlmToolExecutor } from '@bloodnet/llm';
import {
  BLOOD_COMPONENTS,
  BLOOD_GROUPS,
  type BloodComponent,
  type BloodGroup,
  COMPONENT_STORAGE_STANDARDS,
  canTransitionRequestStatus,
  canTransitionTransferStatus,
  INDIA_BLOOD_GROUP_DISTRIBUTION,
  isUnitEligibleForSupply,
  type UserRole,
} from '@bloodnet/types';
import { randomUUID } from 'node:crypto';
import { canAccessOrganization } from './auth.js';
import { buildTransferRecommendations } from './matching.js';
import { emitOutboxEvent, type WsBroadcaster, writeAuditLog } from './routes/helpers.js';

export interface AssistantActor {
  userId: string;
  email: string;
  role: UserRole;
  organizationId: string | null;
}

export const ASSISTANT_TOOL_DEFINITIONS: LlmToolDefinition[] = [
  {
    type: 'function',
    function: {
      name: 'get_network_overview',
      description:
        'Get live high-level KPIs across BloodNet (active facilities, ready units, units expiring within 72h, shortage risks, unread alerts, open requests, active transfers, and stock breakdown by ABO/Rh group).',
      parameters: { type: 'object', properties: {} },
    },
  },
  {
    type: 'function',
    function: {
      name: 'list_hospitals',
      description:
        'Search participating hospitals and regional blood banks by name, city, state, or active status.',
      parameters: {
        type: 'object',
        properties: {
          search: { type: 'string', description: 'Optional city, state, or hospital name filter.' },
          onlyActive: { type: 'boolean', description: 'Filter only active facilities (default true).' },
        },
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'query_blood_inventory',
      description:
        'Search live blood component units filtered by hospital/bank name or ID, blood group, component, status, or expiry window (e.g. expiringWithinHours=72).',
      parameters: {
        type: 'object',
        properties: {
          organizationQuery: { type: 'string', description: 'Hospital or blood bank name, city, or ID.' },
          bloodGroup: { type: 'string', enum: [...BLOOD_GROUPS] },
          component: { type: 'string', enum: [...BLOOD_COMPONENTS] },
          status: {
            type: 'string',
            enum: ['AVAILABLE', 'RESERVED', 'REQUESTED', 'IN_TRANSIT', 'ISSUED', 'EXPIRED', 'QUARANTINED'],
          },
          expiringWithinHours: { type: 'number', description: 'Filter units expiring within N hours from now.' },
        },
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'list_shortage_risks',
      description:
        'Check predicted shortage risks and supply-vs-demand balance for hospitals across 24H, 72H, or 7D horizons.',
      parameters: {
        type: 'object',
        properties: {
          organizationQuery: { type: 'string', description: 'Optional hospital name, city, or ID.' },
          riskLevel: { type: 'string', enum: ['CRITICAL', 'HIGH', 'MODERATE', 'LOW'] },
          bloodGroup: { type: 'string', enum: [...BLOOD_GROUPS] },
        },
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'list_alerts',
      description: 'List active, unread, or resolved alerts across BloodNet facilities.',
      parameters: {
        type: 'object',
        properties: {
          onlyActive: { type: 'boolean', description: 'True returns only unresolved alerts (default true).' },
          severity: { type: 'string', enum: ['CRITICAL', 'HIGH', 'MEDIUM', 'LOW', 'INFO'] },
          organizationQuery: { type: 'string' },
        },
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'list_requests_and_transfers',
      description:
        'View hospital blood requests and matched donor transfer recommendations, including their exact IDs and statuses.',
      parameters: {
        type: 'object',
        properties: {
          onlyPending: { type: 'boolean', description: 'If true, focuses on active requests and uncompleted transfers.' },
        },
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'get_application_guide',
      description:
        'Get authoritative documentation on how BloodNet workspaces, forecasting, RBAC permissions, FEFO matching, compatibility rules, alerts, or NBTC cold-chain standards work.',
      parameters: {
        type: 'object',
        properties: {
          topic: {
            type: 'string',
            description: 'Topic such as overview, stock, coordination, forecasts, alerts, admin, roles, nbtc, or compatibility.',
          },
        },
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'create_blood_request',
      description:
        'Raise a new inter-hospital blood request and immediately run compatible donor matching. Returns request ID and candidate matches.',
      parameters: {
        type: 'object',
        properties: {
          organizationQuery: { type: 'string', description: 'Requesting hospital name, city, or ID.' },
          bloodGroup: { type: 'string', enum: [...BLOOD_GROUPS] },
          component: { type: 'string', enum: [...BLOOD_COMPONENTS] },
          quantityUnits: { type: 'number', description: 'Number of units required (integer >= 1).' },
          priority: { type: 'string', enum: ['EMERGENCY', 'URGENT', 'ROUTINE'] },
          hoursUntilRequired: { type: 'number', description: 'Hours before clinical deadline (default 12).' },
        },
        required: ['organizationQuery', 'bloodGroup', 'component', 'quantityUnits'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'decide_transfer',
      description:
        'Approve (atomically reserving matched blood units) or decline a pending transfer recommendation.',
      parameters: {
        type: 'object',
        properties: {
          recommendationId: { type: 'string', description: 'ID of the transfer recommendation.' },
          decision: { type: 'string', enum: ['APPROVE', 'REJECT'] },
          notes: { type: 'string' },
        },
        required: ['recommendationId', 'decision'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'update_transfer_dispatch',
      description:
        'Advance an approved transfer to IN_TRANSIT or mark an in-transit transfer as RECEIVED at the receiving hospital.',
      parameters: {
        type: 'object',
        properties: {
          recommendationId: { type: 'string' },
          transferStatus: { type: 'string', enum: ['IN_TRANSIT', 'RECEIVED', 'CANCELLED'] },
          notes: { type: 'string' },
        },
        required: ['recommendationId', 'transferStatus'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'register_blood_unit',
      description:
        'Register a new screened blood unit into a facility cold-room inventory.',
      parameters: {
        type: 'object',
        properties: {
          organizationQuery: { type: 'string' },
          bloodGroup: { type: 'string', enum: [...BLOOD_GROUPS] },
          component: { type: 'string', enum: [...BLOOD_COMPONENTS] },
          storageLocation: { type: 'string' },
          shelfLifeDays: { type: 'number' },
          unitCode: { type: 'string' },
        },
        required: ['organizationQuery', 'bloodGroup', 'component'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'log_blood_usage',
      description: 'Log clinical blood units issued/consumed at a facility for accurate demand forecasting.',
      parameters: {
        type: 'object',
        properties: {
          organizationQuery: { type: 'string' },
          bloodGroup: { type: 'string', enum: [...BLOOD_GROUPS] },
          component: { type: 'string', enum: [...BLOOD_COMPONENTS] },
          quantityUnits: { type: 'number' },
          notes: { type: 'string' },
        },
        required: ['organizationQuery', 'bloodGroup', 'component', 'quantityUnits'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'resolve_alert',
      description: 'Mark an alert resolved (and read) by alert ID or title/hospital keyword.',
      parameters: {
        type: 'object',
        properties: {
          alertId: { type: 'string' },
          organizationQuery: { type: 'string' },
        },
        required: ['alertId'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'run_forecast_refresh',
      description: 'Trigger fresh ML demand forecast and shortage risk recalculation.',
      parameters: {
        type: 'object',
        properties: {
          organizationQuery: { type: 'string', description: 'Optional single facility; omit for all active.' },
          horizon: { type: 'string', enum: ['24H', '72H', '7D'] },
        },
      },
    },
  },
];

export function createAssistantToolExecutor(params: {
  dbConnection: DatabaseConnection;
  user: AssistantActor;
  env: ServerEnv;
  broadcast: WsBroadcaster;
}): LlmToolExecutor {
  const { dbConnection, user, env, broadcast } = params;

  function orgScopeFilter() {
    return user.role === 'NETWORK_ADMIN'
      ? {}
      : { organizationId: user.organizationId ?? '__none__' };
  }

  async function resolveOrganization(query?: string) {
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

  function hasRole(...roles: UserRole[]) {
    return roles.includes(user.role);
  }

  return async (name, args) => {
    const now = new Date();
    const nowIso = now.toISOString();

    if (name === 'get_network_overview') {
      const scope = orgScopeFilter();
      const [orgs, units, risks, alerts, requests, transfers] = await Promise.all([
        dbConnection.collections.organizations.find({ isActive: true }).toArray(),
        dbConnection.collections.bloodUnits.find(scope).toArray(),
        dbConnection.collections.shortageRisks.find(scope).toArray(),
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

      const eligible = units.filter((u) => isUnitEligibleForSupply(u, now));
      const soonMs = now.getTime() + 72 * 60 * 60 * 1000;
      const expiringSoon = eligible.filter((u) => new Date(u.expiresAt).getTime() <= soonMs).length;
      const byGroup = Object.fromEntries(
        BLOOD_GROUPS.map((g) => [g, eligible.filter((u) => u.bloodGroup === g).length])
      );

      return {
        summary: `Checked live overview (${eligible.length} ready units across ${orgs.length} hubs)`,
        output: {
          activeFacilities: orgs.length,
          readyUnits: eligible.length,
          totalTrackedUnits: units.length,
          expiringWithin72h: expiringSoon,
          criticalRisks: risks.filter((r) => r.riskLevel === 'CRITICAL').length,
          highRisks: risks.filter((r) => r.riskLevel === 'HIGH').length,
          unreadActiveAlerts: alerts,
          openRequests: requests,
          activeTransfers: transfers,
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
      const matchedOrg = orgQuery ? await resolveOrganization(orgQuery) : null;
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

      const orgs = await dbConnection.collections.organizations.find({}).toArray();
      const orgMap = new Map(orgs.map((o) => [o.id, o.name]));
      const query: Record<string, unknown> =
        user.role === 'NETWORK_ADMIN'
          ? matchedOrg
            ? { organizationId: matchedOrg.id }
            : {}
          : { organizationId: user.organizationId ?? '__none__' };

      if (typeof args.bloodGroup === 'string') query.bloodGroup = args.bloodGroup;
      if (typeof args.component === 'string') query.component = args.component;
      if (typeof args.status === 'string') query.status = args.status;

      const raw = await dbConnection.collections.bloodUnits
        .find(query)
        .sort({ expiresAt: 1 })
        .toArray();

      const expHours = typeof args.expiringWithinHours === 'number' ? args.expiringWithinHours : null;
      const cutoff = expHours ? now.getTime() + expHours * 3600 * 1000 : null;
      const filtered = cutoff
        ? raw.filter(
            (u) =>
              isUnitEligibleForSupply(u, now) && new Date(u.expiresAt).getTime() <= cutoff
          )
        : raw;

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
      const matchedOrg = orgQuery ? await resolveOrganization(orgQuery) : null;
      const orgs = await dbConnection.collections.organizations.find({}).toArray();
      const orgMap = new Map(orgs.map((o) => [o.id, o.name]));
      const query: Record<string, unknown> =
        user.role === 'NETWORK_ADMIN'
          ? matchedOrg
            ? { organizationId: matchedOrg.id }
            : {}
          : { organizationId: user.organizationId ?? '__none__' };
      if (typeof args.riskLevel === 'string') query.riskLevel = args.riskLevel;
      if (typeof args.bloodGroup === 'string') query.bloodGroup = args.bloodGroup;

      const risks = await dbConnection.collections.shortageRisks
        .find(query)
        .sort({ netBalanceUnits: 1 })
        .limit(40)
        .toArray();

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
      const matchedOrg = orgQuery ? await resolveOrganization(orgQuery) : null;
      const orgs = await dbConnection.collections.organizations.find({}).toArray();
      const orgMap = new Map(orgs.map((o) => [o.id, o.name]));
      const query: Record<string, unknown> =
        user.role === 'NETWORK_ADMIN'
          ? matchedOrg
            ? { organizationId: matchedOrg.id }
            : {}
          : { organizationId: user.organizationId ?? '__none__' };
      if (onlyActive) query.isResolved = false;
      if (typeof args.severity === 'string') query.severity = args.severity;

      const alerts = await dbConnection.collections.alerts
        .find(query)
        .sort({ createdAt: -1 })
        .limit(30)
        .toArray();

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
      const orgs = await dbConnection.collections.organizations.find({}).toArray();
      const orgMap = new Map(orgs.map((o) => [o.id, o.name]));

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

      const [reqs, recs] = await Promise.all([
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
            'Map & Forecasts': 'Interactive India Leaflet map showing facility risk & transfer routes, 24H/72H/7D Holt-Winters demand forecasts, and NBTC cold-chain matrix.',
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

    if (name === 'create_blood_request') {
      if (!hasRole('NETWORK_ADMIN', 'ORGANIZATION_ADMIN', 'MEDICAL_COORDINATOR', 'INVENTORY_OPERATOR')) {
        return { summary: 'Permission denied', output: { error: 'Role cannot raise blood requests.' } };
      }
      const org = await resolveOrganization(
        typeof args.organizationQuery === 'string' ? args.organizationQuery : undefined
      );
      if (!org) {
        return { summary: 'Hospital not found', output: { error: 'Could not identify requesting hospital.' } };
      }
      if (!canAccessOrganization(user, org.id)) {
        return { summary: 'Access denied', output: { error: `Not authorized to act for ${org.name}.` } };
      }

      const bloodGroup = args.bloodGroup as BloodGroup;
      const component = args.component as BloodComponent;
      const quantityUnits = Math.max(1, Math.min(500, Math.round(Number(args.quantityUnits ?? 1))));
      const priority: 'EMERGENCY' | 'URGENT' | 'ROUTINE' =
        args.priority === 'EMERGENCY'
          ? 'EMERGENCY'
          : args.priority === 'ROUTINE'
            ? 'ROUTINE'
            : 'URGENT';
      const hours = typeof args.hoursUntilRequired === 'number' ? Math.max(1, args.hoursUntilRequired) : 12;

      const requestDoc = {
        id: randomUUID(),
        requestingOrganizationId: org.id,
        bloodGroup,
        component,
        quantityUnits,
        requiredBy: new Date(now.getTime() + hours * 3600 * 1000).toISOString(),
        status: 'PENDING' as const,
        priority,
        createdByUserId: user.userId,
        isSimulated: false,
        createdAt: nowIso,
        updatedAt: nowIso,
      };
      await dbConnection.collections.bloodRequests.insertOne(requestDoc);

      await upsertLogicalAlert(dbConnection.collections, {
        dedupeKey: `req:${requestDoc.id}`,
        organizationId: org.id,
        alertType: 'NEW_BLOOD_REQUEST',
        severity: priority === 'EMERGENCY' ? 'CRITICAL' : 'HIGH',
        bloodGroup,
        component,
        title: `${priority} Blood Request (${quantityUnits}u ${bloodGroup} ${component})`,
        message: `${org.name} raised a ${priority.toLowerCase()} request via BloodNet AI.`,
      });

      const [orgs, units] = await Promise.all([
        dbConnection.collections.organizations.find({ isActive: true }).toArray(),
        dbConnection.collections.bloodUnits
          .find({ status: 'AVAILABLE', screeningStatus: 'CLEARED' })
          .toArray(),
      ]);

      const recommendations = buildTransferRecommendations({
        request: requestDoc,
        destinationOrg: org,
        organizations: orgs,
        units,
      });

      if (recommendations.length > 0) {
        await dbConnection.collections.recommendations.insertMany(recommendations);
        if (canTransitionRequestStatus(requestDoc.status, 'MATCHED')) {
          await dbConnection.collections.bloodRequests.updateOne(
            { id: requestDoc.id },
            { $set: { status: 'MATCHED', updatedAt: nowIso } }
          );
        }
      }

      await writeAuditLog(dbConnection, {
        actorUserId: user.userId,
        actorRole: user.role,
        organizationId: org.id,
        action: 'AI_REQUEST_CREATED',
        resourceType: 'BloodRequest',
        resourceId: requestDoc.id,
        metadata: { bloodGroup, component, quantityUnits, matches: recommendations.length },
      });

      broadcast({
        type: 'alert.created',
        payload: {
          title: `${priority} Blood Request (${quantityUnits}u ${bloodGroup} ${component})`,
          organizationName: org.name,
          severity: priority === 'EMERGENCY' ? 'CRITICAL' : 'HIGH',
        },
      });

      const orgMap = new Map(orgs.map((o) => [o.id, o.name]));
      return {
        mutated: true,
        summary: `Created ${priority} request for ${quantityUnits}u ${bloodGroup} ${component} (${org.name}) · ${recommendations.length} donor match(es)`,
        output: {
          requestId: requestDoc.id,
          hospital: org.name,
          status: recommendations.length > 0 ? 'MATCHED' : 'PENDING',
          matchesFound: recommendations.map((r) => ({
            recommendationId: r.id,
            donorHospital: orgMap.get(r.sourceOrganizationId) ?? r.sourceOrganizationId,
            quantityUnits: r.quantityUnits,
            distanceKm: r.distanceKm,
            compatibilityTier: r.compatibilityTier,
            rationale: r.rationale,
          })),
        },
      };
    }

    if (name === 'decide_transfer') {
      if (!hasRole('NETWORK_ADMIN', 'ORGANIZATION_ADMIN', 'MEDICAL_COORDINATOR')) {
        return { summary: 'Permission denied', output: { error: 'Only coordinators or admins can approve transfers.' } };
      }
      const recId = String(args.recommendationId ?? '');
      const rec = await dbConnection.collections.recommendations.findOne({ id: recId });
      if (!rec) {
        return { summary: 'Transfer not found', output: { error: `No transfer found with ID ${recId}.` } };
      }
      const isAuth =
        user.role === 'NETWORK_ADMIN' ||
        user.organizationId === rec.destinationOrganizationId ||
        user.organizationId === rec.sourceOrganizationId;
      if (!isAuth) {
        return { summary: 'Access denied', output: { error: 'Not authorized for this transfer.' } };
      }

      const targetStatus = args.decision === 'APPROVE' ? 'APPROVED' : 'CANCELLED';
      if (!canTransitionTransferStatus(rec.transferStatus, targetStatus)) {
        return {
          summary: 'Invalid transfer transition',
          output: { error: `Cannot change transfer from ${rec.transferStatus} to ${targetStatus}.` },
        };
      }

      const notes = typeof args.notes === 'string' ? args.notes : 'Processed via BloodNet AI Copilot';
      if (targetStatus === 'APPROVED') {
        const res = await dbConnection.collections.bloodUnits.updateMany(
          {
            id: { $in: rec.recommendedUnitIds },
            organizationId: rec.sourceOrganizationId,
            status: 'AVAILABLE',
          },
          { $set: { status: 'RESERVED', reservedForRequestId: rec.requestId, updatedAt: nowIso } }
        );
        if (res.modifiedCount !== rec.recommendedUnitIds.length) {
          await dbConnection.collections.bloodUnits.updateMany(
            { id: { $in: rec.recommendedUnitIds }, reservedForRequestId: rec.requestId, status: 'RESERVED' },
            { $set: { status: 'AVAILABLE', reservedForRequestId: null, updatedAt: nowIso } }
          );
          return {
            summary: 'Units unavailable',
            output: { error: 'One or more matched donor units are no longer available.' },
          };
        }

        await dbConnection.collections.inventoryMovements.insertMany(
          rec.recommendedUnitIds.map((unitId) => ({
            id: randomUUID(),
            unitId,
            organizationId: rec.sourceOrganizationId,
            movementType: 'RESERVATION' as const,
            previousStatus: 'AVAILABLE' as const,
            newStatus: 'RESERVED' as const,
            performedByUserId: user.userId,
            relatedRequestId: rec.requestId,
            relatedTransferId: rec.id,
            reason: notes,
            occurredAt: nowIso,
          }))
        );
        await dbConnection.collections.bloodRequests.updateOne(
          { id: rec.requestId },
          { $set: { status: 'APPROVED', updatedAt: nowIso } }
        );
      }

      await dbConnection.collections.recommendations.updateOne(
        { id: rec.id },
        {
          $set: {
            transferStatus: targetStatus,
            approvedByUserId: targetStatus === 'APPROVED' ? user.userId : null,
            updatedAt: nowIso,
          },
        }
      );

      await writeAuditLog(dbConnection, {
        actorUserId: user.userId,
        actorRole: user.role,
        organizationId: rec.destinationOrganizationId,
        action: targetStatus === 'APPROVED' ? 'AI_TRANSFER_APPROVED' : 'AI_TRANSFER_REJECTED',
        resourceType: 'TransferRecommendation',
        resourceId: rec.id,
        metadata: { notes },
      });

      broadcast({ type: 'transfer.updated', payload: { recommendationId: rec.id } });
      return {
        mutated: true,
        summary: `${targetStatus === 'APPROVED' ? 'Approved & reserved' : 'Declined'} transfer ${rec.id.slice(0, 12)}`,
        output: { recommendationId: rec.id, transferStatus: targetStatus, quantityUnits: rec.quantityUnits },
      };
    }

    if (name === 'update_transfer_dispatch') {
      if (!hasRole('NETWORK_ADMIN', 'ORGANIZATION_ADMIN', 'MEDICAL_COORDINATOR', 'INVENTORY_OPERATOR')) {
        return { summary: 'Permission denied', output: { error: 'Role cannot update transfer dispatch.' } };
      }
      const rec = await dbConnection.collections.recommendations.findOne({
        id: String(args.recommendationId ?? ''),
      });
      if (!rec) return { summary: 'Transfer not found', output: { error: 'Transfer ID not found.' } };

      const nextStatus = args.transferStatus as 'IN_TRANSIT' | 'RECEIVED' | 'CANCELLED';
      if (!canTransitionTransferStatus(rec.transferStatus, nextStatus)) {
        return {
          summary: 'Invalid transfer state',
          output: { error: `Cannot move transfer from ${rec.transferStatus} to ${nextStatus}.` },
        };
      }

      if (nextStatus === 'IN_TRANSIT') {
        await dbConnection.collections.bloodUnits.updateMany(
          { id: { $in: rec.recommendedUnitIds }, status: 'RESERVED' },
          { $set: { status: 'IN_TRANSIT', updatedAt: nowIso } }
        );
      } else if (nextStatus === 'RECEIVED') {
        await dbConnection.collections.bloodUnits.updateMany(
          { id: { $in: rec.recommendedUnitIds } },
          {
            $set: {
              organizationId: rec.destinationOrganizationId,
              status: 'AVAILABLE',
              reservedForRequestId: null,
              storageLocation: 'Incoming-Receiving-Fridge',
              updatedAt: nowIso,
            },
          }
        );
        await dbConnection.collections.bloodRequests.updateOne(
          { id: rec.requestId },
          { $set: { status: 'FULFILLED', updatedAt: nowIso } }
        );
      } else {
        await dbConnection.collections.bloodUnits.updateMany(
          { id: { $in: rec.recommendedUnitIds }, status: { $in: ['RESERVED', 'IN_TRANSIT'] } },
          { $set: { organizationId: rec.sourceOrganizationId, status: 'AVAILABLE', reservedForRequestId: null, updatedAt: nowIso } }
        );
      }

      await dbConnection.collections.recommendations.updateOne(
        { id: rec.id },
        { $set: { transferStatus: nextStatus, updatedAt: nowIso } }
      );
      broadcast({ type: 'transfer.updated', payload: { recommendationId: rec.id, transferStatus: nextStatus } });

      return {
        mutated: true,
        summary: `Updated transfer to ${nextStatus}`,
        output: { recommendationId: rec.id, transferStatus: nextStatus },
      };
    }

    if (name === 'register_blood_unit') {
      if (!hasRole('NETWORK_ADMIN', 'ORGANIZATION_ADMIN', 'INVENTORY_OPERATOR')) {
        return { summary: 'Permission denied', output: { error: 'Role cannot register inventory units.' } };
      }
      const org = await resolveOrganization(
        typeof args.organizationQuery === 'string' ? args.organizationQuery : undefined
      );
      if (!org || !canAccessOrganization(user, org.id)) {
        return { summary: 'Invalid facility', output: { error: 'Hospital not found or access denied.' } };
      }
      const bloodGroup = args.bloodGroup as BloodGroup;
      const component = args.component as BloodComponent;
      const std = COMPONENT_STORAGE_STANDARDS[component];
      const days = typeof args.shelfLifeDays === 'number' ? Math.max(1, args.shelfLifeDays) : Math.min(28, std.shelfLifeDays);
      const unitCode =
        typeof args.unitCode === 'string' && args.unitCode.trim()
          ? args.unitCode.trim()
          : `BN-${Math.floor(10000 + Math.random() * 89999)}`;

      const doc = {
        id: randomUUID(),
        unitCode,
        organizationId: org.id,
        bloodGroup,
        component,
        status: 'AVAILABLE' as const,
        screeningStatus: 'CLEARED' as const,
        collectedAt: nowIso,
        expiresAt: new Date(now.getTime() + days * 24 * 3600 * 1000).toISOString(),
        storageLocation:
          typeof args.storageLocation === 'string' && args.storageLocation.trim()
            ? args.storageLocation.trim()
            : component === 'PLATELETS'
              ? 'Agitator-22C-A1'
              : 'ColdRoom-4C-R1',
        volumeMl: component === 'RBC' ? 350 : component === 'PLASMA' ? 220 : 60,
        reservedForRequestId: null,
        dataSource: 'ACTUAL' as const,
        createdAt: nowIso,
        updatedAt: nowIso,
      };
      await dbConnection.collections.bloodUnits.insertOne(doc);
      broadcast({ type: 'inventory.updated', payload: { organizationId: org.id, unitId: doc.id } });
      return {
        mutated: true,
        summary: `Registered cleared unit ${unitCode} (${bloodGroup} ${component}) at ${org.name}`,
        output: { unitCode, hospital: org.name, bloodGroup, component, expiresAt: doc.expiresAt.slice(0, 10) },
      };
    }

    if (name === 'log_blood_usage') {
      if (!hasRole('NETWORK_ADMIN', 'ORGANIZATION_ADMIN', 'INVENTORY_OPERATOR', 'MEDICAL_COORDINATOR')) {
        return { summary: 'Permission denied', output: { error: 'Role cannot log blood usage.' } };
      }
      const org = await resolveOrganization(
        typeof args.organizationQuery === 'string' ? args.organizationQuery : undefined
      );
      if (!org || !canAccessOrganization(user, org.id)) {
        return { summary: 'Invalid facility', output: { error: 'Hospital not found or access denied.' } };
      }
      const quantityUnits = Math.max(1, Math.round(Number(args.quantityUnits ?? 1)));
      const record = {
        id: randomUUID(),
        organizationId: org.id,
        bloodGroup: args.bloodGroup as BloodGroup,
        component: args.component as BloodComponent,
        quantityUnits,
        consumedAt: nowIso,
        dataSource: 'ACTUAL' as const,
        notes: typeof args.notes === 'string' ? args.notes : 'Logged via BloodNet AI Copilot',
        createdAt: nowIso,
      };
      await dbConnection.collections.consumptionRecords.insertOne(record);
      for (const horizon of ['24H', '72H', '7D'] as const) {
        await runForecastAndRiskForCombo({
          collections: dbConnection.collections,
          mlServiceUrl: env.ML_SERVICE_URL,
          mlTimeoutMs: env.ML_REQUEST_TIMEOUT_MS,
          organizationId: org.id,
          organizationName: org.name,
          bloodGroup: record.bloodGroup,
          component: record.component,
          horizon,
        });
      }
      await emitOutboxEvent(dbConnection, {
        eventType: 'blood.consumption.recorded',
        idempotencyKey: `ai-consumption:${record.id}`,
        organizationId: org.id,
        payload: {
          organizationId: org.id,
          bloodGroup: record.bloodGroup,
          component: record.component,
          quantityUnits,
        },
      });
      broadcast({ type: 'consumption.recorded', payload: { organizationId: org.id } });
      return {
        mutated: true,
        summary: `Logged ${quantityUnits}u ${record.bloodGroup} ${record.component} usage at ${org.name}`,
        output: record,
      };
    }

    if (name === 'resolve_alert') {
      const alertId = String(args.alertId ?? '');
      const alert = await dbConnection.collections.alerts.findOne({ id: alertId });
      if (!alert) return { summary: 'Alert not found', output: { error: `Alert ${alertId} not found.` } };
      if (!canAccessOrganization(user, alert.organizationId)) {
        return { summary: 'Access denied', output: { error: 'Not authorized for this alert.' } };
      }
      await dbConnection.collections.alerts.updateOne(
        { id: alert.id },
        { $set: { isRead: true, isResolved: true, resolvedAt: nowIso } }
      );
      broadcast({ type: 'alert.resolved', payload: { alertId: alert.id } });
      return {
        mutated: true,
        summary: `Resolved alert "${alert.title}"`,
        output: { alertId: alert.id, title: alert.title, resolvedAt: nowIso },
      };
    }

    if (name === 'run_forecast_refresh') {
      if (!hasRole('NETWORK_ADMIN', 'ORGANIZATION_ADMIN', 'MEDICAL_COORDINATOR')) {
        return { summary: 'Permission denied', output: { error: 'Role cannot run forecasts.' } };
      }
      const org = typeof args.organizationQuery === 'string'
        ? await resolveOrganization(args.organizationQuery)
        : null;
      const horizon = args.horizon === '24H' || args.horizon === '7D' ? args.horizon : '72H';
      const targetOrgs = org
        ? canAccessOrganization(user, org.id)
          ? [org]
          : []
        : await dbConnection.collections.organizations
            .find(user.role === 'NETWORK_ADMIN' ? { isActive: true } : { id: user.organizationId ?? '__none__' })
            .toArray();

      let forecastsGenerated = 0;
      let alertsCreated = 0;
      for (const targetOrg of targetOrgs) {
        const combos = await dbConnection.collections.consumptionRecords
          .aggregate<{ _id: { bloodGroup: BloodGroup; component: BloodComponent } }>([
            { $match: { organizationId: targetOrg.id } },
            { $group: { _id: { bloodGroup: '$bloodGroup', component: '$component' } } },
          ])
          .toArray();
        for (const c of combos) {
          const res = await runForecastAndRiskForCombo({
            collections: dbConnection.collections,
            mlServiceUrl: env.ML_SERVICE_URL,
            mlTimeoutMs: env.ML_REQUEST_TIMEOUT_MS,
            organizationId: targetOrg.id,
            organizationName: targetOrg.name,
            bloodGroup: c._id.bloodGroup,
            component: c._id.component,
            horizon,
          });
          forecastsGenerated += 1;
          if (res.alertCreated) alertsCreated += 1;
        }
      }

      if (alertsCreated > 0) {
        broadcast({
          type: 'alert.created',
          payload: { title: `${alertsCreated} New Shortage Risk Alert(s)`, severity: 'HIGH' },
        });
      } else {
        broadcast({ type: 'forecasts.updated', payload: { forecastsGenerated } });
      }

      return {
        mutated: true,
        summary: `Refreshed ${forecastsGenerated} ${horizon} forecasts (${alertsCreated} new alerts)`,
        output: { horizon, forecastsGenerated, alertsCreated },
      };
    }

    return {
      summary: `Unknown tool ${name}`,
      output: { error: `Unknown tool: ${name}` },
    };
  };
}
