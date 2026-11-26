import type {
  ApiErrorResponse,
  AuthTokenResponse,
  BloodUnitDto,
  HealthCheckResponse,
  OrganizationDto,
  ShortageRiskDto,
} from '@bloodnet/contracts';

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
    this.fetchImpl = options.fetchImpl ?? fetch;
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

  listOrganizations(): Promise<{ items: OrganizationDto[] }> {
    return this.request<{ items: OrganizationDto[] }>('/api/v1/organizations');
  }

  listBloodUnits(organizationId?: string): Promise<{ items: BloodUnitDto[] }> {
    const query = organizationId ? `?organizationId=${encodeURIComponent(organizationId)}` : '';
    return this.request<{ items: BloodUnitDto[] }>(`/api/v1/inventory/units${query}`);
  }

  listShortageRisks(): Promise<{ items: ShortageRiskDto[] }> {
    return this.request<{ items: ShortageRiskDto[] }>('/api/v1/shortage-risks');
  }
}
