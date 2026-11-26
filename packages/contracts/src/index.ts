import {
  BloodComponentSchema,
  BloodGroupSchema,
  DataSourceSchema,
  ForecastHorizonSchema,
  GeoCoordinatesSchema,
  IsoDateTimeSchema,
  OrganizationTypeSchema,
  RiskLevelSchema,
  ScreeningStatusSchema,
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
