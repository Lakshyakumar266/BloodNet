import { BloodNetApiClient } from '@bloodnet/api-client';
import { geoMercator, geoPath } from 'd3-geo';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { feature } from 'topojson-client';
import { describe, expect, it } from 'vitest';
import { LoginView } from '../src/components/LoginView';
import { NetworkMapView } from '../src/components/NetworkMapView';
import { OverviewWorkspace } from '../src/components/OverviewWorkspace';
import type { WorkspaceState } from '../src/components/operations-shared';
import { StockAndUsageWorkspace } from '../src/components/StockAndUsageWorkspace';
import indiaStatesTopo from '../src/data/india-states.topo.json';
import {
  formatComponentName,
  formatRoleName,
  formatUnitStatus,
  NAVIGATION_ITEMS,
} from '../src/navigation';

describe('@bloodnet/web navigation', () => {
  it('exposes the 7 streamlined user-centric workspaces', () => {
    expect(NAVIGATION_ITEMS).toHaveLength(7);
    expect(NAVIGATION_ITEMS.map((item) => item.label)).toEqual([
      'Overview',
      'Stock & Usage',
      'Requests & Transfers',
      'Map & Forecasts',
      'Alerts',
      'BloodNet AI',
      'Hospitals & Team',
    ]);
  });

  it('formats clinical and role labels cleanly for hospital staff', () => {
    expect(formatComponentName('RBC')).toBe('Red Blood Cells');
    expect(formatUnitStatus('AVAILABLE')).toBe('Ready');
    expect(formatRoleName('MEDICAL_COORDINATOR')).toBe('Medical Coordinator');
  });

  it('renders all 36 Indian states and projects Indian hospital coordinates inside bounds', () => {
    type TopoInput = Parameters<typeof feature>[0];
    type GeoInput = Parameters<typeof feature>[1];
    type FitInput = Parameters<ReturnType<typeof geoMercator>['fitExtent']>[1];

    const fc = feature(
      indiaStatesTopo as unknown as TopoInput,
      indiaStatesTopo.objects.states as unknown as GeoInput
    );
    expect('features' in fc && fc.features).toHaveLength(36);

    const proj = geoMercator().fitExtent(
      [
        [24, 20],
        [576, 620],
      ],
      fc as unknown as FitInput
    );
    const pathGen = geoPath(proj);

    if ('features' in fc) {
      for (const f of fc.features) {
        expect(pathGen(f)).toBeTruthy();
      }
    }

    const delhi = proj([77.21, 28.565]);
    const kochi = proj([76.2923, 10.0329]);
    expect(delhi).not.toBeNull();
    expect(kochi).not.toBeNull();
    expect(delhi![0]).toBeGreaterThan(24);
    expect(delhi![0]).toBeLessThan(576);
    expect(kochi![1]).toBeGreaterThan(delhi![1]);
  });

  it('renders accessible login controls without hardcoded passwords', () => {
    const html = renderToStaticMarkup(
      createElement(LoginView, {
        onLogin: async () => undefined,
        serviceHealthy: true,
      })
    );
    expect(html).toContain('for="login-email"');
    expect(html).toContain('for="login-password"');
    expect(html).not.toContain('BloodNet@2026');
  });

  it('renders semantic button KPI cards, scoped table headers, and accessible map pins', () => {
    const client = new BloodNetApiClient({ baseUrl: 'http://localhost:4000' });
    const state: WorkspaceState = {
      user: {
        id: 'u-1',
        email: 'admin@bloodnet.example',
        fullName: 'Dr. Kavita Deshmukh',
        role: 'NETWORK_ADMIN',
        organizationId: null,
        isActive: true,
      },
      summary: {
        totalOrganizations: 1,
        totalAvailableUnits: 4,
        expiringSoonUnits: 1,
        criticalRiskCount: 1,
        highRiskCount: 0,
        unreadAlertsCount: 2,
        pendingRequestsCount: 1,
        activeTransfersCount: 1,
        lastUpdatedAt: '2026-11-26T00:00:00.000Z',
      },
      organizations: [
        {
          id: 'org-1',
          name: 'AIIMS Blood Centre',
          type: 'HOSPITAL',
          address: 'Ansari Nagar',
          city: 'New Delhi',
          state: 'Delhi',
          coordinates: { latitude: 28.567, longitude: 77.21 },
          contactEmail: 'blood@aiims.example',
          contactPhone: '+91-11-26588500',
          isActive: true,
          isSimulated: false,
          createdAt: '2026-11-20T00:00:00.000Z',
          updatedAt: '2026-11-20T00:00:00.000Z',
        },
      ],
      units: [
        {
          id: 'unit-1',
          unitCode: 'BN-10001',
          organizationId: 'org-1',
          bloodGroup: 'O-',
          component: 'RBC',
          status: 'AVAILABLE',
          screeningStatus: 'CLEARED',
          collectedAt: '2026-11-20T00:00:00.000Z',
          expiresAt: '2026-12-20T00:00:00.000Z',
          storageLocation: 'ColdRoom-A1',
          volumeMl: 350,
          reservedForRequestId: null,
          dataSource: 'ACTUAL',
          createdAt: '2026-11-20T00:00:00.000Z',
          updatedAt: '2026-11-20T00:00:00.000Z',
        },
      ],
      movements: [],
      consumption: [],
      requests: [],
      recommendations: [],
      predictions: [],
      risks: [],
    };

    const overviewHtml = renderToStaticMarkup(
      createElement(OverviewWorkspace, {
        state,
        client,
        onRefresh: async () => undefined,
        onNavigate: () => undefined,
      })
    );
    expect(overviewHtml).toContain('aria-label="Ready Blood Units: 4 cleared across 1 facilities');
    expect(overviewHtml).toContain('role="img"');

    const stockHtml = renderToStaticMarkup(
      createElement(StockAndUsageWorkspace, {
        state,
        client,
        onRefresh: async () => undefined,
      })
    );
    expect(stockHtml).toContain('scope="col"');

    const mapHtml = renderToStaticMarkup(
      createElement(NetworkMapView, {
        organizations: state.organizations,
        risks: state.risks,
        recommendations: state.recommendations,
      })
    );
    expect(mapHtml).toContain('role="button"');
    expect(mapHtml).toContain('tabindex="0"');
    expect(mapHtml).toContain('AIIMS Blood Centre (New Delhi)');
  });
});
