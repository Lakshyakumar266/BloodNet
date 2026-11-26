import {
  ALERT_SEVERITIES,
  ALERT_TYPES,
  BLOOD_COMPONENTS,
  BLOOD_GROUPS,
  DATA_SOURCES,
  FORECAST_HORIZONS,
  ORGANIZATION_TYPES,
  REQUEST_STATUSES,
  RISK_LEVELS,
  SCREENING_STATUSES,
  TRANSFER_STATUSES,
  UNIT_STATUSES,
  USER_ROLES,
} from '@bloodnet/types';
import { z } from 'zod';

export const BloodGroupSchema = z.enum(BLOOD_GROUPS);
export const BloodComponentSchema = z.enum(BLOOD_COMPONENTS);
export const UnitStatusSchema = z.enum(UNIT_STATUSES);
export const ScreeningStatusSchema = z.enum(SCREENING_STATUSES);
export const UserRoleSchema = z.enum(USER_ROLES);
export const OrganizationTypeSchema = z.enum(ORGANIZATION_TYPES);
export const RiskLevelSchema = z.enum(RISK_LEVELS);
export const RequestStatusSchema = z.enum(REQUEST_STATUSES);
export const TransferStatusSchema = z.enum(TRANSFER_STATUSES);
export const AlertTypeSchema = z.enum(ALERT_TYPES);
export const AlertSeveritySchema = z.enum(ALERT_SEVERITIES);
export const DataSourceSchema = z.enum(DATA_SOURCES);
export const ForecastHorizonSchema = z.enum(FORECAST_HORIZONS);

export const IsoDateTimeSchema = z.iso.datetime();

export const GeoCoordinatesSchema = z.object({
  latitude: z.number().min(-90).max(90),
  longitude: z.number().min(-180).max(180),
});

export const CreateOrganizationSchema = z.object({
  name: z.string().trim().min(2).max(160),
  type: OrganizationTypeSchema,
  address: z.string().trim().min(4).max(300),
  city: z.string().trim().min(2).max(100),
  state: z.string().trim().min(2).max(100),
  coordinates: GeoCoordinatesSchema.nullable().default(null),
  contactEmail: z.email(),
  contactPhone: z.string().trim().min(6).max(30),
  isSimulated: z.boolean().default(false),
});

export const UpdateOrganizationSchema = CreateOrganizationSchema.partial().extend({
  isActive: z.boolean().optional(),
});

export const RegisterBloodUnitSchema = z.object({
  unitCode: z.string().trim().min(3).max(64),
  organizationId: z.string().min(1),
  bloodGroup: BloodGroupSchema,
  component: BloodComponentSchema,
  screeningStatus: ScreeningStatusSchema.default('PENDING'),
  collectedAt: IsoDateTimeSchema,
  expiresAt: IsoDateTimeSchema,
  storageLocation: z.string().trim().min(1).max(120),
  volumeMl: z.number().positive().max(1000),
  dataSource: DataSourceSchema.default('ACTUAL'),
});

export const UpdateBloodUnitStatusSchema = z.object({
  status: UnitStatusSchema,
  reason: z.string().trim().min(2).max(300),
  relatedRequestId: z.string().min(1).nullable().optional(),
  relatedTransferId: z.string().min(1).nullable().optional(),
});

export const RecordConsumptionSchema = z.object({
  organizationId: z.string().min(1),
  bloodGroup: BloodGroupSchema,
  component: BloodComponentSchema,
  quantityUnits: z.number().int().positive().max(10000),
  consumedAt: IsoDateTimeSchema,
  dataSource: DataSourceSchema.default('ACTUAL'),
  notes: z.string().trim().max(500).optional(),
});

export const CreateBloodRequestSchema = z.object({
  requestingOrganizationId: z.string().min(1),
  bloodGroup: BloodGroupSchema,
  component: BloodComponentSchema,
  quantityUnits: z.number().int().positive().max(500),
  requiredBy: IsoDateTimeSchema,
  priority: z.enum(['EMERGENCY', 'URGENT', 'ROUTINE']).default('URGENT'),
  isSimulated: z.boolean().default(false),
});

export const LoginRequestSchema = z.object({
  email: z.email(),
  password: z.string().min(6).max(128),
});

export const CreateUserSchema = z.object({
  email: z.email(),
  fullName: z.string().trim().min(2).max(120),
  role: UserRoleSchema,
  organizationId: z.string().min(1).nullable().default(null),
  password: z.string().min(8).max(128),
});

export const UpdateUserSchema = z.object({
  fullName: z.string().trim().min(2).max(120).optional(),
  role: UserRoleSchema.optional(),
  organizationId: z.string().min(1).nullable().optional(),
  isActive: z.boolean().optional(),
});

export const RecommendationDecisionSchema = z.object({
  decision: z.enum(['APPROVE', 'REJECT']),
  notes: z.string().trim().max(500).optional(),
});

export const UpdateTransferStatusSchema = z.object({
  transferStatus: z.enum(['IN_TRANSIT', 'RECEIVED', 'CANCELLED', 'FAILED']),
  notes: z.string().trim().max(500).optional(),
});

export const TriggerForecastSchema = z.object({
  organizationId: z.string().min(1).optional(),
  bloodGroup: BloodGroupSchema.optional(),
  component: BloodComponentSchema.optional(),
  horizon: ForecastHorizonSchema.default('72H'),
});

export const SimulateSpikeSchema = z.object({
  organizationId: z.string().min(1),
  bloodGroup: BloodGroupSchema.default('O-'),
  component: BloodComponentSchema.default('RBC'),
  spikeUnits: z.number().int().min(1).max(200).default(14),
});

export const ImportConsumptionSchema = z.object({
  items: z.array(RecordConsumptionSchema).min(1).max(500),
});

export const ChatMessageInputSchema = z.object({
  role: z.enum(['user', 'assistant']),
  content: z.string().trim().min(1).max(4000),
});

export const AssistantQuerySchema = z.object({
  question: z.string().trim().min(2).max(1200),
  organizationId: z.string().min(1).optional(),
  history: z.array(ChatMessageInputSchema).max(12).optional(),
});

export function validateUnitExpiryWindow(collectedAt: string, expiresAt: string): boolean {
  return new Date(expiresAt).getTime() > new Date(collectedAt).getTime();
}
