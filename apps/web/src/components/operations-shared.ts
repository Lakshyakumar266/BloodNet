import type {
  BloodRequestDto,
  BloodUnitDto,
  ConsumptionRecordDto,
  DashboardSummaryDto,
  InventoryMovementDto,
  OrganizationDto,
  PredictionDto,
  ShortageRiskDto,
  TransferRecommendationDto,
  UserSummaryDto,
} from '@bloodnet/contracts';
import type { RiskLevel, TransferStatus, UnitStatus } from '@bloodnet/types';

export interface WorkspaceState {
  user: UserSummaryDto;
  summary: DashboardSummaryDto | null;
  organizations: OrganizationDto[];
  units: BloodUnitDto[];
  movements: InventoryMovementDto[];
  consumption: ConsumptionRecordDto[];
  requests: BloodRequestDto[];
  recommendations: TransferRecommendationDto[];
  predictions: PredictionDto[];
  risks: ShortageRiskDto[];
}

export type RequestPriority = BloodRequestDto['priority'];

export function riskBadgeVariant(level: RiskLevel): 'critical' | 'high' | 'moderate' | 'healthy' {
  if (level === 'CRITICAL') return 'critical';
  if (level === 'HIGH') return 'high';
  if (level === 'MODERATE') return 'moderate';
  return 'healthy';
}

export function statusBadgeVariant(
  status: UnitStatus
): 'healthy' | 'high' | 'moderate' | 'critical' | 'secondary' {
  if (status === 'AVAILABLE') return 'healthy';
  if (status === 'RESERVED' || status === 'REQUESTED') return 'high';
  if (status === 'IN_TRANSIT') return 'moderate';
  if (status === 'EXPIRED' || status === 'DISCARDED' || status === 'QUARANTINED') return 'critical';
  return 'secondary';
}

export function priorityBadgeVariant(priority: RequestPriority): 'critical' | 'high' | 'secondary' {
  if (priority === 'EMERGENCY') return 'critical';
  if (priority === 'URGENT') return 'high';
  return 'secondary';
}

export function transferBadgeVariant(
  status: TransferStatus
): 'healthy' | 'high' | 'moderate' | 'critical' | 'secondary' {
  if (status === 'RECEIVED' || status === 'APPROVED') return 'healthy';
  if (status === 'IN_TRANSIT') return 'moderate';
  if (status === 'PROPOSED' || status === 'AWAITING_APPROVAL') return 'high';
  if (status === 'FAILED' || status === 'CANCELLED') return 'critical';
  return 'secondary';
}

export function formatRiskLabel(level: RiskLevel): string {
  const map: Record<RiskLevel, string> = {
    CRITICAL: 'Critical shortage',
    HIGH: 'High risk',
    MODERATE: 'Watch',
    LOW: 'Healthy',
  };
  return map[level];
}

export function formatTransferLabel(status: TransferStatus): string {
  const map: Record<TransferStatus, string> = {
    PROPOSED: 'Suggested match',
    AWAITING_APPROVAL: 'Needs approval',
    APPROVED: 'Approved',
    IN_TRANSIT: 'In transit',
    RECEIVED: 'Delivered',
    CANCELLED: 'Cancelled',
    FAILED: 'Failed',
  };
  return map[status];
}

export function getGreeting(): string {
  const hour = new Date().getHours();
  if (hour < 12) return 'Good morning';
  if (hour < 17) return 'Good afternoon';
  return 'Good evening';
}

export function formatGreetingName(fullName: string): string {
  const parts = fullName.trim().split(/\s+/);
  if (parts.length > 1 && /^(dr|mr|mrs|ms|prof)\.?$/i.test(parts[0] ?? '')) {
    return `${parts[0]} ${parts[1]}`;
  }
  return parts[0] ?? 'Coordinator';
}
