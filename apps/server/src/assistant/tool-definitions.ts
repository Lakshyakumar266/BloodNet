import type { ServerEnv } from '@bloodnet/config';
import type { DatabaseConnection } from '@bloodnet/database';
import { BLOOD_COMPONENTS, BLOOD_GROUPS, type UserRole } from '@bloodnet/types';
import type { LlmToolDefinition } from '@bloodnet/llm';
import type { WsBroadcaster } from '../routes/helpers.js';

export interface AssistantActor {
  userId: string;
  email: string;
  role: UserRole;
  organizationId: string | null;
}

export interface AssistantToolContext {
  dbConnection: DatabaseConnection;
  user: AssistantActor;
  env: ServerEnv;
  broadcast: WsBroadcaster;
}

/**
 * Tool catalog exposed to BloodNet AI for grounded reads and authorized mutations.
 */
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
