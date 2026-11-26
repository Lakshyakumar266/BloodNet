import { runForecastAndRiskForCombo, upsertLogicalAlert } from '@bloodnet/database';
import type { LlmToolExecutionResult } from '@bloodnet/llm';
import {
  type BloodComponent,
  type BloodGroup,
  COMPONENT_STORAGE_STANDARDS,
  canTransitionRequestStatus,
  canTransitionTransferStatus,
} from '@bloodnet/types';
import { randomUUID } from 'node:crypto';
import { canAccessOrganization } from '../auth.js';
import { buildTransferRecommendations } from '../matching.js';
import { emitOutboxEvent, writeAuditLog } from '../routes/helpers.js';
import { hasRole, resolveOrganization } from './helpers.js';
import type { AssistantToolContext } from './tool-definitions.js';

export async function executeWriteTool(
  ctx: AssistantToolContext,
  name: string,
  args: Record<string, unknown>,
  now: Date
): Promise<LlmToolExecutionResult | null> {
  const { dbConnection, user, env, broadcast } = ctx;
  const nowIso = now.toISOString();

  if (name === 'create_blood_request') {
    if (!hasRole(user, 'NETWORK_ADMIN', 'ORGANIZATION_ADMIN', 'MEDICAL_COORDINATOR', 'INVENTORY_OPERATOR')) {
      return { summary: 'Permission denied', output: { error: 'Role cannot raise blood requests.' } };
    }
    const org = await resolveOrganization(
      dbConnection,
      user,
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
        .find({ status: 'AVAILABLE', screeningStatus: 'CLEARED', reservedForRequestId: null })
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
    if (!hasRole(user, 'NETWORK_ADMIN', 'ORGANIZATION_ADMIN', 'MEDICAL_COORDINATOR')) {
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
    if (!hasRole(user, 'NETWORK_ADMIN', 'ORGANIZATION_ADMIN', 'MEDICAL_COORDINATOR', 'INVENTORY_OPERATOR')) {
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
    if (!hasRole(user, 'NETWORK_ADMIN', 'ORGANIZATION_ADMIN', 'INVENTORY_OPERATOR')) {
      return { summary: 'Permission denied', output: { error: 'Role cannot register inventory units.' } };
    }
    const org = await resolveOrganization(
      dbConnection,
      user,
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
    if (!hasRole(user, 'NETWORK_ADMIN', 'ORGANIZATION_ADMIN', 'INVENTORY_OPERATOR', 'MEDICAL_COORDINATOR')) {
      return { summary: 'Permission denied', output: { error: 'Role cannot log blood usage.' } };
    }
    const org = await resolveOrganization(
      dbConnection,
      user,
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
    await Promise.all(
      (['24H', '72H', '7D'] as const).map((horizon) =>
        runForecastAndRiskForCombo({
          collections: dbConnection.collections,
          mlServiceUrl: env.ML_SERVICE_URL,
          mlTimeoutMs: env.ML_REQUEST_TIMEOUT_MS,
          organizationId: org.id,
          organizationName: org.name,
          bloodGroup: record.bloodGroup,
          component: record.component,
          horizon,
        })
      )
    );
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
    if (!hasRole(user, 'NETWORK_ADMIN', 'ORGANIZATION_ADMIN', 'MEDICAL_COORDINATOR')) {
      return { summary: 'Permission denied', output: { error: 'Role cannot run forecasts.' } };
    }
    const org = typeof args.organizationQuery === 'string'
      ? await resolveOrganization(dbConnection, user, args.organizationQuery)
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
      const results = await Promise.all(
        combos.map((c) =>
          runForecastAndRiskForCombo({
            collections: dbConnection.collections,
            mlServiceUrl: env.ML_SERVICE_URL,
            mlTimeoutMs: env.ML_REQUEST_TIMEOUT_MS,
            organizationId: targetOrg.id,
            organizationName: targetOrg.name,
            bloodGroup: c._id.bloodGroup,
            component: c._id.component,
            horizon,
          })
        )
      );
      forecastsGenerated += results.length;
      alertsCreated += results.filter((r) => r.alertCreated).length;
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

  return null;
}
