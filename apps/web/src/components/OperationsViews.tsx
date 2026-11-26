import type { BloodNetApiClient } from '@bloodnet/api-client';
import type {
  BloodRequestDto,
  BloodUnitDto,
  ConsumptionRecordDto,
  DashboardSummaryDto,
  InventoryMovementDto,
  OrganizationDto,
  PredictionDto,
  ShortageRiskDto,
  TransferRecommendationDto,
  UserSummaryDto,
} from '@bloodnet/contracts';
import {
  BLOOD_COMPONENTS,
  BLOOD_GROUPS,
  type BloodComponent,
  type BloodGroup,
  type RiskLevel,
  type TransferStatus,
  type UnitStatus,
} from '@bloodnet/types';
import {
  ArrowRight,
  CheckCircle2,
  PackagePlus,
  Plus,
  Search,
} from 'lucide-react';
import { useMemo, useState, type FormEvent } from 'react';
import {
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';
import { Input, Select } from '@/components/ui/input';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import {
  formatComponentName,
  formatUnitStatus,
  type NavSectionId,
} from '../navigation';
import ScanHeartIcon from './icons/scan-heart-icon';
import SparklesIcon from './icons/sparkles-icon';
import TriangleAlertIcon from './icons/triangle-alert-icon';
import TruckElectricIcon from './icons/truck-electric-icon';

export interface WorkspaceState {
  user: UserSummaryDto;
  summary: DashboardSummaryDto | null;
  organizations: OrganizationDto[];
  units: BloodUnitDto[];
  movements: InventoryMovementDto[];
  consumption: ConsumptionRecordDto[];
  requests: BloodRequestDto[];
  recommendations: TransferRecommendationDto[];
  predictions: PredictionDto[];
  risks: ShortageRiskDto[];
}

type RequestPriority = BloodRequestDto['priority'];

function riskBadgeVariant(level: RiskLevel): 'critical' | 'high' | 'moderate' | 'healthy' {
  if (level === 'CRITICAL') return 'critical';
  if (level === 'HIGH') return 'high';
  if (level === 'MODERATE') return 'moderate';
  return 'healthy';
}

function statusBadgeVariant(
  status: UnitStatus
): 'healthy' | 'high' | 'moderate' | 'critical' | 'secondary' {
  if (status === 'AVAILABLE') return 'healthy';
  if (status === 'RESERVED' || status === 'REQUESTED') return 'high';
  if (status === 'IN_TRANSIT') return 'moderate';
  if (status === 'EXPIRED' || status === 'DISCARDED' || status === 'QUARANTINED') return 'critical';
  return 'secondary';
}

function priorityBadgeVariant(priority: RequestPriority): 'critical' | 'high' | 'secondary' {
  if (priority === 'EMERGENCY') return 'critical';
  if (priority === 'URGENT') return 'high';
  return 'secondary';
}

function transferBadgeVariant(
  status: TransferStatus
): 'healthy' | 'high' | 'moderate' | 'critical' | 'secondary' {
  if (status === 'RECEIVED' || status === 'APPROVED') return 'healthy';
  if (status === 'IN_TRANSIT') return 'moderate';
  if (status === 'PROPOSED' || status === 'AWAITING_APPROVAL') return 'high';
  if (status === 'FAILED' || status === 'CANCELLED') return 'critical';
  return 'secondary';
}

function formatRiskLabel(level: RiskLevel): string {
  const map: Record<RiskLevel, string> = {
    CRITICAL: 'Critical shortage',
    HIGH: 'High risk',
    MODERATE: 'Watch',
    LOW: 'Healthy',
  };
  return map[level];
}

function formatTransferLabel(status: TransferStatus): string {
  const map: Record<TransferStatus, string> = {
    PROPOSED: 'Suggested match',
    AWAITING_APPROVAL: 'Needs approval',
    APPROVED: 'Approved',
    IN_TRANSIT: 'In transit',
    RECEIVED: 'Delivered',
    CANCELLED: 'Cancelled',
    FAILED: 'Failed',
  };
  return map[status];
}

function getGreeting(): string {
  const hour = new Date().getHours();
  if (hour < 12) return 'Good morning';
  if (hour < 17) return 'Good afternoon';
  return 'Good evening';
}

function formatGreetingName(fullName: string): string {
  const parts = fullName.trim().split(/\s+/);
  if (parts.length > 1 && /^(dr|mr|mrs|ms|prof)\.?$/i.test(parts[0] ?? '')) {
    return `${parts[0]} ${parts[1]}`;
  }
  return parts[0] ?? 'Coordinator';
}

export function OverviewWorkspace({
  state,
  client,
  onRefresh,
  onNavigate,
}: {
  state: WorkspaceState;
  client: BloodNetApiClient;
  onRefresh: () => Promise<void>;
  onNavigate: (tab: NavSectionId) => void;
}) {
  const [refreshingForecasts, setRefreshingForecasts] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  const orgMap = useMemo(
    () => new Map(state.organizations.map((o) => [o.id, o.name])),
    [state.organizations]
  );

  const firstName = formatGreetingName(state.user.fullName);
  const myOrg = state.user.organizationId
    ? orgMap.get(state.user.organizationId) ?? 'Your blood centre'
    : 'All participating hospitals';

  const chartData = useMemo(() => {
    const dailyMap = new Map<string, number>();
    for (const c of state.consumption) {
      const day = c.consumedAt.slice(0, 10);
      dailyMap.set(day, (dailyMap.get(day) ?? 0) + c.quantityUnits);
    }
    const sortedDays = Array.from(dailyMap.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .slice(-7);

    const chartPoints = sortedDays.map(([isoDay, actual]) => ({
      day: isoDay.slice(5, 10),
      actual: actual as number | null,
      predicted: null as number | null,
    }));

    // Deduplicate predictions to the latest record per facility + blood group + component + horizon
    const latest72Map = new Map<string, PredictionDto>();
    const latest24Map = new Map<string, PredictionDto>();
    for (const pred of state.predictions) {
      const key = `${pred.organizationId}:${pred.bloodGroup}:${pred.component}`;
      if (pred.horizon === '72H') {
        const prev = latest72Map.get(key);
        if (!prev || pred.generatedAt > prev.generatedAt) latest72Map.set(key, pred);
      } else if (pred.horizon === '24H') {
        const prev = latest24Map.get(key);
        if (!prev || pred.generatedAt > prev.generatedAt) latest24Map.set(key, pred);
      }
    }

    let day1Total = 0;
    let day2Total = 0;
    let day3Total = 0;
    for (const [key, pred72] of latest72Map.entries()) {
      if (pred72.dailyForecast && pred72.dailyForecast.length >= 3) {
        day1Total += pred72.dailyForecast[0] ?? 0;
        day2Total += pred72.dailyForecast[1] ?? 0;
        day3Total += pred72.dailyForecast[2] ?? 0;
      } else {
        const pred24 = latest24Map.get(key);
        const day1 = pred24 ? pred24.predictedDemandUnits : pred72.predictedDemandUnits / 3;
        const remPerDay = Math.max(0, (pred72.predictedDemandUnits - day1) / 2);
        day1Total += day1;
        day2Total += remPerDay;
        day3Total += remPerDay;
      }
    }

    const dayTotals = [day1Total, day2Total, day3Total] as const;

    if (chartPoints.length > 0 && latest72Map.size > 0) {
      const last = chartPoints[chartPoints.length - 1];
      if (last) {
        last.predicted = last.actual;
      }
      const lastIso = sortedDays[sortedDays.length - 1]?.[0];
      const baseDate = lastIso ? new Date(`${lastIso}T00:00:00Z`) : new Date();
      for (let offset = 1; offset <= 3; offset += 1) {
        const nextDate = new Date(baseDate.getTime() + offset * 24 * 60 * 60 * 1000);
        const label = nextDate.toISOString().slice(5, 10);
        chartPoints.push({
          day: label,
          actual: null,
          predicted: Number((dayTotals[offset - 1] ?? 0).toFixed(1)),
        });
      }
    }
    return chartPoints;
  }, [state.consumption, state.predictions]);

  const urgentRisks = useMemo(
    () =>
      state.risks
        .filter((r) => r.riskLevel === 'CRITICAL' || r.riskLevel === 'HIGH')
        .slice(0, 5),
    [state.risks]
  );

  const pendingApprovals = useMemo(
    () =>
      state.recommendations.filter(
        (r) => r.transferStatus === 'PROPOSED' || r.transferStatus === 'AWAITING_APPROVAL'
      ),
    [state.recommendations]
  );

  async function handleUpdateForecasts() {
    setRefreshingForecasts(true);
    setNotice(null);
    try {
      const res = await client.runForecastPipeline({ horizon: '72H' });
      setNotice(
        `Updated ${res.forecastsGenerated} hospital demand forecasts and checked ${res.risksUpdated} shortage thresholds.`
      );
      await onRefresh();
    } catch (err) {
      setNotice(err instanceof Error ? err.message : 'Unable to update forecasts right now.');
    } finally {
      setRefreshingForecasts(false);
    }
  }

  return (
    <div className="space-y-6">
      {/* Coordinator Greeting & Quick Actions */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 rounded-2xl border border-border bg-card p-5 shadow-xs">
        <div className="space-y-1">
          <h3 className="text-lg font-semibold text-foreground">
            {getGreeting()}, {firstName}
          </h3>
          <p className="text-sm text-muted-foreground">
            Scope: <span className="font-medium text-foreground">{myOrg}</span> · Monitoring{' '}
            {state.organizations.length} blood banks across India.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            disabled={refreshingForecasts}
            onClick={() => void handleUpdateForecasts()}
          >
            <SparklesIcon size={15} className="text-primary" />
            <span>{refreshingForecasts ? 'Updating forecasts...' : 'Update 72h Forecast'}</span>
          </Button>
          <Button size="sm" onClick={() => onNavigate('coordination')}>
            <span>Requests &amp; Transfers</span>
            <ArrowRight className="h-3.5 w-3.5" />
          </Button>
        </div>
      </div>

      {notice && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-sm text-emerald-900">
          {notice}
        </div>
      )}

      {/* Priority Attention Banner when urgent items exist */}
      {(urgentRisks.length > 0 || pendingApprovals.length > 0) && (
        <div className="rounded-2xl border border-red-200/80 bg-red-50/70 p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="rounded-xl bg-red-100 p-2 text-red-700 shrink-0 mt-0.5">
              <TriangleAlertIcon size={18} />
            </div>
            <div className="space-y-1">
              <div className="text-sm font-semibold text-foreground">
                Action needed today
              </div>
              <p className="text-xs sm:text-sm text-muted-foreground leading-relaxed">
                {state.summary?.criticalRiskCount ?? urgentRisks.length} critical or high shortages tracked across the network
                {pendingApprovals.length > 0
                  ? `, plus ${pendingApprovals.length} donor transfer match${pendingApprovals.length === 1 ? '' : 'es'} waiting for approval.`
                  : '.'}
              </p>
            </div>
          </div>
          <div className="flex flex-wrap gap-2 shrink-0">
            {pendingApprovals.length > 0 && (
              <Button size="sm" onClick={() => onNavigate('coordination')}>
                Review {pendingApprovals.length} Transfer{pendingApprovals.length === 1 ? '' : 's'}
              </Button>
            )}
            <Button variant="outline" size="sm" onClick={() => onNavigate('alerts')}>
              View Alerts
            </Button>
          </div>
        </div>
      )}

      {/* 4 Essential KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <Card className="cursor-pointer transition-colors hover:border-primary/45" onClick={() => onNavigate('stock')}>
          <CardHeader className="pb-2 flex-row items-center justify-between space-y-0">
            <CardDescription className="text-xs font-medium">Ready Blood Units</CardDescription>
            <ScanHeartIcon size={17} className="text-primary" />
          </CardHeader>
          <CardContent>
            <div className="text-3xl font-bold tracking-tight tabular-nums text-foreground">
              {state.summary?.totalAvailableUnits ?? 0}
            </div>
            <p className="text-xs text-muted-foreground mt-1">
              Cleared across {state.summary?.totalOrganizations ?? state.organizations.length} facilities
            </p>
          </CardContent>
        </Card>

        <Card className="cursor-pointer transition-colors hover:border-primary/45" onClick={() => onNavigate('alerts')}>
          <CardHeader className="pb-2 flex-row items-center justify-between space-y-0">
            <CardDescription className="text-xs font-medium">Shortage Warnings</CardDescription>
            <TriangleAlertIcon size={17} className="text-amber-600" />
          </CardHeader>
          <CardContent>
            <div className="text-3xl font-bold tracking-tight tabular-nums text-foreground">
              {(state.summary?.criticalRiskCount ?? 0) + (state.summary?.highRiskCount ?? 0)}
            </div>
            <p className="text-xs text-muted-foreground mt-1">
              {state.summary?.criticalRiskCount ?? 0} critical, {state.summary?.highRiskCount ?? 0} high priority
            </p>
          </CardContent>
        </Card>

        <Card className="cursor-pointer transition-colors hover:border-primary/45" onClick={() => onNavigate('stock')}>
          <CardHeader className="pb-2 flex-row items-center justify-between space-y-0">
            <CardDescription className="text-xs font-medium">Expiring Within 72h</CardDescription>
            <PackagePlus className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-3xl font-bold tracking-tight tabular-nums text-foreground">
              {state.summary?.expiringSoonUnits ?? 0}
            </div>
            <p className="text-xs text-muted-foreground mt-1">
              Prioritize earliest-expiry units first
            </p>
          </CardContent>
        </Card>

        <Card className="cursor-pointer transition-colors hover:border-primary/45" onClick={() => onNavigate('coordination')}>
          <CardHeader className="pb-2 flex-row items-center justify-between space-y-0">
            <CardDescription className="text-xs font-medium">Open Requests &amp; Transfers</CardDescription>
            <TruckElectricIcon size={17} className="text-emerald-700" />
          </CardHeader>
          <CardContent>
            <div className="text-3xl font-bold tracking-tight tabular-nums text-foreground">
              {(state.summary?.pendingRequestsCount ?? 0) + (state.summary?.activeTransfersCount ?? 0)}
            </div>
            <p className="text-xs text-muted-foreground mt-1">
              {state.summary?.pendingRequestsCount ?? 0} open requests, {state.summary?.activeTransfersCount ?? 0} transfers
            </p>
          </CardContent>
        </Card>
      </div>

      {/* Main Split: Trend Chart + Priority Shortages */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <Card className="lg:col-span-7">
          <CardHeader>
            <CardTitle>Recent Usage &amp; 72-Hour Projected Need</CardTitle>
            <CardDescription>
              Daily blood units issued across the network compared with predicted demand.
            </CardDescription>
          </CardHeader>
          <CardContent className="h-72">
            {chartData.length === 0 ? (
              <div className="h-full flex items-center justify-center text-sm text-muted-foreground">
                Record hospital usage or update forecasts to plot demand trends.
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={chartData}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#DFDCD2" />
                  <XAxis dataKey="day" tick={{ fontSize: 12, fill: '#55625D' }} />
                  <YAxis tick={{ fontSize: 12, fill: '#55625D' }} />
                  <Tooltip />
                  <Legend wrapperStyle={{ fontSize: '12px' }} />
                  <Line
                    type="monotone"
                    dataKey="actual"
                    name="Units issued"
                    stroke="#19221F"
                    strokeWidth={2.5}
                    dot={{ r: 3.5 }}
                  />
                  <Line
                    type="monotone"
                    dataKey="predicted"
                    name="ML forecast (Holt-Winters)"
                    stroke="#0F6466"
                    strokeWidth={2.5}
                    strokeDasharray="5 4"
                    dot={{ r: 3.5 }}
                  />
                </LineChart>
              </ResponsiveContainer>
            )}
          </CardContent>
        </Card>

        <Card className="lg:col-span-5">
          <CardHeader className="flex-row items-start justify-between gap-2">
            <div>
              <CardTitle>Hospitals Needing Stock</CardTitle>
              <CardDescription>Facilities most likely to run short in the next 72h</CardDescription>
            </div>
            <Button variant="ghost" size="sm" onClick={() => onNavigate('insights')}>
              See all
            </Button>
          </CardHeader>
          <CardContent className="space-y-2.5">
            {urgentRisks.length === 0 ? (
              <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-4 text-sm text-emerald-900 flex items-center gap-2.5">
                <CheckCircle2 className="h-4 w-4 shrink-0" />
                <span>All monitored hospitals currently have safe blood buffers.</span>
              </div>
            ) : (
              urgentRisks.map((risk) => (
                <div
                  key={risk.id}
                  className="rounded-xl border border-border bg-background/70 p-3 flex items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <div className="text-sm font-medium text-foreground truncate">
                      {orgMap.get(risk.organizationId) ?? 'Hospital'}
                    </div>
                    <div className="text-xs text-muted-foreground mt-0.5">
                      <span className="font-semibold text-foreground">{risk.bloodGroup}</span> ·{' '}
                      {formatComponentName(risk.component)} · {risk.eligibleSupplyUnits} ready vs{' '}
                      {Math.round(risk.projectedDemandUnits)} needed
                    </div>
                  </div>
                  <Badge variant={riskBadgeVariant(risk.riskLevel)} className="shrink-0">
                    {formatRiskLabel(risk.riskLevel)}
                  </Badge>
                </div>
              ))
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

export function StockAndUsageWorkspace({
  state,
  client,
  onRefresh,
}: {
  state: WorkspaceState;
  client: BloodNetApiClient;
  onRefresh: () => Promise<void>;
}) {
  const [searchQuery, setSearchQuery] = useState('');
  const [groupFilter, setGroupFilter] = useState<string>('ALL');
  const [orgFilter, setOrgFilter] = useState<string>('ALL');
  const [feedback, setFeedback] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [addUnitOpen, setAddUnitOpen] = useState(false);
  const [logUsageOpen, setLogUsageOpen] = useState(false);

  const defaultOrgId = state.user.organizationId ?? state.organizations[0]?.id ?? '';
  const [unitCode, setUnitCode] = useState(
    () => `BN-${Math.floor(10000 + Math.random() * 89999)}`
  );
  const [unitOrgId, setUnitOrgId] = useState(defaultOrgId);
  const [unitGroup, setUnitGroup] = useState<BloodGroup>('O-');
  const [unitComponent, setUnitComponent] = useState<BloodComponent>('RBC');
  const [unitLocation, setUnitLocation] = useState('Cold Room A - Shelf 1');
  const [unitDaysExpiry, setUnitDaysExpiry] = useState(28);
  const [savingUnit, setSavingUnit] = useState(false);

  const [usageOrgId, setUsageOrgId] = useState(defaultOrgId);
  const [usageGroup, setUsageGroup] = useState<BloodGroup>('O+');
  const [usageComponent, setUsageComponent] = useState<BloodComponent>('RBC');
  const [usageQty, setUsageQty] = useState(2);
  const [usageNotes, setUsageNotes] = useState('Routine trauma / surgical theatre issue');
  const [savingUsage, setSavingUsage] = useState(false);

  const orgMap = useMemo(
    () => new Map(state.organizations.map((o) => [o.id, o.name])),
    [state.organizations]
  );

  const filteredUnits = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return state.units.filter((u) => {
      if (groupFilter !== 'ALL' && u.bloodGroup !== groupFilter) return false;
      if (orgFilter !== 'ALL' && u.organizationId !== orgFilter) return false;
      if (!q) return true;
      const hospital = (orgMap.get(u.organizationId) ?? '').toLowerCase();
      return (
        u.unitCode.toLowerCase().includes(q) ||
        u.bloodGroup.toLowerCase().includes(q) ||
        hospital.includes(q) ||
        u.storageLocation.toLowerCase().includes(q)
      );
    });
  }, [state.units, groupFilter, orgFilter, searchQuery, orgMap]);

  async function handleAddUnit(e: FormEvent) {
    e.preventDefault();
    setSavingUnit(true);
    setErrorMsg(null);
    setFeedback(null);
    try {
      const now = new Date();
      const exp = new Date(now.getTime() + unitDaysExpiry * 24 * 60 * 60 * 1000);
      await client.registerBloodUnit({
        unitCode,
        organizationId: unitOrgId || defaultOrgId,
        bloodGroup: unitGroup,
        component: unitComponent,
        screeningStatus: 'CLEARED',
        collectedAt: now.toISOString(),
        expiresAt: exp.toISOString(),
        storageLocation: unitLocation,
        volumeMl: unitComponent === 'RBC' ? 350 : unitComponent === 'PLASMA' ? 220 : 60,
        dataSource: 'ACTUAL',
      });
      setFeedback(`Added cleared unit ${unitCode} (${unitGroup} ${formatComponentName(unitComponent)}).`);
      setUnitCode(`BN-${Math.floor(10000 + Math.random() * 89999)}`);
      setAddUnitOpen(false);
      await onRefresh();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not add blood unit.');
    } finally {
      setSavingUnit(false);
    }
  }

  async function handleStatusUpdate(unitId: string, nextStatus: UnitStatus, code: string) {
    setErrorMsg(null);
    setFeedback(null);
    try {
      await client.updateBloodUnitStatus(unitId, {
        status: nextStatus,
        reason: `Updated from Stock workspace to ${formatUnitStatus(nextStatus)}`,
      });
      setFeedback(`Updated unit ${code} to ${formatUnitStatus(nextStatus)}.`);
      await onRefresh();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to update unit status.');
    }
  }

  async function handleLogUsage(e: FormEvent) {
    e.preventDefault();
    setSavingUsage(true);
    setErrorMsg(null);
    setFeedback(null);
    try {
      await client.recordConsumption({
        organizationId: usageOrgId || defaultOrgId,
        bloodGroup: usageGroup,
        component: usageComponent,
        quantityUnits: usageQty,
        consumedAt: new Date().toISOString(),
        dataSource: 'ACTUAL',
        notes: usageNotes,
      });
      setFeedback(
        `Logged ${usageQty} unit${usageQty === 1 ? '' : 's'} of ${usageGroup} ${formatComponentName(usageComponent)}.`
      );
      setLogUsageOpen(false);
      await onRefresh();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to log daily usage.');
    } finally {
      setSavingUsage(false);
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <p className="text-sm text-muted-foreground">
          {state.units.length} total tracked units across participating blood banks.
        </p>
        <div className="flex flex-wrap items-center gap-2">
          <Dialog open={logUsageOpen} onOpenChange={setLogUsageOpen}>
            <DialogTrigger asChild>
              <Button variant="outline" size="sm">
                <ScanHeartIcon size={15} className="text-primary" />
                <span>Log Blood Usage</span>
              </Button>
            </DialogTrigger>
            <DialogContent>
              <DialogHeader>
                <DialogTitle>Log Hospital Blood Usage</DialogTitle>
                <DialogDescription>
                  Recording transfusions keeps 72-hour demand forecasts accurate for your facility.
                </DialogDescription>
              </DialogHeader>
              <form onSubmit={handleLogUsage} className="space-y-3.5">
                <label className="block space-y-1">
                  <span className="text-xs font-medium text-muted-foreground">Hospital / Bank</span>
                  <Select value={usageOrgId} onChange={(e) => setUsageOrgId(e.target.value)}>
                    {state.organizations.map((org) => (
                      <option key={org.id} value={org.id}>
                        {org.name}
                      </option>
                    ))}
                  </Select>
                </label>
                <div className="grid grid-cols-2 gap-3">
                  <label className="block space-y-1">
                    <span className="text-xs font-medium text-muted-foreground">Blood Group</span>
                    <Select
                      value={usageGroup}
                      onChange={(e) => setUsageGroup(e.target.value as BloodGroup)}
                    >
                      {BLOOD_GROUPS.map((g) => (
                        <option key={g} value={g}>
                          {g}
                        </option>
                      ))}
                    </Select>
                  </label>
                  <label className="block space-y-1">
                    <span className="text-xs font-medium text-muted-foreground">Component</span>
                    <Select
                      value={usageComponent}
                      onChange={(e) => setUsageComponent(e.target.value as BloodComponent)}
                    >
                      {BLOOD_COMPONENTS.map((c) => (
                        <option key={c} value={c}>
                          {formatComponentName(c)}
                        </option>
                      ))}
                    </Select>
                  </label>
                </div>
                <label className="block space-y-1">
                  <span className="text-xs font-medium text-muted-foreground">Units Issued</span>
                  <Input
                    type="number"
                    min={1}
                    max={100}
                    value={usageQty}
                    onChange={(e) => setUsageQty(Number(e.target.value))}
                  />
                </label>
                <label className="block space-y-1">
                  <span className="text-xs font-medium text-muted-foreground">Clinical Notes</span>
                  <Input value={usageNotes} onChange={(e) => setUsageNotes(e.target.value)} />
                </label>
                <div className="flex justify-end gap-2 pt-2">
                  <Button variant="outline" onClick={() => setLogUsageOpen(false)}>
                    Cancel
                  </Button>
                  <Button type="submit" disabled={savingUsage}>
                    {savingUsage ? 'Saving...' : 'Save Usage'}
                  </Button>
                </div>
              </form>
            </DialogContent>
          </Dialog>

          <Dialog open={addUnitOpen} onOpenChange={setAddUnitOpen}>
            <DialogTrigger asChild>
              <Button size="sm">
                <Plus className="h-4 w-4" />
                <span>Add Blood Unit</span>
              </Button>
            </DialogTrigger>
            <DialogContent>
              <DialogHeader>
                <DialogTitle>Register New Blood Unit</DialogTitle>
                <DialogDescription>
                  Add a screened blood unit into your cold-room inventory.
                </DialogDescription>
              </DialogHeader>
              <form onSubmit={handleAddUnit} className="space-y-3.5">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <label className="block space-y-1">
                    <span className="text-xs font-medium text-muted-foreground">Unit Code</span>
                    <Input
                      required
                      value={unitCode}
                      onChange={(e) => setUnitCode(e.target.value)}
                    />
                  </label>
                  <label className="block space-y-1">
                    <span className="text-xs font-medium text-muted-foreground">Hospital / Bank</span>
                    <Select value={unitOrgId} onChange={(e) => setUnitOrgId(e.target.value)}>
                      {state.organizations.map((org) => (
                        <option key={org.id} value={org.id}>
                          {org.name}
                        </option>
                      ))}
                    </Select>
                  </label>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <label className="block space-y-1">
                    <span className="text-xs font-medium text-muted-foreground">Blood Group</span>
                    <Select
                      value={unitGroup}
                      onChange={(e) => setUnitGroup(e.target.value as BloodGroup)}
                    >
                      {BLOOD_GROUPS.map((g) => (
                        <option key={g} value={g}>
                          {g}
                        </option>
                      ))}
                    </Select>
                  </label>
                  <label className="block space-y-1">
                    <span className="text-xs font-medium text-muted-foreground">Component</span>
                    <Select
                      value={unitComponent}
                      onChange={(e) => setUnitComponent(e.target.value as BloodComponent)}
                    >
                      {BLOOD_COMPONENTS.map((c) => (
                        <option key={c} value={c}>
                          {formatComponentName(c)}
                        </option>
                      ))}
                    </Select>
                  </label>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <label className="block space-y-1">
                    <span className="text-xs font-medium text-muted-foreground">Storage Shelf</span>
                    <Input
                      required
                      value={unitLocation}
                      onChange={(e) => setUnitLocation(e.target.value)}
                    />
                  </label>
                  <label className="block space-y-1">
                    <span className="text-xs font-medium text-muted-foreground">Shelf Life (Days)</span>
                    <Input
                      type="number"
                      min={1}
                      max={365}
                      value={unitDaysExpiry}
                      onChange={(e) => setUnitDaysExpiry(Number(e.target.value))}
                    />
                  </label>
                </div>
                <div className="flex justify-end gap-2 pt-2">
                  <Button variant="outline" onClick={() => setAddUnitOpen(false)}>
                    Cancel
                  </Button>
                  <Button type="submit" disabled={savingUnit}>
                    {savingUnit ? 'Adding unit...' : 'Add Cleared Unit'}
                  </Button>
                </div>
              </form>
            </DialogContent>
          </Dialog>
        </div>
      </div>

      {feedback && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-sm text-emerald-900">
          {feedback}
        </div>
      )}
      {errorMsg && (
        <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-2.5 text-sm text-red-900">
          {errorMsg}
        </div>
      )}

      <Tabs defaultValue="units">
        <TabsList>
          <TabsTrigger value="units">Blood Units ({state.units.length})</TabsTrigger>
          <TabsTrigger value="usage">Daily Usage ({state.consumption.length})</TabsTrigger>
          <TabsTrigger value="trail">Custody Trail ({state.movements.length})</TabsTrigger>
        </TabsList>

        <TabsContent value="units" className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="relative">
              <Search className="h-4 w-4 text-muted-foreground absolute left-3 top-3" />
              <Input
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search unit code, hospital, shelf..."
                className="pl-9"
              />
            </div>
            <Select value={groupFilter} onChange={(e) => setGroupFilter(e.target.value)}>
              <option value="ALL">All Blood Groups</option>
              {BLOOD_GROUPS.map((g) => (
                <option key={g} value={g}>
                  {g}
                </option>
              ))}
            </Select>
            <Select value={orgFilter} onChange={(e) => setOrgFilter(e.target.value)}>
              <option value="ALL">All Facilities</option>
              {state.organizations.map((org) => (
                <option key={org.id} value={org.id}>
                  {org.name}
                </option>
              ))}
            </Select>
          </div>

          <Card>
            <CardContent className="p-0">
              {/* Desktop Table */}
              <div className="hidden md:block overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-border bg-secondary/40 text-muted-foreground">
                    <tr>
                      <th className="px-4 py-3 font-medium">Unit Code</th>
                      <th className="px-4 py-3 font-medium">Facility</th>
                      <th className="px-4 py-3 font-medium">Group &amp; Component</th>
                      <th className="px-4 py-3 font-medium">Expires</th>
                      <th className="px-4 py-3 font-medium">Status</th>
                      <th className="px-4 py-3 font-medium text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {filteredUnits.slice(0, 60).map((unit) => (
                      <tr key={unit.id} className="hover:bg-secondary/25">
                        <td className="px-4 py-3 font-mono font-medium text-foreground">
                          {unit.unitCode}
                          <div className="font-sans text-[11px] font-normal text-muted-foreground">
                            {unit.storageLocation}
                          </div>
                        </td>
                        <td className="px-4 py-3 text-foreground">
                          {orgMap.get(unit.organizationId) ?? 'Hospital'}
                        </td>
                        <td className="px-4 py-3">
                          <span className="font-semibold text-foreground">{unit.bloodGroup}</span>{' '}
                          <span className="text-muted-foreground">
                            · {formatComponentName(unit.component)}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-muted-foreground tabular-nums">
                          {unit.expiresAt.slice(0, 10)}
                        </td>
                        <td className="px-4 py-3">
                          <Badge variant={statusBadgeVariant(unit.status)}>
                            {formatUnitStatus(unit.status)}
                          </Badge>
                        </td>
                        <td className="px-4 py-3 text-right">
                          <div className="inline-flex items-center gap-1.5">
                            {(unit.status === 'AVAILABLE' || unit.status === 'RESERVED') && (
                              <Button
                                size="sm"
                                variant="default"
                                onClick={() => void handleStatusUpdate(unit.id, 'ISSUED', unit.unitCode)}
                              >
                                Issue
                              </Button>
                            )}
                            {unit.status === 'AVAILABLE' && (
                              <Button
                                size="sm"
                                variant="outline"
                                onClick={() => void handleStatusUpdate(unit.id, 'RESERVED', unit.unitCode)}
                              >
                                Reserve
                              </Button>
                            )}
                            {unit.status === 'RESERVED' && (
                              <Button
                                size="sm"
                                variant="outline"
                                onClick={() => void handleStatusUpdate(unit.id, 'AVAILABLE', unit.unitCode)}
                              >
                                Release
                              </Button>
                            )}
                            {unit.status === 'AVAILABLE' && (
                              <Button
                                size="sm"
                                variant="ghost"
                                onClick={() =>
                                  void handleStatusUpdate(unit.id, 'QUARANTINED', unit.unitCode)
                                }
                              >
                                Hold
                              </Button>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {/* Mobile Stacked Cards */}
              <div className="md:hidden divide-y divide-border">
                {filteredUnits.slice(0, 30).map((unit) => (
                  <div key={unit.id} className="p-4 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-xs font-semibold text-foreground">
                        {unit.unitCode}
                      </span>
                      <Badge variant={statusBadgeVariant(unit.status)}>
                        {formatUnitStatus(unit.status)}
                      </Badge>
                    </div>
                    <div className="text-sm font-medium text-foreground">
                      {unit.bloodGroup} · {formatComponentName(unit.component)}
                    </div>
                    <div className="text-xs text-muted-foreground">
                      {orgMap.get(unit.organizationId) ?? 'Hospital'} · Expires{' '}
                      {unit.expiresAt.slice(0, 10)}
                    </div>
                    <div className="flex flex-wrap gap-2 pt-1">
                      {(unit.status === 'AVAILABLE' || unit.status === 'RESERVED') && (
                        <Button
                          size="sm"
                          variant="default"
                          onClick={() => void handleStatusUpdate(unit.id, 'ISSUED', unit.unitCode)}
                        >
                          Issue
                        </Button>
                      )}
                      {unit.status === 'AVAILABLE' && (
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => void handleStatusUpdate(unit.id, 'RESERVED', unit.unitCode)}
                        >
                          Reserve
                        </Button>
                      )}
                      {unit.status === 'RESERVED' && (
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => void handleStatusUpdate(unit.id, 'AVAILABLE', unit.unitCode)}
                        >
                          Release
                        </Button>
                      )}
                    </div>
                  </div>
                ))}
              </div>

              {filteredUnits.length === 0 && (
                <div className="p-8 text-center text-sm text-muted-foreground">
                  No blood units match your filter criteria.
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="usage">
          <Card>
            <CardHeader>
              <CardTitle>Recent Hospital Blood Usage</CardTitle>
              <CardDescription>
                Daily transfusions and clinical issues logged across facilities.
              </CardDescription>
            </CardHeader>
            <CardContent className="divide-y divide-border p-0">
              {state.consumption.slice(0, 40).map((item) => (
                <div
                  key={item.id}
                  className="px-5 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                >
                  <div>
                    <div className="text-sm font-medium text-foreground">
                      {orgMap.get(item.organizationId) ?? 'Hospital'} ·{' '}
                      <span className="font-semibold">{item.bloodGroup}</span>{' '}
                      {formatComponentName(item.component)}
                    </div>
                    <div className="text-xs text-muted-foreground">
                      {item.consumedAt.slice(0, 10)}
                      {item.notes ? ` · ${item.notes}` : ''}
                    </div>
                  </div>
                  <Badge variant="outline" className="w-fit tabular-nums">
                    {item.quantityUnits} unit{item.quantityUnits === 1 ? '' : 's'} issued
                  </Badge>
                </div>
              ))}
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="trail">
          <Card>
            <CardHeader>
              <CardTitle>Unit Custody &amp; Movement Log</CardTitle>
              <CardDescription>
                Immutable timeline of every blood unit status update and transfer step.
              </CardDescription>
            </CardHeader>
            <CardContent className="divide-y divide-border p-0">
              {state.movements.slice(0, 40).map((m) => (
                <div
                  key={m.id}
                  className="px-5 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-1.5"
                >
                  <div>
                    <div className="text-sm font-medium text-foreground">
                      {m.movementType.replaceAll('_', ' ')} ·{' '}
                      {orgMap.get(m.organizationId) ?? 'Hospital'}
                    </div>
                    <div className="text-xs text-muted-foreground">{m.reason}</div>
                  </div>
                  <div className="flex items-center gap-2">
                    <Badge variant={statusBadgeVariant(m.newStatus)}>
                      {formatUnitStatus(m.newStatus)}
                    </Badge>
                    <span className="text-[11px] text-muted-foreground tabular-nums">
                      {m.occurredAt.slice(0, 16).replace('T', ' ')}
                    </span>
                  </div>
                </div>
              ))}
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>
    </div>
  );
}

export function CoordinationWorkspace({
  state,
  client,
  onRefresh,
}: {
  state: WorkspaceState;
  client: BloodNetApiClient;
  onRefresh: () => Promise<void>;
}) {
  const defaultOrgId = state.user.organizationId ?? state.organizations[0]?.id ?? '';
  const [createOpen, setCreateOpen] = useState(false);
  const [reqOrgId, setReqOrgId] = useState(defaultOrgId);
  const [bloodGroup, setBloodGroup] = useState<BloodGroup>('O-');
  const [component, setComponent] = useState<BloodComponent>('RBC');
  const [quantityUnits, setQuantityUnits] = useState(3);
  const [priority, setPriority] = useState<RequestPriority>('URGENT');
  const [submitting, setSubmitting] = useState(false);
  const [matchingId, setMatchingId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const orgMap = useMemo(
    () => new Map(state.organizations.map((o) => [o.id, o.name])),
    [state.organizations]
  );

  async function handleCreateRequest(e: FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setErrorMsg(null);
    setFeedback(null);
    try {
      const requiredBy = new Date(Date.now() + 12 * 60 * 60 * 1000).toISOString();
      const created = await client.createRequest({
        requestingOrganizationId: reqOrgId || defaultOrgId,
        bloodGroup,
        component,
        quantityUnits,
        requiredBy,
        priority,
      });
      await client.matchRequest(created.id);
      setFeedback(
        `Created request for ${quantityUnits} unit(s) of ${bloodGroup} ${formatComponentName(component)} and searched partner blood banks.`
      );
      setCreateOpen(false);
      await onRefresh();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to create blood request.');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleFindMatches(reqId: string) {
    setMatchingId(reqId);
    setErrorMsg(null);
    setFeedback(null);
    try {
      const res = await client.matchRequest(reqId);
      setFeedback(
        res.recommendations.length > 0
          ? `Found ${res.recommendations.length} donor transfer option${res.recommendations.length === 1 ? '' : 's'}.`
          : 'No surplus donor bank matched yet for that group/component.'
      );
      await onRefresh();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Matching failed.');
    } finally {
      setMatchingId(null);
    }
  }

  async function handleDecision(id: string, decision: 'APPROVE' | 'REJECT') {
    setErrorMsg(null);
    setFeedback(null);
    try {
      await client.decideRecommendation(
        id,
        decision,
        decision === 'APPROVE' ? 'Approved by BloodNet coordinator' : 'Declined by coordinator'
      );
      setFeedback(decision === 'APPROVE' ? 'Transfer approved and units reserved.' : 'Transfer declined.');
      await onRefresh();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to update decision.');
    }
  }

  async function handleDispatch(id: string, next: 'IN_TRANSIT' | 'RECEIVED') {
    setErrorMsg(null);
    setFeedback(null);
    try {
      await client.updateTransferStatus(id, next, `Marked ${next.toLowerCase()} by coordinator`);
      setFeedback(next === 'IN_TRANSIT' ? 'Transfer dispatched.' : 'Transfer marked delivered.');
      await onRefresh();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to update transfer status.');
    }
  }

  return (
    <div className="space-y-6">
      {/* Simple 3-step coordination guide + Primary Action */}
      <div className="rounded-2xl border border-border bg-card p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 flex-1">
          <div className="flex items-start gap-2.5">
            <span className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-primary/15 text-xs font-bold text-primary">
              1
            </span>
            <div>
              <div className="text-xs font-semibold text-foreground">Request Blood</div>
              <p className="text-[11px] text-muted-foreground">Log group, component, and urgency.</p>
            </div>
          </div>
          <div className="flex items-start gap-2.5">
            <span className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-primary/15 text-xs font-bold text-primary">
              2
            </span>
            <div>
              <div className="text-xs font-semibold text-foreground">Match Donor Bank</div>
              <p className="text-[11px] text-muted-foreground">Ranked by compatibility, distance &amp; expiry.</p>
            </div>
          </div>
          <div className="flex items-start gap-2.5">
            <span className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-primary/15 text-xs font-bold text-primary">
              3
            </span>
            <div>
              <div className="text-xs font-semibold text-foreground">Approve &amp; Track</div>
              <p className="text-[11px] text-muted-foreground">Reserve stock and confirm delivery.</p>
            </div>
          </div>
        </div>

        <Dialog open={createOpen} onOpenChange={setCreateOpen}>
          <DialogTrigger asChild>
            <Button size="default" className="shrink-0">
              <Plus className="h-4 w-4" />
              <span>Raise Blood Request</span>
            </Button>
          </DialogTrigger>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Raise Inter-Hospital Blood Request</DialogTitle>
              <DialogDescription>
                BloodNet automatically searches cleared surplus stock at nearby hospitals once submitted.
              </DialogDescription>
            </DialogHeader>
            <form onSubmit={handleCreateRequest} className="space-y-3.5">
              <label className="block space-y-1">
                <span className="text-xs font-medium text-muted-foreground">Requesting Hospital</span>
                <Select value={reqOrgId} onChange={(e) => setReqOrgId(e.target.value)}>
                  {state.organizations.map((org) => (
                    <option key={org.id} value={org.id}>
                      {org.name}
                    </option>
                  ))}
                </Select>
              </label>
              <div className="grid grid-cols-2 gap-3">
                <label className="block space-y-1">
                  <span className="text-xs font-medium text-muted-foreground">Blood Group</span>
                  <Select
                    value={bloodGroup}
                    onChange={(e) => setBloodGroup(e.target.value as BloodGroup)}
                  >
                    {BLOOD_GROUPS.map((g) => (
                      <option key={g} value={g}>
                        {g}
                      </option>
                    ))}
                  </Select>
                </label>
                <label className="block space-y-1">
                  <span className="text-xs font-medium text-muted-foreground">Component</span>
                  <Select
                    value={component}
                    onChange={(e) => setComponent(e.target.value as BloodComponent)}
                  >
                    {BLOOD_COMPONENTS.map((c) => (
                      <option key={c} value={c}>
                        {formatComponentName(c)}
                      </option>
                    ))}
                  </Select>
                </label>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <label className="block space-y-1">
                  <span className="text-xs font-medium text-muted-foreground">Quantity (Units)</span>
                  <Input
                    type="number"
                    min={1}
                    max={50}
                    value={quantityUnits}
                    onChange={(e) => setQuantityUnits(Number(e.target.value))}
                  />
                </label>
                <label className="block space-y-1">
                  <span className="text-xs font-medium text-muted-foreground">Urgency</span>
                  <Select
                    value={priority}
                    onChange={(e) => setPriority(e.target.value as RequestPriority)}
                  >
                    <option value="EMERGENCY">Emergency (Immediate)</option>
                    <option value="URGENT">Urgent (Within 12h)</option>
                    <option value="ROUTINE">Routine</option>
                  </Select>
                </label>
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <Button variant="outline" onClick={() => setCreateOpen(false)}>
                  Cancel
                </Button>
                <Button type="submit" disabled={submitting}>
                  {submitting ? 'Searching partner stock...' : 'Submit & Find Match'}
                </Button>
              </div>
            </form>
          </DialogContent>
        </Dialog>
      </div>

      {feedback && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-sm text-emerald-900">
          {feedback}
        </div>
      )}
      {errorMsg && (
        <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-2.5 text-sm text-red-900">
          {errorMsg}
        </div>
      )}

      <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
        {/* Left: Hospital Blood Requests */}
        <Card>
          <CardHeader>
            <CardTitle>Hospital Blood Requests ({state.requests.length})</CardTitle>
            <CardDescription>Requests raised by facilities awaiting stock allocation</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            {state.requests.length === 0 ? (
              <p className="text-sm text-muted-foreground py-4">
                No active blood requests right now. Use &ldquo;Raise Blood Request&rdquo; above if stock is needed.
              </p>
            ) : (
              state.requests.map((req) => (
                <div
                  key={req.id}
                  className="rounded-xl border border-border bg-background/60 p-4 space-y-3"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <div className="text-sm font-semibold text-foreground">
                        {orgMap.get(req.requestingOrganizationId) ?? 'Hospital'}
                      </div>
                      <div className="text-xs text-muted-foreground mt-0.5">
                        Needs <span className="font-semibold text-foreground">{req.quantityUnits} unit(s)</span> of{' '}
                        <span className="font-semibold text-foreground">{req.bloodGroup}</span>{' '}
                        {formatComponentName(req.component)}
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <Badge variant={priorityBadgeVariant(req.priority)}>{req.priority}</Badge>
                      <Badge variant="outline">{req.status.replaceAll('_', ' ')}</Badge>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-border/60">
                    <span className="text-[11px] text-muted-foreground">
                      Needed by {req.requiredBy.slice(0, 16).replace('T', ' ')}
                    </span>
                    <div className="flex items-center gap-2">
                      {(req.status === 'PENDING' ||
                        req.status === 'UNDER_REVIEW' ||
                        req.status === 'MATCHED') && (
                        <Button
                          size="sm"
                          variant="outline"
                          disabled={matchingId === req.id}
                          onClick={() => void handleFindMatches(req.id)}
                        >
                          {matchingId === req.id ? 'Matching...' : 'Find Match'}
                        </Button>
                      )}
                      {req.status !== 'FULFILLED' && req.status !== 'CANCELLED' ? (
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => void client.cancelRequest(req.id).then(onRefresh)}
                        >
                          Cancel
                        </Button>
                      ) : null}
                    </div>
                  </div>
                </div>
              ))
            )}
          </CardContent>
        </Card>

        {/* Right: Matched Transfers & Approval Queue */}
        <Card>
          <CardHeader>
            <CardTitle>Matched Transfers &amp; Dispatch ({state.recommendations.length})</CardTitle>
            <CardDescription>
              Donor units matched automatically; approve to reserve units and track dispatch
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            {state.recommendations.length === 0 ? (
              <p className="text-sm text-muted-foreground py-4">
                No transfer matches generated yet. Click &ldquo;Find Match&rdquo; on any open request.
              </p>
            ) : (
              state.recommendations.map((rec) => (
                <div
                  key={rec.id}
                  className="rounded-xl border border-border bg-background/60 p-4 space-y-3"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <div className="text-sm font-semibold text-foreground">
                        {orgMap.get(rec.sourceOrganizationId) ?? 'Donor Bank'} →{' '}
                        {orgMap.get(rec.destinationOrganizationId) ?? 'Receiving Hospital'}
                      </div>
                      <div className="text-xs text-muted-foreground mt-0.5">
                        {rec.quantityUnits} unit(s) · {rec.bloodGroup}{' '}
                        {formatComponentName(rec.component)}
                        {rec.distanceKm !== null ? ` · ${rec.distanceKm.toFixed(0)} km apart` : ''}
                      </div>
                    </div>
                    <Badge variant={transferBadgeVariant(rec.transferStatus)}>
                      {formatTransferLabel(rec.transferStatus)}
                    </Badge>
                  </div>

                  <p className="text-xs text-slate-700 leading-relaxed">{rec.rationale}</p>

                  {rec.clinicalWarnings.length > 0 && (
                    <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-[11px] text-amber-900">
                      {rec.clinicalWarnings.join(' · ')}
                    </div>
                  )}

                  <div className="flex flex-wrap gap-2 pt-1">
                    {(rec.transferStatus === 'PROPOSED' ||
                      rec.transferStatus === 'AWAITING_APPROVAL') && (
                      <>
                        <Button size="sm" onClick={() => void handleDecision(rec.id, 'APPROVE')}>
                          Approve &amp; Reserve
                        </Button>
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => void handleDecision(rec.id, 'REJECT')}
                        >
                          Decline
                        </Button>
                      </>
                    )}
                    {rec.transferStatus === 'APPROVED' && (
                      <Button size="sm" onClick={() => void handleDispatch(rec.id, 'IN_TRANSIT')}>
                        Mark Dispatched
                      </Button>
                    )}
                    {rec.transferStatus === 'IN_TRANSIT' && (
                      <Button size="sm" onClick={() => void handleDispatch(rec.id, 'RECEIVED')}>
                        Confirm Delivered
                      </Button>
                    )}
                  </div>
                </div>
              ))
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
