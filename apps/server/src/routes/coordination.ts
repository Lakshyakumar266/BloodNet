import {
  ApiErrorResponseSchema,
  BloodRequestDtoSchema,
  TransferRecommendationDtoSchema,
} from '@bloodnet/contracts';
import { type DatabaseConnection, upsertLogicalAlert } from '@bloodnet/database';
import {
  canTransitionRequestStatus,
  canTransitionTransferStatus,
} from '@bloodnet/types';
import {
  CreateBloodRequestSchema,
  RecommendationDecisionSchema,
  UpdateTransferStatusSchema,
} from '@bloodnet/validators';
import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { canAccessOrganization, requireAuth, requireRoles } from '../auth.js';
import { buildTransferRecommendations } from '../matching.js';
import {
  emitOutboxEvent,
  requireDb,
  type WsBroadcaster,
  writeAuditLog,
} from './helpers.js';

export function registerCoordinationRoutes(
  app: FastifyInstance,
  dbConnection: DatabaseConnection | null,
  broadcast: WsBroadcaster
): void {
  const typed = app.withTypeProvider<ZodTypeProvider>();

  typed.get(
    '/api/v1/requests',
    {
      preHandler: [requireAuth()],
      schema: {
        tags: ['Coordination'],
        summary: 'List blood availability requests',
        response: {
          200: z.object({ items: z.array(BloodRequestDtoSchema) }),
          503: ApiErrorResponseSchema,
        },
      },
    },
    async (request, reply) => {
      if (!requireDb(dbConnection, reply)) return;
      const filter =
        request.user.role === 'NETWORK_ADMIN'
          ? {}
          : { requestingOrganizationId: request.user.organizationId ?? '__none__' };

      const items = await dbConnection.collections.bloodRequests
        .find(filter)
        .sort({ createdAt: -1 })
        .limit(100)
        .toArray();
      return { items };
    }
  );

  typed.post(
    '/api/v1/requests',
    {
      preHandler: [
        requireAuth(),
        requireRoles(
          'NETWORK_ADMIN',
          'ORGANIZATION_ADMIN',
          'MEDICAL_COORDINATOR',
          'INVENTORY_OPERATOR'
        ),
      ],
      schema: {
        tags: ['Coordination'],
        summary: 'Create a blood availability request',
        body: CreateBloodRequestSchema,
        response: {
          201: BloodRequestDtoSchema,
          403: ApiErrorResponseSchema,
          503: ApiErrorResponseSchema,
        },
      },
    },
    async (request, reply) => {
      if (!requireDb(dbConnection, reply)) return;
      if (!canAccessOrganization(request.user, request.body.requestingOrganizationId)) {
        return reply.code(403).send({
          error: {
            code: 'FORBIDDEN_ORGANIZATION',
            message: 'Cannot create requests on behalf of another organization.',
          },
        });
      }

      const now = new Date().toISOString();
      const doc = {
        id: randomUUID(),
        ...request.body,
        status: 'PENDING' as const,
        createdByUserId: request.user.userId,
        createdAt: now,
        updatedAt: now,
      };
      await dbConnection.collections.bloodRequests.insertOne(doc);

      await upsertLogicalAlert(dbConnection.collections, {
        dedupeKey: `req:${doc.id}`,
        organizationId: doc.requestingOrganizationId,
        alertType: 'NEW_BLOOD_REQUEST',
        severity: doc.priority === 'EMERGENCY' ? 'CRITICAL' : 'HIGH',
        bloodGroup: doc.bloodGroup,
        component: doc.component,
        title: `${doc.priority} Blood Request (${doc.quantityUnits}u ${doc.bloodGroup} ${doc.component})`,
        message: `New blood request awaiting cross-organization matching.`,
      });

      await emitOutboxEvent(dbConnection, {
        eventType: 'blood.request.created',
        idempotencyKey: `req-created:${doc.id}`,
        organizationId: doc.requestingOrganizationId,
        payload: { requestId: doc.id },
      });

      broadcast({
        type: 'alert.created',
        payload: {
          requestId: doc.id,
          title: `${doc.priority} Blood Request (${doc.quantityUnits}u ${doc.bloodGroup} ${doc.component})`,
          severity: doc.priority === 'EMERGENCY' ? 'CRITICAL' : 'HIGH',
        },
      });
      return reply.code(201).send(doc);
    }
  );

  typed.patch(
    '/api/v1/requests/:id/cancel',
    {
      preHandler: [
        requireAuth(),
        requireRoles(
          'NETWORK_ADMIN',
          'ORGANIZATION_ADMIN',
          'MEDICAL_COORDINATOR',
          'INVENTORY_OPERATOR'
        ),
      ],
      schema: {
        tags: ['Coordination'],
        summary: 'Cancel an open blood availability request',
        params: z.object({ id: z.string().min(1) }),
        response: {
          200: BloodRequestDtoSchema,
          400: ApiErrorResponseSchema,
          403: ApiErrorResponseSchema,
          404: ApiErrorResponseSchema,
          503: ApiErrorResponseSchema,
        },
      },
    },
    async (request, reply) => {
      if (!requireDb(dbConnection, reply)) return;
      const existing = await dbConnection.collections.bloodRequests.findOne({
        id: request.params.id,
      });
      if (!existing) {
        return reply.code(404).send({
          error: { code: 'REQUEST_NOT_FOUND', message: 'Blood request not found.' },
        });
      }
      if (!canAccessOrganization(request.user, existing.requestingOrganizationId)) {
        return reply.code(403).send({
          error: { code: 'FORBIDDEN_ORGANIZATION', message: 'Access denied.' },
        });
      }
      if (!canTransitionRequestStatus(existing.status, 'CANCELLED')) {
        return reply.code(400).send({
          error: {
            code: 'INVALID_REQUEST_TRANSITION',
            message: `Cannot cancel request in status ${existing.status}.`,
          },
        });
      }
      const updated = await dbConnection.collections.bloodRequests.findOneAndUpdate(
        { id: existing.id },
        { $set: { status: 'CANCELLED', updatedAt: new Date().toISOString() } },
        { returnDocument: 'after' }
      );
      if (!updated) {
        return reply.code(404).send({
          error: { code: 'REQUEST_NOT_FOUND', message: 'Blood request not found.' },
        });
      }
      broadcast({ type: 'request.updated', payload: { requestId: updated.id } });
      return updated;
    }
  );

  typed.post(
    '/api/v1/requests/:id/match',
    {
      preHandler: [
        requireAuth(),
        requireRoles('NETWORK_ADMIN', 'ORGANIZATION_ADMIN', 'MEDICAL_COORDINATOR'),
      ],
      schema: {
        tags: ['Coordination'],
        summary: 'Run deterministic component-specific availability matching for a blood request',
        params: z.object({ id: z.string().min(1) }),
        response: {
          200: z.object({ recommendations: z.array(TransferRecommendationDtoSchema) }),
          403: ApiErrorResponseSchema,
          404: ApiErrorResponseSchema,
          503: ApiErrorResponseSchema,
        },
      },
    },
    async (request, reply) => {
      if (!requireDb(dbConnection, reply)) return;

      const bloodRequest = await dbConnection.collections.bloodRequests.findOne({
        id: request.params.id,
      });
      if (!bloodRequest) {
        return reply.code(404).send({
          error: { code: 'REQUEST_NOT_FOUND', message: 'Blood request not found.' },
        });
      }

      if (!canAccessOrganization(request.user, bloodRequest.requestingOrganizationId)) {
        return reply.code(403).send({
          error: { code: 'FORBIDDEN_ORGANIZATION', message: 'Access denied for this request.' },
        });
      }

      const [organizations, units] = await Promise.all([
        dbConnection.collections.organizations.find({ isActive: true }).toArray(),
        dbConnection.collections.bloodUnits
          .find({ status: 'AVAILABLE', screeningStatus: 'CLEARED' })
          .toArray(),
      ]);

      const destinationOrg = organizations.find(
        (o) => o.id === bloodRequest.requestingOrganizationId
      );
      if (!destinationOrg) {
        return reply.code(404).send({
          error: { code: 'ORGANIZATION_NOT_FOUND', message: 'Requesting organization is inactive or missing.' },
        });
      }

      const recommendations = buildTransferRecommendations({
        request: bloodRequest,
        destinationOrg,
        organizations,
        units,
      });

      if (recommendations.length > 0) {
        // Replace unapproved prior proposals for this request
        await dbConnection.collections.recommendations.deleteMany({
          requestId: bloodRequest.id,
          transferStatus: { $in: ['PROPOSED', 'AWAITING_APPROVAL'] },
        });
        await dbConnection.collections.recommendations.insertMany(recommendations);

        if (canTransitionRequestStatus(bloodRequest.status, 'MATCHED')) {
          await dbConnection.collections.bloodRequests.updateOne(
            { id: bloodRequest.id },
            { $set: { status: 'MATCHED', updatedAt: new Date().toISOString() } }
          );
        }
      }

      await writeAuditLog(dbConnection, {
        actorUserId: request.user.userId,
        actorRole: request.user.role,
        organizationId: bloodRequest.requestingOrganizationId,
        action: 'MATCH_GENERATED',
        resourceType: 'BloodRequest',
        resourceId: bloodRequest.id,
        metadata: { candidateCount: recommendations.length },
      });

      broadcast({ type: 'recommendations.updated', payload: { requestId: bloodRequest.id } });
      return { recommendations };
    }
  );

  typed.get(
    '/api/v1/recommendations',
    {
      preHandler: [requireAuth()],
      schema: {
        tags: ['Coordination'],
        summary: 'List transfer recommendations accessible to the user',
        response: {
          200: z.object({ items: z.array(TransferRecommendationDtoSchema) }),
          503: ApiErrorResponseSchema,
        },
      },
    },
    async (request, reply) => {
      if (!requireDb(dbConnection, reply)) return;
      const orgId = request.user.organizationId;
      const filter =
        request.user.role === 'NETWORK_ADMIN'
          ? {}
          : {
              $or: [
                { destinationOrganizationId: orgId ?? '__none__' },
                { sourceOrganizationId: orgId ?? '__none__' },
              ],
            };

      const items = await dbConnection.collections.recommendations
        .find(filter)
        .sort({ createdAt: -1 })
        .limit(100)
        .toArray();
      return { items };
    }
  );

  typed.post(
    '/api/v1/recommendations/:id/decision',
    {
      preHandler: [
        requireAuth(),
        requireRoles('NETWORK_ADMIN', 'ORGANIZATION_ADMIN', 'MEDICAL_COORDINATOR'),
      ],
      schema: {
        tags: ['Coordination'],
        summary: 'Human approval or rejection of a transfer recommendation (reserves units atomically)',
        params: z.object({ id: z.string().min(1) }),
        body: RecommendationDecisionSchema,
        response: {
          200: TransferRecommendationDtoSchema,
          400: ApiErrorResponseSchema,
          403: ApiErrorResponseSchema,
          404: ApiErrorResponseSchema,
          409: ApiErrorResponseSchema,
          503: ApiErrorResponseSchema,
        },
      },
    },
    async (request, reply) => {
      if (!requireDb(dbConnection, reply)) return;
      const rec = await dbConnection.collections.recommendations.findOne({ id: request.params.id });
      if (!rec) {
        return reply.code(404).send({
          error: { code: 'RECOMMENDATION_NOT_FOUND', message: 'Transfer recommendation not found.' },
        });
      }

      const isAuthorized =
        request.user.role === 'NETWORK_ADMIN' ||
        request.user.organizationId === rec.destinationOrganizationId ||
        request.user.organizationId === rec.sourceOrganizationId;
      if (!isAuthorized) {
        return reply.code(403).send({
          error: { code: 'FORBIDDEN_ORGANIZATION', message: 'Not authorized for this transfer.' },
        });
      }

      const targetStatus = request.body.decision === 'APPROVE' ? 'APPROVED' : 'CANCELLED';
      if (!canTransitionTransferStatus(rec.transferStatus, targetStatus)) {
        return reply.code(400).send({
          error: {
            code: 'INVALID_TRANSFER_TRANSITION',
            message: `Cannot transition transfer from ${rec.transferStatus} to ${targetStatus}.`,
          },
        });
      }

      const now = new Date().toISOString();

      if (targetStatus === 'APPROVED') {
        const reserveResult = await dbConnection.collections.bloodUnits.updateMany(
          {
            id: { $in: rec.recommendedUnitIds },
            organizationId: rec.sourceOrganizationId,
            status: 'AVAILABLE',
          },
          {
            $set: {
              status: 'RESERVED',
              reservedForRequestId: rec.requestId,
              updatedAt: now,
            },
          }
        );

        if (reserveResult.modifiedCount !== rec.recommendedUnitIds.length) {
          // Roll back any partial reservation to prevent partial allocation
          await dbConnection.collections.bloodUnits.updateMany(
            {
              id: { $in: rec.recommendedUnitIds },
              reservedForRequestId: rec.requestId,
              status: 'RESERVED',
            },
            {
              $set: {
                status: 'AVAILABLE',
                reservedForRequestId: null,
                updatedAt: now,
              },
            }
          );
          return reply.code(409).send({
            error: {
              code: 'UNITS_NO_LONGER_AVAILABLE',
              message: 'One or more recommended units are no longer available; re-run matching.',
            },
          });
        }

        await dbConnection.collections.inventoryMovements.insertMany(
          rec.recommendedUnitIds.map((unitId) => ({
            id: randomUUID(),
            unitId,
            organizationId: rec.sourceOrganizationId,
            movementType: 'RESERVATION' as const,
            previousStatus: 'AVAILABLE' as const,
            newStatus: 'RESERVED' as const,
            performedByUserId: request.user.userId,
            relatedRequestId: rec.requestId,
            relatedTransferId: rec.id,
            reason: `Reserved on transfer approval (${request.body.notes ?? 'approved'})`,
            occurredAt: now,
          }))
        );

        await dbConnection.collections.bloodRequests.updateOne(
          { id: rec.requestId },
          { $set: { status: 'APPROVED', updatedAt: now } }
        );
      }

      const updated = await dbConnection.collections.recommendations.findOneAndUpdate(
        { id: rec.id },
        {
          $set: {
            transferStatus: targetStatus,
            approvedByUserId: targetStatus === 'APPROVED' ? request.user.userId : null,
            updatedAt: now,
          },
        },
        { returnDocument: 'after' }
      );

      if (!updated) {
        return reply.code(404).send({
          error: { code: 'RECOMMENDATION_NOT_FOUND', message: 'Transfer recommendation not found.' },
        });
      }

      await writeAuditLog(dbConnection, {
        actorUserId: request.user.userId,
        actorRole: request.user.role,
        organizationId: rec.destinationOrganizationId,
        action: targetStatus === 'APPROVED' ? 'TRANSFER_APPROVED' : 'TRANSFER_REJECTED',
        resourceType: 'TransferRecommendation',
        resourceId: rec.id,
        metadata: { unitIds: rec.recommendedUnitIds, notes: request.body.notes ?? '' },
      });

      broadcast({ type: 'transfer.updated', payload: { recommendationId: rec.id } });
      return updated;
    }
  );

  typed.patch(
    '/api/v1/recommendations/:id/status',
    {
      preHandler: [
        requireAuth(),
        requireRoles(
          'NETWORK_ADMIN',
          'ORGANIZATION_ADMIN',
          'MEDICAL_COORDINATOR',
          'INVENTORY_OPERATOR'
        ),
      ],
      schema: {
        tags: ['Coordination'],
        summary: 'Advance approved transfer through IN_TRANSIT, RECEIVED, CANCELLED, or FAILED',
        params: z.object({ id: z.string().min(1) }),
        body: UpdateTransferStatusSchema,
        response: {
          200: TransferRecommendationDtoSchema,
          400: ApiErrorResponseSchema,
          403: ApiErrorResponseSchema,
          404: ApiErrorResponseSchema,
          503: ApiErrorResponseSchema,
        },
      },
    },
    async (request, reply) => {
      if (!requireDb(dbConnection, reply)) return;
      const rec = await dbConnection.collections.recommendations.findOne({ id: request.params.id });
      if (!rec) {
        return reply.code(404).send({
          error: { code: 'RECOMMENDATION_NOT_FOUND', message: 'Transfer not found.' },
        });
      }

      const isAuthorized =
        request.user.role === 'NETWORK_ADMIN' ||
        request.user.organizationId === rec.destinationOrganizationId ||
        request.user.organizationId === rec.sourceOrganizationId;
      if (!isAuthorized) {
        return reply.code(403).send({
          error: { code: 'FORBIDDEN_ORGANIZATION', message: 'Not authorized for this transfer.' },
        });
      }

      const nextStatus = request.body.transferStatus;
      if (!canTransitionTransferStatus(rec.transferStatus, nextStatus)) {
        return reply.code(400).send({
          error: {
            code: 'INVALID_TRANSFER_TRANSITION',
            message: `Cannot transition transfer from ${rec.transferStatus} to ${nextStatus}.`,
          },
        });
      }

      const now = new Date().toISOString();

      if (nextStatus === 'IN_TRANSIT') {
        await dbConnection.collections.bloodUnits.updateMany(
          { id: { $in: rec.recommendedUnitIds }, status: 'RESERVED' },
          { $set: { status: 'IN_TRANSIT', updatedAt: now } }
        );
        await dbConnection.collections.inventoryMovements.insertMany(
          rec.recommendedUnitIds.map((unitId) => ({
            id: randomUUID(),
            unitId,
            organizationId: rec.sourceOrganizationId,
            movementType: 'TRANSFER_OUT' as const,
            previousStatus: 'RESERVED' as const,
            newStatus: 'IN_TRANSIT' as const,
            performedByUserId: request.user.userId,
            relatedRequestId: rec.requestId,
            relatedTransferId: rec.id,
            reason: request.body.notes ?? 'Dispatched for inter-facility transfer',
            occurredAt: now,
          }))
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
              updatedAt: now,
            },
          }
        );
        await dbConnection.collections.inventoryMovements.insertMany(
          rec.recommendedUnitIds.map((unitId) => ({
            id: randomUUID(),
            unitId,
            organizationId: rec.destinationOrganizationId,
            movementType: 'TRANSFER_IN' as const,
            previousStatus: 'IN_TRANSIT' as const,
            newStatus: 'AVAILABLE' as const,
            performedByUserId: request.user.userId,
            relatedRequestId: rec.requestId,
            relatedTransferId: rec.id,
            reason: request.body.notes ?? 'Received at destination facility',
            occurredAt: now,
          }))
        );
        await dbConnection.collections.bloodRequests.updateOne(
          { id: rec.requestId },
          { $set: { status: 'FULFILLED', updatedAt: now } }
        );
      } else if (nextStatus === 'CANCELLED' || nextStatus === 'FAILED') {
        // Release units back to AVAILABLE at source organization so failed transfers never orphan stock
        await dbConnection.collections.bloodUnits.updateMany(
          { id: { $in: rec.recommendedUnitIds }, status: { $in: ['RESERVED', 'IN_TRANSIT'] } },
          {
            $set: {
              organizationId: rec.sourceOrganizationId,
              status: 'AVAILABLE',
              reservedForRequestId: null,
              updatedAt: now,
            },
          }
        );
        await dbConnection.collections.inventoryMovements.insertMany(
          rec.recommendedUnitIds.map((unitId) => ({
            id: randomUUID(),
            unitId,
            organizationId: rec.sourceOrganizationId,
            movementType: 'RESERVATION_RELEASE' as const,
            previousStatus: rec.transferStatus === 'IN_TRANSIT' ? ('IN_TRANSIT' as const) : ('RESERVED' as const),
            newStatus: 'AVAILABLE' as const,
            performedByUserId: request.user.userId,
            relatedRequestId: rec.requestId,
            relatedTransferId: rec.id,
            reason: request.body.notes ?? `Transfer ${nextStatus.toLowerCase()}`,
            occurredAt: now,
          }))
        );
      }

      const updated = await dbConnection.collections.recommendations.findOneAndUpdate(
        { id: rec.id },
        { $set: { transferStatus: nextStatus, updatedAt: now } },
        { returnDocument: 'after' }
      );
      if (!updated) {
        return reply.code(404).send({
          error: { code: 'RECOMMENDATION_NOT_FOUND', message: 'Transfer not found.' },
        });
      }

      broadcast({ type: 'transfer.updated', payload: { recommendationId: rec.id, transferStatus: nextStatus } });
      return updated;
    }
  );
}
