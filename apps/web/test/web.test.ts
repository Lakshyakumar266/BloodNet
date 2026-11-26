import { describe, expect, it } from 'vitest';
import { NAVIGATION_ITEMS, SIMULATED_RISK_ROWS } from '../src/navigation';

describe('@bloodnet/web navigation', () => {
  it('exposes all 12 required PRD navigation items', () => {
    expect(NAVIGATION_ITEMS).toHaveLength(12);
    expect(NAVIGATION_ITEMS.map((item) => item.label)).toEqual([
      'Dashboard',
      'Inventory',
      'Requests',
      'Coordination',
      'Predictions',
      'Alerts',
      'Network Map',
      'Consumption',
      'Analytics',
      'Organizations',
      'User Management',
      'Settings',
    ]);
  });

  it('clearly marks simulated baseline rows', () => {
    expect(SIMULATED_RISK_ROWS.every((row) => row.organizationName.includes('Simulated'))).toBe(
      true
    );
  });
});
