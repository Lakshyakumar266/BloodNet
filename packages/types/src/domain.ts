export const BLOOD_GROUPS = [
  'O-',
  'O+',
  'A-',
  'A+',
  'B-',
  'B+',
  'AB-',
  'AB+',
] as const;
export type BloodGroup = (typeof BLOOD_GROUPS)[number];

export const BLOOD_COMPONENTS = ['RBC', 'PLASMA', 'PLATELETS'] as const;
export type BloodComponent = (typeof BLOOD_COMPONENTS)[number];

export const UNIT_STATUSES = [
  'AVAILABLE',
  'RESERVED',
  'REQUESTED',
  'IN_TRANSIT',
  'ISSUED',
  'EXPIRED',
  'DISCARDED',
  'QUARANTINED',
] as const;
export type UnitStatus = (typeof UNIT_STATUSES)[number];

export const SCREENING_STATUSES = [
  'PENDING',
  'CLEARED',
  'REACTIVE',
  'INCONCLUSIVE',
] as const;
export type ScreeningStatus = (typeof SCREENING_STATUSES)[number];

export const USER_ROLES = [
  'NETWORK_ADMIN',
  'ORGANIZATION_ADMIN',
  'INVENTORY_OPERATOR',
  'MEDICAL_COORDINATOR',
] as const;
export type UserRole = (typeof USER_ROLES)[number];

export const ORGANIZATION_TYPES = ['HOSPITAL', 'BLOOD_BANK'] as const;
export type OrganizationType = (typeof ORGANIZATION_TYPES)[number];

export const RISK_LEVELS = ['CRITICAL', 'HIGH', 'MODERATE', 'LOW'] as const;
export type RiskLevel = (typeof RISK_LEVELS)[number];

export const REQUEST_STATUSES = [
  'PENDING',
  'UNDER_REVIEW',
  'MATCHED',
  'APPROVED',
  'REJECTED',
  'FULFILLED',
  'CANCELLED',
  'EXPIRED',
] as const;
export type RequestStatus = (typeof REQUEST_STATUSES)[number];

export const TRANSFER_STATUSES = [
  'PROPOSED',
  'AWAITING_APPROVAL',
  'APPROVED',
  'IN_TRANSIT',
  'RECEIVED',
  'CANCELLED',
  'FAILED',
] as const;
export type TransferStatus = (typeof TRANSFER_STATUSES)[number];

export const ALERT_TYPES = [
  'CRITICAL_SHORTAGE',
  'HIGH_SHORTAGE_RISK',
  'LOW_INVENTORY',
  'APPROACHING_EXPIRY',
  'NEW_BLOOD_REQUEST',
  'TRANSFER_REQUEST',
  'TRANSFER_STATUS_UPDATE',
  'FORECAST_UPDATE',
  'INVENTORY_DISCREPANCY',
] as const;
export type AlertType = (typeof ALERT_TYPES)[number];

export const ALERT_SEVERITIES = ['CRITICAL', 'HIGH', 'MEDIUM', 'LOW', 'INFO'] as const;
export type AlertSeverity = (typeof ALERT_SEVERITIES)[number];

export const DATA_SOURCES = ['ACTUAL', 'SIMULATED', 'ESTIMATED'] as const;
export type DataSourceType = (typeof DATA_SOURCES)[number];

export const FORECAST_HORIZONS = ['24H', '72H', '7D'] as const;
export type ForecastHorizon = (typeof FORECAST_HORIZONS)[number];

export const MOVEMENT_TYPES = [
  'STOCK_ADDITION',
  'STOCK_REMOVAL',
  'RESERVATION',
  'RESERVATION_RELEASE',
  'TRANSFER_OUT',
  'TRANSFER_IN',
  'ISSUED',
  'EXPIRED',
  'DISCARDED',
  'QUARANTINED',
] as const;
export type MovementType = (typeof MOVEMENT_TYPES)[number];

export interface GeoCoordinates {
  latitude: number;
  longitude: number;
}

export interface Organization {
  id: string;
  name: string;
  type: OrganizationType;
  address: string;
  city: string;
  state: string;
  coordinates: GeoCoordinates | null;
  contactEmail: string;
  contactPhone: string;
  isActive: boolean;
  isSimulated: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface User {
  id: string;
  email: string;
  fullName: string;
  role: UserRole;
  organizationId: string | null;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface BloodUnit {
  id: string;
  unitCode: string;
  organizationId: string;
  bloodGroup: BloodGroup;
  component: BloodComponent;
  status: UnitStatus;
  screeningStatus: ScreeningStatus;
  collectedAt: string;
  expiresAt: string;
  storageLocation: string;
  volumeMl: number;
  reservedForRequestId: string | null;
  dataSource: DataSourceType;
  createdAt: string;
  updatedAt: string;
}

export interface InventoryMovement {
  id: string;
  unitId: string;
  organizationId: string;
  movementType: MovementType;
  previousStatus: UnitStatus | null;
  newStatus: UnitStatus;
  performedByUserId: string;
  relatedRequestId: string | null;
  relatedTransferId: string | null;
  reason: string;
  occurredAt: string;
}

export interface ConsumptionRecord {
  id: string;
  organizationId: string;
  bloodGroup: BloodGroup;
  component: BloodComponent;
  quantityUnits: number;
  consumedAt: string;
  dataSource: DataSourceType;
  notes?: string;
  createdAt: string;
}

export interface BloodRequest {
  id: string;
  requestingOrganizationId: string;
  bloodGroup: BloodGroup;
  component: BloodComponent;
  quantityUnits: number;
  requiredBy: string;
  status: RequestStatus;
  priority: 'EMERGENCY' | 'URGENT' | 'ROUTINE';
  createdByUserId: string;
  isSimulated: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface ForecastEvaluationMetrics {
  mae: number;
  rmse: number;
  wape: number;
  forecastBias: number;
}

export interface PredictionRecord {
  id: string;
  organizationId: string;
  bloodGroup: BloodGroup;
  component: BloodComponent;
  horizon: ForecastHorizon;
  predictedDemandUnits: number;
  dailyForecast?: number[];
  confidenceLower: number;
  confidenceUpper: number;
  modelName: string;
  modelVersion: string;
  dataPointsUsed: number;
  insufficientData: boolean;
  metrics: ForecastEvaluationMetrics | null;
  isSimulated: boolean;
  generatedAt: string;
  validUntil: string;
}

export interface ShortageRisk {
  id: string;
  organizationId: string;
  bloodGroup: BloodGroup;
  component: BloodComponent;
  horizon: ForecastHorizon;
  riskLevel: RiskLevel;
  eligibleSupplyUnits: number;
  reservedUnits: number;
  incomingUnits: number;
  projectedDemandUnits: number;
  netBalanceUnits: number;
  predictionId: string | null;
  explanationSummary: string;
  calculatedAt: string;
}

export interface Alert {
  id: string;
  dedupeKey: string;
  organizationId: string;
  alertType: AlertType;
  severity: AlertSeverity;
  bloodGroup: BloodGroup | null;
  component: BloodComponent | null;
  title: string;
  message: string;
  isRead: boolean;
  isResolved: boolean;
  createdAt: string;
  resolvedAt: string | null;
}

export interface TransferRecommendation {
  id: string;
  requestId: string;
  sourceOrganizationId: string;
  destinationOrganizationId: string;
  bloodGroup: BloodGroup;
  component: BloodComponent;
  recommendedUnitIds: string[];
  quantityUnits: number;
  transferStatus: TransferStatus;
  distanceKm: number | null;
  compatibilityTier: CompatibilityTier;
  clinicalWarnings: string[];
  rationale: string;
  approvedByUserId: string | null;
  createdAt: string;
  updatedAt: string;
}

export type CompatibilityTier =
  | 'EXACT'
  | 'COMPATIBLE_ALTERNATIVE'
  | 'REVIEW_REQUIRED'
  | 'INCOMPATIBLE';

export interface EventRecord<TPayload = Record<string, unknown>> {
  id: string;
  eventType: string;
  idempotencyKey: string;
  organizationId: string | null;
  payload: TPayload;
  status: 'PENDING' | 'PROCESSING' | 'PROCESSED' | 'FAILED';
  attempts: number;
  lastError: string | null;
  occurredAt: string;
  processedAt: string | null;
}

export interface JobRecord<TPayload = Record<string, unknown>> {
  id: string;
  jobType: string;
  idempotencyKey: string;
  payload: TPayload;
  status: 'QUEUED' | 'RUNNING' | 'COMPLETED' | 'FAILED';
  attempts: number;
  maxAttempts: number;
  runAt: string;
  lockedBy: string | null;
  lockedAt: string | null;
  lastError: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface AuditLog {
  id: string;
  actorUserId: string;
  actorRole: UserRole;
  organizationId: string | null;
  action: string;
  resourceType: string;
  resourceId: string;
  metadata: Record<string, unknown>;
  occurredAt: string;
}
