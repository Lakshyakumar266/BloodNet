import { geoMercator, geoPath } from 'd3-geo';
import { feature } from 'topojson-client';
import { describe, expect, it } from 'vitest';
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
});
