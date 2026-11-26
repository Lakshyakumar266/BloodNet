import type { BloodComponent, UnitStatus, UserRole } from '@bloodnet/types';
import type { ComponentType } from 'react';
import LayoutDashboardIcon from './components/icons/layout-dashboard-icon';
import MapPinIcon from './components/icons/map-pin-icon';
import ScanHeartIcon from './components/icons/scan-heart-icon';
import SparklesIcon from './components/icons/sparkles-icon';
import TriangleAlertIcon from './components/icons/triangle-alert-icon';
import TruckElectricIcon from './components/icons/truck-electric-icon';
import type { AnimatedIconProps } from './components/icons/types';
import UsersGroupIcon from './components/icons/users-group-icon';

export type NavSectionId =
  | 'overview'
  | 'stock'
  | 'coordination'
  | 'insights'
  | 'alerts'
  | 'assistant'
  | 'admin';

export interface NavItem {
  id: NavSectionId;
  label: string;
  description: string;
  icon: ComponentType<AnimatedIconProps>;
}

export const NAVIGATION_ITEMS: readonly NavItem[] = [
  {
    id: 'overview',
    label: 'Overview',
    description: 'Live blood supply health, urgent shortages, and priority actions',
    icon: LayoutDashboardIcon,
  },
  {
    id: 'stock',
    label: 'Stock & Usage',
    description: 'Manage individual blood units, log daily issues, and audit custody',
    icon: ScanHeartIcon,
  },
  {
    id: 'coordination',
    label: 'Requests & Transfers',
    description: 'Raise hospital blood requests, match donors, and approve transfers',
    icon: TruckElectricIcon,
  },
  {
    id: 'insights',
    label: 'Map & Forecasts',
    description: 'India vector network map, 72h demand outlook, and supply matrix',
    icon: MapPinIcon,
  },
  {
    id: 'alerts',
    label: 'Alerts',
    description: 'Shortage warnings and units approaching expiry',
    icon: TriangleAlertIcon,
  },
  {
    id: 'assistant',
    label: 'BloodNet AI',
    description: 'Ask operational questions and execute tasks with live hospital data',
    icon: SparklesIcon,
  },
  {
    id: 'admin',
    label: 'Hospitals & Team',
    description: 'Participating centres, team roles, and system diagnostics',
    icon: UsersGroupIcon,
  },
];

export function formatComponentName(component: BloodComponent): string {
  if (component === 'RBC') return 'Red Blood Cells';
  if (component === 'PLASMA') return 'Fresh Frozen Plasma';
  return 'Platelets';
}

export function formatUnitStatus(status: UnitStatus): string {
  const map: Record<UnitStatus, string> = {
    AVAILABLE: 'Ready',
    RESERVED: 'Reserved',
    REQUESTED: 'Requested',
    IN_TRANSIT: 'In transit',
    ISSUED: 'Issued',
    EXPIRED: 'Expired',
    DISCARDED: 'Discarded',
    QUARANTINED: 'Screening hold',
  };
  return map[status];
}

export function formatRoleName(role: UserRole): string {
  const map: Record<UserRole, string> = {
    NETWORK_ADMIN: 'Network Administrator',
    ORGANIZATION_ADMIN: 'Facility Administrator',
    INVENTORY_OPERATOR: 'Blood Bank Operator',
    MEDICAL_COORDINATOR: 'Medical Coordinator',
  };
  return map[role];
}
