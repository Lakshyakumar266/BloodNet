import type { RiskLevel } from '@bloodnet/types';
import {
  Activity,
  AlertTriangle,
  ArrowLeftRight,
  BarChart3,
  Building2,
  ClipboardList,
  Droplets,
  LayoutDashboard,
  MapPin,
  Settings,
  TrendingUp,
  Users,
} from 'lucide-react';
import type { ComponentType } from 'react';

export type NavSectionId =
  | 'dashboard'
  | 'inventory'
  | 'requests'
  | 'coordination'
  | 'predictions'
  | 'alerts'
  | 'network-map'
  | 'consumption'
  | 'analytics'
  | 'organizations'
  | 'users'
  | 'settings';

export interface NavItem {
  id: NavSectionId;
  label: string;
  icon: ComponentType<{ className?: string }>;
}

export const NAVIGATION_ITEMS: readonly NavItem[] = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { id: 'inventory', label: 'Inventory', icon: Droplets },
  { id: 'requests', label: 'Requests', icon: ClipboardList },
  { id: 'coordination', label: 'Coordination', icon: ArrowLeftRight },
  { id: 'predictions', label: 'Predictions', icon: TrendingUp },
  { id: 'alerts', label: 'Alerts', icon: AlertTriangle },
  { id: 'network-map', label: 'Network Map', icon: MapPin },
  { id: 'consumption', label: 'Consumption', icon: Activity },
  { id: 'analytics', label: 'Analytics', icon: BarChart3 },
  { id: 'organizations', label: 'Organizations', icon: Building2 },
  { id: 'users', label: 'User Management', icon: Users },
  { id: 'settings', label: 'Settings', icon: Settings },
];

export interface SimulatedRiskRow {
  id: string;
  organizationName: string;
  bloodGroup: string;
  component: string;
  eligibleUnits: number;
  projectedDemand72h: number;
  riskLevel: RiskLevel;
}

export const SIMULATED_RISK_ROWS: readonly SimulatedRiskRow[] = [
  {
    id: 'sim-1',
    organizationName: 'Safdarjung Trauma Care (Simulated)',
    bloodGroup: 'O-',
    component: 'RBC',
    eligibleUnits: 4,
    projectedDemand72h: 11,
    riskLevel: 'CRITICAL',
  },
  {
    id: 'sim-2',
    organizationName: 'KEM Regional Blood Bank (Simulated)',
    bloodGroup: 'A-',
    component: 'PLATELETS',
    eligibleUnits: 7,
    projectedDemand72h: 6,
    riskLevel: 'HIGH',
  },
  {
    id: 'sim-3',
    organizationName: 'NIMHANS Medical Centre (Simulated)',
    bloodGroup: 'AB+',
    component: 'PLASMA',
    eligibleUnits: 19,
    projectedDemand72h: 9,
    riskLevel: 'LOW',
  },
];

export const SIMULATED_FORECAST_SERIES = [
  { day: 'D-3', actual: 9, predicted: null },
  { day: 'D-2', actual: 11, predicted: null },
  { day: 'D-1', actual: 13, predicted: null },
  { day: 'Today', actual: 12, predicted: 12.4 },
  { day: '+24h', actual: null, predicted: 14.1 },
  { day: '+48h', actual: null, predicted: 15.6 },
  { day: '+72h', actual: null, predicted: 14.8 },
];
