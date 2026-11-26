import {
  AlertSeveritySchema,
  AlertTypeSchema,
  BloodComponentSchema,
  BloodGroupSchema,
  DataSourceSchema,
  ForecastHorizonSchema,
  GeoCoordinatesSchema,
  IsoDateTimeSchema,
  OrganizationTypeSchema,
  RequestStatusSchema,
  RiskLevelSchema,
  ScreeningStatusSchema,
  TransferStatusSchema,
  UnitStatusSchema,
  UserRoleSchema,
} from '@bloodnet/validators';
import { z } from 'zod';

export const HealthCheckResponseSchema = z.object({
  status: z.enum(['ok', 'degraded']),
  service: z.string(),
  version: z.string(),
  timestamp: IsoDateTimeSchema,
  dependencies: z.object({
    mongodb: z.enum(['connected', 'disconnected', 'not_configured']),
  }),
});
export type HealthCheckResponse = z.infer<typeof HealthCheckResponseSchema>;

export const ApiErrorResponseSchema = z.object({
  error: z.object({
    code: z.string(),
    message: z.string(),
    details: z.record(z.string(), z.unknown()).optional(),
  }),
});
export type ApiErrorResponse = z.infer<typeof ApiErrorResponseSchema>;

export const OrganizationDtoSchema = z.object({
  id: z.string(),
  name: z.string(),
  type: OrganizationTypeSchema,
  address: z.string(),
  city: z.string(),
  state: z.string(),
  coordinates: GeoCoordinatesSchema.nullable(),
  contactEmail: z.email(),
  contactPhone: z.string(),
  isActive: z.boolean(),
  isSimulated: z.boolean(),
  createdAt: IsoDateTimeSchema,
  updatedAt: IsoDateTimeSchema,
});
export type OrganizationDto = z.infer<typeof OrganizationDtoSchema>;

export const BloodUnitDtoSchema = z.object({
  id: z.string(),
  unitCode: z.string(),
  organizationId: z.string(),
  bloodGroup: BloodGroupSchema,
  component: BloodComponentSchema,
  status: UnitStatusSchema,
  screeningStatus: ScreeningStatusSchema,
  collectedAt: IsoDateTimeSchema,
  expiresAt: IsoDateTimeSchema,
  storageLocation: z.string(),
  volumeMl: z.number(),
  reservedForRequestId: z.string().nullable(),
  dataSource: DataSourceSchema,
  createdAt: IsoDateTimeSchema,
  updatedAt: IsoDateTimeSchema,
});
export type BloodUnitDto = z.infer<typeof BloodUnitDtoSchema>;

export const InventoryMovementDtoSchema = z.object({
  id: z.string(),
  unitId: z.string(),
  organizationId: z.string(),
  movementType: z.string(),
  previousStatus: UnitStatusSchema.nullable(),
  newStatus: UnitStatusSchema,
  performedByUserId: z.string(),
  relatedRequestId: z.string().nullable(),
  relatedTransferId: z.string().nullable(),
  reason: z.string(),
  occurredAt: IsoDateTimeSchema,
});
export type InventoryMovementDto = z.infer<typeof InventoryMovementDtoSchema>;

export const ConsumptionRecordDtoSchema = z.object({
  id: z.string(),
  organizationId: z.string(),
  bloodGroup: BloodGroupSchema,
  component: BloodComponentSchema,
  quantityUnits: z.number(),
  consumedAt: IsoDateTimeSchema,
  dataSource: DataSourceSchema,
  notes: z.string().optional(),
  createdAt: IsoDateTimeSchema,
});
export type ConsumptionRecordDto = z.infer<typeof ConsumptionRecordDtoSchema>;

export const BloodRequestDtoSchema = z.object({
  id: z.string(),
  requestingOrganizationId: z.string(),
  bloodGroup: BloodGroupSchema,
  component: BloodComponentSchema,
  quantityUnits: z.number().int().positive(),
  requiredBy: IsoDateTimeSchema,
  status: RequestStatusSchema,
  priority: z.enum(['EMERGENCY', 'URGENT', 'ROUTINE']),
  createdByUserId: z.string(),
  isSimulated: z.boolean(),
  createdAt: IsoDateTimeSchema,
  updatedAt: IsoDateTimeSchema,
});
export type BloodRequestDto = z.infer<typeof BloodRequestDtoSchema>;

export const TransferRecommendationDtoSchema = z.object({
  id: z.string(),
  requestId: z.string(),
  sourceOrganizationId: z.string(),
  destinationOrganizationId: z.string(),
  bloodGroup: BloodGroupSchema,
  component: BloodComponentSchema,
  recommendedUnitIds: z.array(z.string()),
  quantityUnits: z.number().int().positive(),
  transferStatus: TransferStatusSchema,
  distanceKm: z.number().nullable(),
  compatibilityTier: z.enum([
    'EXACT',
    'COMPATIBLE_ALTERNATIVE',
    'REVIEW_REQUIRED',
    'INCOMPATIBLE',
  ]),
  clinicalWarnings: z.array(z.string()),
  rationale: z.string(),
  approvedByUserId: z.string().nullable(),
  createdAt: IsoDateTimeSchema,
  updatedAt: IsoDateTimeSchema,
});
export type TransferRecommendationDto = z.infer<typeof TransferRecommendationDtoSchema>;

export const UserSummaryDtoSchema = z.object({
  id: z.string(),
  email: z.email(),
  fullName: z.string(),
  role: UserRoleSchema,
  organizationId: z.string().nullable(),
  isActive: z.boolean(),
});
export type UserSummaryDto = z.infer<typeof UserSummaryDtoSchema>;

export const AuthTokenResponseSchema = z.object({
  accessToken: z.string(),
  tokenType: z.literal('Bearer'),
  expiresInSeconds: z.number().int().positive(),
  user: UserSummaryDtoSchema,
});
export type AuthTokenResponse = z.infer<typeof AuthTokenResponseSchema>;

export const MlConsumptionPointSchema = z.object({
  date: z.string(),
  quantityUnits: z.number().nonnegative(),
});

export const MlForecastRequestSchema = z.object({
  organizationId: z.string(),
  bloodGroup: BloodGroupSchema,
  component: BloodComponentSchema,
  horizon: ForecastHorizonSchema,
  history: z.array(MlConsumptionPointSchema),
  isSimulated: z.boolean().default(false),
});
export type MlForecastRequest = z.infer<typeof MlForecastRequestSchema>;

export const MlForecastResponseSchema = z.object({
  organizationId: z.string(),
  bloodGroup: BloodGroupSchema,
  component: BloodComponentSchema,
  horizon: ForecastHorizonSchema,
  predictedDemandUnits: z.number().nonnegative(),
  dailyForecast: z.array(z.number().nonnegative()).optional(),
  confidenceLower: z.number().nonnegative(),
  confidenceUpper: z.number().nonnegative(),
  modelName: z.string(),
  modelVersion: z.string(),
  dataPointsUsed: z.number().int().nonnegative(),
  insufficientData: z.boolean(),
  metrics: z
    .object({
      mae: z.number().nonnegative(),
      rmse: z.number().nonnegative(),
      wape: z.number().nonnegative(),
      forecastBias: z.number(),
    })
    .nullable(),
  isSimulated: z.boolean(),
  generatedAt: IsoDateTimeSchema,
});
export type MlForecastResponse = z.infer<typeof MlForecastResponseSchema>;

export const PredictionDtoSchema = MlForecastResponseSchema.extend({
  id: z.string(),
  validUntil: IsoDateTimeSchema,
});
export type PredictionDto = z.infer<typeof PredictionDtoSchema>;

export const ShortageRiskDtoSchema = z.object({
  id: z.string(),
  organizationId: z.string(),
  bloodGroup: BloodGroupSchema,
  component: BloodComponentSchema,
  horizon: ForecastHorizonSchema,
  riskLevel: RiskLevelSchema,
  eligibleSupplyUnits: z.number().int().nonnegative(),
  reservedUnits: z.number().int().nonnegative(),
  incomingUnits: z.number().int().nonnegative(),
  projectedDemandUnits: z.number().nonnegative(),
  netBalanceUnits: z.number(),
  predictionId: z.string().nullable(),
  explanationSummary: z.string(),
  calculatedAt: IsoDateTimeSchema,
});
export type ShortageRiskDto = z.infer<typeof ShortageRiskDtoSchema>;

export const AlertDtoSchema = z.object({
  id: z.string(),
  dedupeKey: z.string(),
  organizationId: z.string(),
  alertType: AlertTypeSchema,
  severity: AlertSeveritySchema,
  bloodGroup: BloodGroupSchema.nullable(),
  component: BloodComponentSchema.nullable(),
  title: z.string(),
  message: z.string(),
  isRead: z.boolean(),
  isResolved: z.boolean(),
  createdAt: IsoDateTimeSchema,
  resolvedAt: IsoDateTimeSchema.nullable(),
});
export type AlertDto = z.infer<typeof AlertDtoSchema>;

export const AuditLogDtoSchema = z.object({
  id: z.string(),
  actorUserId: z.string(),
  actorRole: UserRoleSchema,
  organizationId: z.string().nullable(),
  action: z.string(),
  resourceType: z.string(),
  resourceId: z.string(),
  metadata: z.record(z.string(), z.unknown()),
  occurredAt: IsoDateTimeSchema,
});
export type AuditLogDto = z.infer<typeof AuditLogDtoSchema>;

export const DashboardSummaryDtoSchema = z.object({
  totalOrganizations: z.number().int().nonnegative(),
  totalAvailableUnits: z.number().int().nonnegative(),
  expiringSoonUnits: z.number().int().nonnegative(),
  criticalRiskCount: z.number().int().nonnegative(),
  highRiskCount: z.number().int().nonnegative(),
  unreadAlertsCount: z.number().int().nonnegative(),
  pendingRequestsCount: z.number().int().nonnegative(),
  activeTransfersCount: z.number().int().nonnegative(),
  lastUpdatedAt: IsoDateTimeSchema,
});
export type DashboardSummaryDto = z.infer<typeof DashboardSummaryDtoSchema>;

export const AssistantToolTraceSchema = z.object({
  name: z.string(),
  summary: z.string(),
  mutated: z.boolean().default(false),
});
export type AssistantToolTrace = z.infer<typeof AssistantToolTraceSchema>;

export const AssistantResponseDtoSchema = z.object({
  source: z.enum(['OPENROUTER', 'MISTRAL', 'SLM', 'DETERMINISTIC_FALLBACK']),
  model: z.string().nullable(),
  answer: z.string(),
  disclaimer: z.string(),
  groundedCounts: z.object({
    organizations: z.number().int().nonnegative(),
    eligibleUnits: z.number().int().nonnegative(),
    criticalRisks: z.number().int().nonnegative(),
    highRisks: z.number().int().nonnegative(),
  }),
  toolsUsed: z.array(AssistantToolTraceSchema).default([]),
  mutated: z.boolean().default(false),
});
export type AssistantResponseDto = z.infer<typeof AssistantResponseDtoSchema>;

export const WorkerHealthDtoSchema = z.object({
  status: z.enum(['online', 'stale', 'not_detected']),
  workerId: z.string().nullable(),
  lastHeartbeatAt: IsoDateTimeSchema.nullable(),
  pendingEventsCount: z.number().int().nonnegative(),
  queuedJobsCount: z.number().int().nonnegative(),
  failedJobsCount: z.number().int().nonnegative(),
});
export type WorkerHealthDto = z.infer<typeof WorkerHealthDtoSchema>;

export const DOMAIN_EVENT_TYPES = [
  'blood.unit.registered',
  'blood.unit.status_changed',
  'blood.consumption.recorded',
  'blood.request.created',
  'forecast.refresh_requested',
  'expiry.scan_requested',
] as const;
export type DomainEventType = (typeof DOMAIN_EVENT_TYPES)[number];

export const WORKER_JOB_TYPES = [
  'GENERATE_FORECAST',
  'EVALUATE_SHORTAGE_RISK',
  'SCAN_EXPIRING_UNITS',
  'RECONCILE_EVENTS',
] as const;
export type WorkerJobType = (typeof WORKER_JOB_TYPES)[number];
