import type { ServerEnv } from '@bloodnet/config';
import {
  AlertDtoSchema,
  ApiErrorResponseSchema,
  AssistantResponseDtoSchema,
  AuditLogDtoSchema,
  DashboardSummaryDtoSchema,
  PredictionDtoSchema,
  ShortageRiskDtoSchema,
  WorkerHealthDtoSchema,
} from '@bloodnet/contracts';
import {
  type DatabaseConnection,
  runForecastAndRiskForCombo,
} from '@bloodnet/database';
import { createLlmProvider } from '@bloodnet/llm';
import { isUnitEligibleForSupply } from '@bloodnet/types';
import { AssistantQuerySchema, TriggerForecastSchema } from '@bloodnet/validators';
import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { canAccessOrganization, requireAuth, requireRoles } from '../auth.js';
import {
  ASSISTANT_TOOL_DEFINITIONS,
  createAssistantToolExecutor,
} from '../assistant-tools.js';
import { createRateLimiter } from '../rate-limit.js';
import { requireDb, type WsBroadcaster } from './helpers.js';

export function registerIntelligenceRoutes(
  app: FastifyInstance,
  dbConnection: DatabaseConnection | null,
  env: ServerEnv,
  broadcast: WsBroadcaster
): void {
  const typed = app.withTypeProvider<ZodTypeProvider>();
  const llm = createLlmProvider(env);
  const assistantRateLimiter = createRateLimiter({
    keyPrefix: 'assistant',
    windowMs: 60_000,
    maxRequests: 30,
  });

  typed.get(
    '/api/v1/dashboard/summary',
    {
      preHandler: [requireAuth()],
      schema: {
        tags: ['Intelligence'],
        summary: 'Operational KPI summary for authorized scope',
        response: {
          200: DashboardSummaryDtoSchema,
          503: ApiErrorResponseSchema,
        },
      },
    },
    async (request, reply) => {
      if (!requireDb(dbConnection, reply)) return;
      const now = new Date();
      const nowIso = now.toISOString();
      const soonIso = new Date(now.getTime() + 72 * 60 * 60 * 1000).toISOString();
      const orgFilter =
        request.user.role === 'NETWORK_ADMIN'
          ? {}
          : { organizationId: request.user.organizationId ?? '__none__' };
      const eligibleUnitFilter = {
        ...orgFilter,
        status: 'AVAILABLE' as const,
        screeningStatus: 'CLEARED' as const,
        reservedForRequestId: null,
        expiresAt: { $gt: nowIso },
      };

      const [
        orgs,
        totalAvailableUnits,
        expiringSoonUnits,
        criticalRiskCount,
        highRiskCount,
        alerts,
        requests,
        transfers,
      ] = await Promise.all([
        dbConnection.collections.organizations.countDocuments({ isActive: true }),
        dbConnection.collections.bloodUnits.countDocuments(eligibleUnitFilter),
        dbConnection.collections.bloodUnits.countDocuments({
          ...eligibleUnitFilter,
          expiresAt: { $gt: nowIso, $lte: soonIso },
        }),
        dbConnection.collections.shortageRisks.countDocuments({
          ...orgFilter,
          riskLevel: 'CRITICAL',
        }),
        dbConnection.collections.shortageRisks.countDocuments({
          ...orgFilter,
          riskLevel: 'HIGH',
        }),
        dbConnection.collections.alerts.countDocuments({ ...orgFilter, isRead: false }),
        dbConnection.collections.bloodRequests.countDocuments(
          request.user.role === 'NETWORK_ADMIN'
            ? { status: { $in: ['PENDING', 'UNDER_REVIEW', 'MATCHED', 'APPROVED'] } }
            : {
                requestingOrganizationId: request.user.organizationId ?? '__none__',
                status: { $in: ['PENDING', 'UNDER_REVIEW', 'MATCHED', 'APPROVED'] },
              }
        ),
        dbConnection.collections.recommendations.countDocuments(
          request.user.role === 'NETWORK_ADMIN'
            ? { transferStatus: { $in: ['AWAITING_APPROVAL', 'APPROVED', 'IN_TRANSIT'] } }
            : {
                $or: [
                  { destinationOrganizationId: request.user.organizationId ?? '__none__' },
                  { sourceOrganizationId: request.user.organizationId ?? '__none__' },
                ],
                transferStatus: { $in: ['AWAITING_APPROVAL', 'APPROVED', 'IN_TRANSIT'] },
              }
        ),
      ]);

      return {
        totalOrganizations: orgs,
        totalAvailableUnits,
        expiringSoonUnits,
        criticalRiskCount,
        highRiskCount,
        unreadAlertsCount: alerts,
        pendingRequestsCount: requests,
        activeTransfersCount: transfers,
        lastUpdatedAt: nowIso,
      };
    }
  );

  typed.get(
    '/api/v1/predictions',
    {
      preHandler: [requireAuth()],
      schema: {
        tags: ['Intelligence'],
        summary: 'List demand predictions',
        querystring: z.object({ organizationId: z.string().optional() }),
        response: {
          200: z.object({ items: z.array(PredictionDtoSchema) }),
          403: ApiErrorResponseSchema,
          503: ApiErrorResponseSchema,
        },
      },
    },
    async (request, reply) => {
      if (!requireDb(dbConnection, reply)) return;
      const reqOrg = request.query.organizationId;
      if (reqOrg && !canAccessOrganization(request.user, reqOrg)) {
        return reply.code(403).send({
          error: { code: 'FORBIDDEN_ORGANIZATION', message: 'Access denied.' },
        });
      }
      const filter =
        request.user.role === 'NETWORK_ADMIN'
          ? reqOrg
            ? { organizationId: reqOrg }
            : {}
          : { organizationId: request.user.organizationId ?? '__none__' };

      const items = await dbConnection.collections.predictions
        .find(filter)
        .sort({ generatedAt: -1 })
        .limit(120)
        .toArray();
      return { items };
    }
  );

  typed.post(
    '/api/v1/predictions/run',
    {
      preHandler: [
        requireAuth(),
        requireRoles('NETWORK_ADMIN', 'ORGANIZATION_ADMIN', 'MEDICAL_COORDINATOR'),
      ],
      schema: {
        tags: ['Intelligence'],
        summary: 'Run forecasting and shortage risk recalculation pipeline',
        body: TriggerForecastSchema,
        response: {
          200: z.object({
            forecastsGenerated: z.number().int().nonnegative(),
            risksUpdated: z.number().int().nonnegative(),
            alertsGenerated: z.number().int().nonnegative(),
          }),
          403: ApiErrorResponseSchema,
          503: ApiErrorResponseSchema,
        },
      },
    },
    async (request, reply) => {
      if (!requireDb(dbConnection, reply)) return;
      const requestedOrg = request.body.organizationId;

      if (requestedOrg && !canAccessOrganization(request.user, requestedOrg)) {
        return reply.code(403).send({
          error: { code: 'FORBIDDEN_ORGANIZATION', message: 'Cannot run forecasts for another organization.' },
        });
      }

      const targetOrgId =
        request.user.role === 'NETWORK_ADMIN'
          ? requestedOrg
          : (request.user.organizationId ?? undefined);

      const orgs = await dbConnection.collections.organizations
        .find(targetOrgId ? { id: targetOrgId, isActive: true } : { isActive: true })
        .toArray();

      let forecastsGenerated = 0;
      let alertsGenerated = 0;

      for (const org of orgs) {
        const distinctCombos = await dbConnection.collections.consumptionRecords
          .aggregate<{ _id: { bloodGroup: string; component: string } }>([
            { $match: { organizationId: org.id } },
            { $group: { _id: { bloodGroup: '$bloodGroup', component: '$component' } } },
          ])
          .toArray();

        for (const entry of distinctCombos) {
          const bg = entry._id.bloodGroup as Parameters<typeof runForecastAndRiskForCombo>[0]['bloodGroup'];
          const comp = entry._id.component as Parameters<typeof runForecastAndRiskForCombo>[0]['component'];
          if (request.body.bloodGroup && request.body.bloodGroup !== bg) continue;
          if (request.body.component && request.body.component !== comp) continue;

          const res = await runForecastAndRiskForCombo({
            collections: dbConnection.collections,
            mlServiceUrl: env.ML_SERVICE_URL,
            mlTimeoutMs: env.ML_REQUEST_TIMEOUT_MS,
            organizationId: org.id,
            organizationName: org.name,
            bloodGroup: bg,
            component: comp,
            horizon: request.body.horizon,
          });
          forecastsGenerated += 1;
          if (res.alertCreated) alertsGenerated += 1;
        }
      }

      if (alertsGenerated > 0) {
        broadcast({
          type: 'alert.created',
          payload: {
            title: `${alertsGenerated} Shortage Alert(s) Generated`,
            severity: 'HIGH',
          },
        });
      } else {
        broadcast({ type: 'forecasts.updated', payload: { forecastsGenerated } });
      }
      return {
        forecastsGenerated,
        risksUpdated: forecastsGenerated,
        alertsGenerated,
      };
    }
  );

  typed.get(
    '/api/v1/shortage-risks',
    {
      preHandler: [requireAuth()],
      schema: {
        tags: ['Intelligence'],
        summary: 'List persisted shortage risk assessments',
        response: {
          200: z.object({ items: z.array(ShortageRiskDtoSchema) }),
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

      const items = await dbConnection.collections.shortageRisks
        .find(filter)
        .sort({ calculatedAt: -1 })
        .limit(200)
        .toArray();
      return { items };
    }
  );

  typed.get(
    '/api/v1/alerts',
    {
      preHandler: [requireAuth()],
      schema: {
        tags: ['Alerts'],
        summary: 'List alerts for authorized organizations',
        response: {
          200: z.object({ items: z.array(AlertDtoSchema) }),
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

      const items = await dbConnection.collections.alerts
        .find(filter)
        .sort({ createdAt: -1 })
        .limit(100)
        .toArray();
      return { items };
    }
  );

  typed.patch(
    '/api/v1/alerts/:id/read',
    {
      preHandler: [requireAuth()],
      schema: {
        tags: ['Alerts'],
        summary: 'Mark alert as read',
        params: z.object({ id: z.string().min(1) }),
        response: {
          200: AlertDtoSchema,
          403: ApiErrorResponseSchema,
          404: ApiErrorResponseSchema,
          503: ApiErrorResponseSchema,
        },
      },
    },
    async (request, reply) => {
      if (!requireDb(dbConnection, reply)) return;
      const alert = await dbConnection.collections.alerts.findOne({ id: request.params.id });
      if (!alert) {
        return reply.code(404).send({ error: { code: 'ALERT_NOT_FOUND', message: 'Alert not found.' } });
      }
      if (!canAccessOrganization(request.user, alert.organizationId)) {
        return reply.code(403).send({ error: { code: 'FORBIDDEN_ORGANIZATION', message: 'Access denied.' } });
      }
      const updated = await dbConnection.collections.alerts.findOneAndUpdate(
        { id: alert.id },
        { $set: { isRead: true } },
        { returnDocument: 'after' }
      );
      if (!updated) {
        return reply.code(404).send({ error: { code: 'ALERT_NOT_FOUND', message: 'Alert not found.' } });
      }
      return updated;
    }
  );

  typed.patch(
    '/api/v1/alerts/:id/resolve',
    {
      preHandler: [requireAuth()],
      schema: {
        tags: ['Alerts'],
        summary: 'Resolve alert',
        params: z.object({ id: z.string().min(1) }),
        response: {
          200: AlertDtoSchema,
          403: ApiErrorResponseSchema,
          404: ApiErrorResponseSchema,
          503: ApiErrorResponseSchema,
        },
      },
    },
    async (request, reply) => {
      if (!requireDb(dbConnection, reply)) return;
      const alert = await dbConnection.collections.alerts.findOne({ id: request.params.id });
      if (!alert) {
        return reply.code(404).send({ error: { code: 'ALERT_NOT_FOUND', message: 'Alert not found.' } });
      }
      if (!canAccessOrganization(request.user, alert.organizationId)) {
        return reply.code(403).send({ error: { code: 'FORBIDDEN_ORGANIZATION', message: 'Access denied.' } });
      }
      const updated = await dbConnection.collections.alerts.findOneAndUpdate(
        { id: alert.id },
        { $set: { isRead: true, isResolved: true, resolvedAt: new Date().toISOString() } },
        { returnDocument: 'after' }
      );
      if (!updated) {
        return reply.code(404).send({ error: { code: 'ALERT_NOT_FOUND', message: 'Alert not found.' } });
      }
      return updated;
    }
  );

  typed.get(
    '/api/v1/audit-logs',
    {
      preHandler: [requireAuth(), requireRoles('NETWORK_ADMIN', 'ORGANIZATION_ADMIN')],
      schema: {
        tags: ['System'],
        summary: 'List security and operational audit logs',
        response: {
          200: z.object({ items: z.array(AuditLogDtoSchema) }),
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

      const items = await dbConnection.collections.auditLogs
        .find(filter)
        .sort({ occurredAt: -1 })
        .limit(100)
        .toArray();
      return { items };
    }
  );

  typed.get(
    '/api/v1/system/worker-health',
    {
      preHandler: [requireAuth()],
      schema: {
        tags: ['System'],
        summary: 'Background intelligence worker heartbeat and queue metrics',
        response: {
          200: WorkerHealthDtoSchema,
          503: ApiErrorResponseSchema,
        },
      },
    },
    async (_request, reply) => {
      if (!requireDb(dbConnection, reply)) return;
      const [heartbeat, pendingEventsCount, queuedJobsCount, failedJobsCount] =
        await Promise.all([
          dbConnection.collections.jobs
            .find({ jobType: 'WORKER_HEARTBEAT' })
            .sort({ updatedAt: -1 })
            .limit(1)
            .toArray(),
          dbConnection.collections.events.countDocuments({ status: 'PENDING' }),
          dbConnection.collections.jobs.countDocuments({
            jobType: { $ne: 'WORKER_HEARTBEAT' },
            status: { $in: ['QUEUED', 'RUNNING'] },
          }),
          dbConnection.collections.jobs.countDocuments({
            jobType: { $ne: 'WORKER_HEARTBEAT' },
            status: 'FAILED',
          }),
        ]);

      const latest = heartbeat[0];
      let status: 'online' | 'stale' | 'not_detected' = 'not_detected';
      if (latest) {
        const ageMs = Date.now() - new Date(latest.updatedAt).getTime();
        status = ageMs <= 45_000 ? 'online' : 'stale';
      }

      return {
        status,
        workerId: latest?.lockedBy ?? null,
        lastHeartbeatAt: latest?.updatedAt ?? null,
        pendingEventsCount,
        queuedJobsCount,
        failedJobsCount,
      };
    }
  );

  typed.post(
    '/api/v1/assistant/explain',
    {
      preHandler: [requireAuth(), assistantRateLimiter],
      schema: {
        tags: ['Intelligence'],
        summary: 'Generate grounded natural-language analytical explanation via OpenRouter/Mistral',
        body: AssistantQuerySchema,
        response: {
          200: AssistantResponseDtoSchema,
          403: ApiErrorResponseSchema,
          503: ApiErrorResponseSchema,
        },
      },
    },
    async (request, reply) => {
      if (!requireDb(dbConnection, reply)) return;
      const reqOrg = request.body.organizationId;
      if (reqOrg && !canAccessOrganization(request.user, reqOrg)) {
        return reply.code(403).send({
          error: { code: 'FORBIDDEN_ORGANIZATION', message: 'Access denied for requested organization.' },
        });
      }

      const orgFilter =
        request.user.role === 'NETWORK_ADMIN'
          ? reqOrg
            ? { organizationId: reqOrg }
            : {}
          : { organizationId: request.user.organizationId ?? '__none__' };

      const [orgs, units, risks, actorUser] = await Promise.all([
        dbConnection.collections.organizations
          .find({ isActive: true }, { projection: { id: 1, name: 1 } })
          .toArray(),
        dbConnection.collections.bloodUnits
          .find(orgFilter, {
            projection: {
              organizationId: 1,
              bloodGroup: 1,
              component: 1,
              status: 1,
              screeningStatus: 1,
              reservedForRequestId: 1,
              expiresAt: 1,
            },
          })
          .toArray(),
        dbConnection.collections.shortageRisks
          .find(orgFilter, {
            projection: {
              organizationId: 1,
              bloodGroup: 1,
              component: 1,
              riskLevel: 1,
              shortfallUnits: 1,
            },
          })
          .limit(200)
          .toArray(),
        dbConnection.collections.users.findOne(
          { id: request.user.userId },
          { projection: { passwordHash: 0 } }
        ),
      ]);

      const orgMap = new Map(orgs.map((o) => [o.id, o.name]));
      const now = new Date();
      const soonMs = now.getTime() + 72 * 60 * 60 * 1000;
      const eligibleUnits = units.filter((u) => isUnitEligibleForSupply(u, now));
      const expiringSoonUnits = eligibleUnits.filter(
        (u) => new Date(u.expiresAt).getTime() <= soonMs
      );
      const critical = risks.filter((r) => r.riskLevel === 'CRITICAL');
      const high = risks.filter((r) => r.riskLevel === 'HIGH');

      const topRisks = [...critical, ...high].slice(0, 6).map((r) => ({
        organizationName: orgMap.get(r.organizationId) ?? r.organizationId,
        bloodGroup: r.bloodGroup,
        component: r.component,
        riskLevel: r.riskLevel,
        eligibleSupplyUnits: r.eligibleSupplyUnits,
        projectedDemandUnits: r.projectedDemandUnits,
        netBalanceUnits: r.netBalanceUnits,
      }));

      const deterministicSummary =
        topRisks.length === 0
          ? `### Network Supply Status\nAcross **${orgs.length}** active facilities in your scope, **${eligibleUnits.length}** eligible units are available with no critical or high shortage risks.`
          : `### Priority Shortage Summary\n- **Eligible Units:** ${eligibleUnits.length}\n- **Expiring Within 72h:** ${expiringSoonUnits.length}\n- **Critical / High Risks:** ${critical.length} critical, ${high.length} high\n\n${topRisks
              .slice(0, 5)
              .map(
                (r) =>
                  `- **${r.organizationName}** (${r.bloodGroup} ${r.component}): **${r.riskLevel}** — ${r.eligibleSupplyUnits}u available vs ${r.projectedDemandUnits}u projected`
              )
              .join('\n')}`;

      const executeTool = createAssistantToolExecutor({
        dbConnection,
        user: {
          userId: request.user.userId,
          email: request.user.email,
          role: request.user.role,
          organizationId: request.user.organizationId,
        },
        env,
        broadcast,
      });

      const llmRes = await llm.answerAnalyticalQuestion({
        question: request.body.question,
        history: request.body.history,
        deterministicSummary,
        userContext: {
          fullName: actorUser?.fullName ?? request.user.email,
          role: request.user.role,
          organizationName: request.user.organizationId
            ? (orgMap.get(request.user.organizationId) ?? null)
            : null,
        },
        tools: ASSISTANT_TOOL_DEFINITIONS,
        executeTool,
      });

      return {
        source: llmRes.source,
        model: llmRes.model,
        answer: llmRes.explanation,
        disclaimer:
          'Operational guidance based on BloodNet records only. Serologic crossmatching and clinical authorization remain mandatory.',
        groundedCounts: {
          organizations: orgs.length,
          eligibleUnits: eligibleUnits.length,
          criticalRisks: critical.length,
          highRisks: high.length,
        },
        toolsUsed: llmRes.toolsUsed,
        mutated: llmRes.mutated,
      };
    }
  );
}
