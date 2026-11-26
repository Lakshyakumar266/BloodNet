import {
  type BloodRequest,
  type BloodUnit,
  evaluateComponentCompatibility,
  haversineDistanceKm,
  isUnitEligibleForSupply,
  type Organization,
  type TransferRecommendation,
} from '@bloodnet/types';
import { randomUUID } from 'node:crypto';

export interface CandidateMatchResult {
  recommendation: TransferRecommendation;
  score: number;
}

/**
 * Deterministic cross-organization matching engine.
 * Ranks candidate source facilities by component-specific clinical compatibility tier,
 * FEFO remaining shelf life, available quantity, and haversine distance.
 */
export function buildTransferRecommendations(params: {
  request: BloodRequest;
  destinationOrg: Organization;
  organizations: readonly Organization[];
  units: readonly BloodUnit[];
  referenceTime?: Date;
}): TransferRecommendation[] {
  const {
    request,
    destinationOrg,
    organizations,
    units,
    referenceTime = new Date(),
  } = params;

  const orgMap = new Map(organizations.map((org) => [org.id, org]));
  const eligibleUnitsByOrg = new Map<string, BloodUnit[]>();

  // Minimum 12h remaining shelf life so units do not expire mid-transit
  for (const unit of units) {
    if (unit.organizationId === request.requestingOrganizationId) continue;
    if (unit.component !== request.component) continue;
    if (!isUnitEligibleForSupply(unit, referenceTime, 12)) continue;

    const org = orgMap.get(unit.organizationId);
    if (!org || !org.isActive) continue;

    const compat = evaluateComponentCompatibility(
      request.component,
      unit.bloodGroup,
      request.bloodGroup
    );
    if (!compat.compatible) continue;

    const list = eligibleUnitsByOrg.get(org.id) ?? [];
    list.push(unit);
    eligibleUnitsByOrg.set(org.id, list);
  }

  const candidates: CandidateMatchResult[] = [];
  const nowIso = referenceTime.toISOString();

  for (const [sourceOrgId, orgUnits] of eligibleUnitsByOrg.entries()) {
    const sourceOrg = orgMap.get(sourceOrgId);
    if (!sourceOrg) continue;

    // Group or sort units by compatibility rank descending, then FEFO (earliest valid expiry first)
    const scoredUnits = orgUnits
      .map((unit) => ({
        unit,
        compat: evaluateComponentCompatibility(
          request.component,
          unit.bloodGroup,
          request.bloodGroup
        ),
      }))
      .sort((a, b) => {
        if (b.compat.rankScore !== a.compat.rankScore) {
          return b.compat.rankScore - a.compat.rankScore;
        }
        return new Date(a.unit.expiresAt).getTime() - new Date(b.unit.expiresAt).getTime();
      });

    const selected = scoredUnits.slice(0, request.quantityUnits);
    if (selected.length === 0) continue;

    const first = selected[0];
    if (!first) continue;

    const distanceKm =
      sourceOrg.coordinates && destinationOrg.coordinates
        ? haversineDistanceKm(sourceOrg.coordinates, destinationOrg.coordinates)
        : null;

    const worstTier = selected.some((s) => s.compat.tier === 'REVIEW_REQUIRED')
      ? 'REVIEW_REQUIRED'
      : selected.some((s) => s.compat.tier === 'COMPATIBLE_ALTERNATIVE')
        ? 'COMPATIBLE_ALTERNATIVE'
        : 'EXACT';

    const warnings = Array.from(new Set(selected.flatMap((s) => s.compat.warnings)));
    const fulfillsFull = selected.length >= request.quantityUnits;
    const distancePenalty = distanceKm !== null ? Math.min(40, distanceKm / 50) : 20;
    const compositeScore =
      first.compat.rankScore + (fulfillsFull ? 25 : selected.length * 2) - distancePenalty;

    const rationale = [
      `Selected ${selected.length}/${request.quantityUnits} eligible ${request.component} unit(s) via FEFO from ${sourceOrg.name}.`,
      `Compatibility tier: ${worstTier}.`,
      distanceKm !== null
        ? `Straight-line distance: ${distanceKm} km.`
        : 'Distance unavailable (missing coordinates).',
      first.compat.disclaimer,
    ].join(' ');

    candidates.push({
      score: compositeScore,
      recommendation: {
        id: randomUUID(),
        requestId: request.id,
        sourceOrganizationId: sourceOrg.id,
        destinationOrganizationId: destinationOrg.id,
        bloodGroup: request.bloodGroup,
        component: request.component,
        recommendedUnitIds: selected.map((s) => s.unit.id),
        quantityUnits: selected.length,
        transferStatus: 'AWAITING_APPROVAL',
        distanceKm,
        compatibilityTier: worstTier,
        clinicalWarnings: warnings,
        rationale,
        approvedByUserId: null,
        createdAt: nowIso,
        updatedAt: nowIso,
      },
    });
  }

  return candidates.sort((a, b) => b.score - a.score).map((c) => c.recommendation);
}
