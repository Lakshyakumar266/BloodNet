import type {
  AlertDto,
  ApiErrorResponse,
  AssistantResponseDto,
  AuditLogDto,
  AuthTokenResponse,
  BloodRequestDto,
  BloodUnitDto,
  ConsumptionRecordDto,
  DashboardSummaryDto,
  HealthCheckResponse,
  InventoryMovementDto,
  OrganizationDto,
  PredictionDto,
  ShortageRiskDto,
  TransferRecommendationDto,
  UserSummaryDto,
  WorkerHealthDto,
} from '@bloodnet/contracts';
import type {
  BloodComponent,
  BloodGroup,
  DataSourceType,
  ForecastHorizon,
  OrganizationType,
  UnitStatus,
  UserRole,
} from '@bloodnet/types';

export class BloodNetApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly details?: Record<string, unknown>;

  constructor(status: number, code: string, message: string, details?: Record<string, unknown>) {
    super(message);
    this.name = 'BloodNetApiError';
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export interface BloodNetClientOptions {
  baseUrl: string;
  getToken?: () => string | null;
  fetchImpl?: typeof fetch;
}

export class BloodNetApiClient {
  private readonly baseUrl: string;
  private readonly getToken?: () => string | null;
  private readonly fetchImpl: typeof fetch;

  constructor(options: BloodNetClientOptions) {
    this.baseUrl = options.baseUrl.replace(/\/+$/, '');
    this.getToken = options.getToken;
    this.fetchImpl = options.fetchImpl ?? ((input, init) => globalThis.fetch(input, init));
  }

  private async request<T>(path: string, init: RequestInit = {}): Promise<T> {
    const headers = new Headers(init.headers);
    if (!headers.has('Content-Type') && init.body) {
      headers.set('Content-Type', 'application/json');
    }
    const token = this.getToken?.();
    if (token) {
      headers.set('Authorization', `Bearer ${token}`);
    }

    const response = await this.fetchImpl(`${this.baseUrl}${path}`, {
      ...init,
      headers,
    });

    if (!response.ok) {
      let errorPayload: ApiErrorResponse | null = null;
      try {
        errorPayload = (await response.json()) as ApiErrorResponse;
      } catch {
        // Fallback when response is non-JSON
      }
      throw new BloodNetApiError(
        response.status,
        errorPayload?.error.code ?? 'HTTP_ERROR',
        errorPayload?.error.message ?? `Request failed with status ${response.status}`,
        errorPayload?.error.details
      );
    }

    return (await response.json()) as T;
  }

  getHealth(): Promise<HealthCheckResponse> {
    return this.request<HealthCheckResponse>('/health');
  }

  login(email: string, password: string): Promise<AuthTokenResponse> {
    return this.request<AuthTokenResponse>('/api/v1/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    });
  }

  getCurrentUser(): Promise<UserSummaryDto> {
    return this.request<UserSummaryDto>('/api/v1/auth/me');
  }

  logout(): Promise<{ status: string }> {
    return this.request<{ status: string }>('/api/v1/auth/logout', { method: 'POST' });
  }

  getWorkerHealth(): Promise<WorkerHealthDto> {
    return this.request<WorkerHealthDto>('/api/v1/system/worker-health');
  }

  getDashboardSummary(): Promise<DashboardSummaryDto> {
    return this.request<DashboardSummaryDto>('/api/v1/dashboard/summary');
  }

  listOrganizations(): Promise<{ items: OrganizationDto[] }> {
    return this.request<{ items: OrganizationDto[] }>('/api/v1/organizations');
  }

  createOrganization(payload: {
    name: string;
    type: OrganizationType;
    address: string;
    city: string;
    state: string;
    coordinates: { latitude: number; longitude: number } | null;
    contactEmail: string;
    contactPhone: string;
    isSimulated?: boolean;
  }): Promise<OrganizationDto> {
    return this.request<OrganizationDto>('/api/v1/organizations', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  }

  toggleOrganizationActive(id: string, isActive: boolean): Promise<OrganizationDto> {
    return this.request<OrganizationDto>(`/api/v1/organizations/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify({ isActive }),
    });
  }

  listUsers(): Promise<{ items: UserSummaryDto[] }> {
    return this.request<{ items: UserSummaryDto[] }>('/api/v1/users');
  }

  createUser(payload: {
    email: string;
    fullName: string;
    role: UserRole;
    organizationId: string | null;
    password: string;
  }): Promise<UserSummaryDto> {
    return this.request<UserSummaryDto>('/api/v1/users', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  }

  listBloodUnits(organizationId?: string): Promise<{ items: BloodUnitDto[] }> {
    const query = organizationId ? `?organizationId=${encodeURIComponent(organizationId)}` : '';
    return this.request<{ items: BloodUnitDto[] }>(`/api/v1/inventory/units${query}`);
  }

  getBloodUnit(unitId: string): Promise<BloodUnitDto> {
    return this.request<BloodUnitDto>(`/api/v1/inventory/units/${encodeURIComponent(unitId)}`);
  }

  registerBloodUnit(payload: {
    unitCode: string;
    organizationId: string;
    bloodGroup: BloodGroup;
    component: BloodComponent;
    screeningStatus: 'PENDING' | 'CLEARED' | 'REACTIVE' | 'INCONCLUSIVE';
    collectedAt: string;
    expiresAt: string;
    storageLocation: string;
    volumeMl: number;
    dataSource: DataSourceType;
  }): Promise<BloodUnitDto> {
    return this.request<BloodUnitDto>('/api/v1/inventory/units', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  }

  updateBloodUnitStatus(
    unitId: string,
    payload: { status: UnitStatus; reason: string }
  ): Promise<BloodUnitDto> {
    return this.request<BloodUnitDto>(`/api/v1/inventory/units/${encodeURIComponent(unitId)}/status`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    });
  }

  listMovements(unitId?: string): Promise<{ items: InventoryMovementDto[] }> {
    const query = unitId ? `?unitId=${encodeURIComponent(unitId)}` : '';
    return this.request<{ items: InventoryMovementDto[] }>(`/api/v1/inventory/movements${query}`);
  }

  listConsumption(organizationId?: string): Promise<{ items: ConsumptionRecordDto[] }> {
    const query = organizationId ? `?organizationId=${encodeURIComponent(organizationId)}` : '';
    return this.request<{ items: ConsumptionRecordDto[] }>(`/api/v1/consumption${query}`);
  }

  recordConsumption(payload: {
    organizationId: string;
    bloodGroup: BloodGroup;
    component: BloodComponent;
    quantityUnits: number;
    consumedAt: string;
    dataSource: DataSourceType;
    notes?: string;
  }): Promise<ConsumptionRecordDto> {
    return this.request<ConsumptionRecordDto>('/api/v1/consumption', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  }

  simulateDemandSpike(payload: {
    organizationId: string;
    bloodGroup: BloodGroup;
    component: BloodComponent;
    spikeUnits: number;
  }): Promise<{ recorded: ConsumptionRecordDto; forecastsGenerated: number; alertsCreated: number }> {
    return this.request('/api/v1/consumption/simulate-spike', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  }

  listRequests(): Promise<{ items: BloodRequestDto[] }> {
    return this.request<{ items: BloodRequestDto[] }>('/api/v1/requests');
  }

  createRequest(payload: {
    requestingOrganizationId: string;
    bloodGroup: BloodGroup;
    component: BloodComponent;
    quantityUnits: number;
    requiredBy: string;
    priority: 'EMERGENCY' | 'URGENT' | 'ROUTINE';
    isSimulated?: boolean;
  }): Promise<BloodRequestDto> {
    return this.request<BloodRequestDto>('/api/v1/requests', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  }

  cancelRequest(requestId: string): Promise<BloodRequestDto> {
    return this.request<BloodRequestDto>(
      `/api/v1/requests/${encodeURIComponent(requestId)}/cancel`,
      { method: 'PATCH' }
    );
  }

  matchRequest(requestId: string): Promise<{ recommendations: TransferRecommendationDto[] }> {
    return this.request(`/api/v1/requests/${encodeURIComponent(requestId)}/match`, {
      method: 'POST',
    });
  }

  listRecommendations(): Promise<{ items: TransferRecommendationDto[] }> {
    return this.request<{ items: TransferRecommendationDto[] }>('/api/v1/recommendations');
  }

  decideRecommendation(
    id: string,
    decision: 'APPROVE' | 'REJECT',
    notes?: string
  ): Promise<TransferRecommendationDto> {
    return this.request<TransferRecommendationDto>(
      `/api/v1/recommendations/${encodeURIComponent(id)}/decision`,
      {
        method: 'POST',
        body: JSON.stringify({ decision, notes }),
      }
    );
  }

  updateTransferStatus(
    id: string,
    transferStatus: 'IN_TRANSIT' | 'RECEIVED' | 'CANCELLED' | 'FAILED',
    notes?: string
  ): Promise<TransferRecommendationDto> {
    return this.request<TransferRecommendationDto>(
      `/api/v1/recommendations/${encodeURIComponent(id)}/status`,
      {
        method: 'PATCH',
        body: JSON.stringify({ transferStatus, notes }),
      }
    );
  }

  listPredictions(organizationId?: string): Promise<{ items: PredictionDto[] }> {
    const query = organizationId ? `?organizationId=${encodeURIComponent(organizationId)}` : '';
    return this.request<{ items: PredictionDto[] }>(`/api/v1/predictions${query}`);
  }

  runForecastPipeline(payload?: {
    organizationId?: string;
    horizon?: ForecastHorizon;
  }): Promise<{ forecastsGenerated: number; risksUpdated: number; alertsGenerated: number }> {
    return this.request('/api/v1/predictions/run', {
      method: 'POST',
      body: JSON.stringify(payload ?? {}),
    });
  }

  listShortageRisks(): Promise<{ items: ShortageRiskDto[] }> {
    return this.request<{ items: ShortageRiskDto[] }>('/api/v1/shortage-risks');
  }

  listAlerts(): Promise<{ items: AlertDto[] }> {
    return this.request<{ items: AlertDto[] }>('/api/v1/alerts');
  }

  markAlertRead(id: string): Promise<AlertDto> {
    return this.request<AlertDto>(`/api/v1/alerts/${encodeURIComponent(id)}/read`, {
      method: 'PATCH',
    });
  }

  resolveAlert(id: string): Promise<AlertDto> {
    return this.request<AlertDto>(`/api/v1/alerts/${encodeURIComponent(id)}/resolve`, {
      method: 'PATCH',
    });
  }

  listAuditLogs(): Promise<{ items: AuditLogDto[] }> {
    return this.request<{ items: AuditLogDto[] }>('/api/v1/audit-logs');
  }

  askAssistant(
    question: string,
    organizationId?: string,
    history?: Array<{ role: 'user' | 'assistant'; content: string }>
  ): Promise<AssistantResponseDto> {
    return this.request<AssistantResponseDto>('/api/v1/assistant/explain', {
      method: 'POST',
      body: JSON.stringify({ question, organizationId, history }),
    });
  }
}
