import type { BloodNetApiClient } from '@bloodnet/api-client';
import type { PredictionDto } from '@bloodnet/contracts';
import { ArrowRight, CheckCircle2, PackagePlus } from 'lucide-react';
import { useMemo, useState } from 'react';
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
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { formatComponentName, type NavSectionId } from '../navigation';
import ScanHeartIcon from './icons/scan-heart-icon';
import SparklesIcon from './icons/sparkles-icon';
import TriangleAlertIcon from './icons/triangle-alert-icon';
import TruckElectricIcon from './icons/truck-electric-icon';
import {
  formatGreetingName,
  formatRiskLabel,
  getGreeting,
  riskBadgeVariant,
  type WorkspaceState,
} from './operations-shared';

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
        chartPoints.push({
          day: nextDate.toISOString().slice(5, 10),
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

  const readyCount = state.summary?.totalAvailableUnits ?? 0;
  const orgCount = state.summary?.totalOrganizations ?? state.organizations.length;
  const warningsCount = (state.summary?.criticalRiskCount ?? 0) + (state.summary?.highRiskCount ?? 0);
  const expiringCount = state.summary?.expiringSoonUnits ?? 0;
  const openFlowCount =
    (state.summary?.pendingRequestsCount ?? 0) + (state.summary?.activeTransfersCount ?? 0);

  return (
    <div className="space-y-6">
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
        <div
          role="status"
          aria-live="polite"
          className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-sm text-emerald-900"
        >
          {notice}
        </div>
      )}

      {(urgentRisks.length > 0 || pendingApprovals.length > 0) && (
        <section
          aria-label="Priority operational alerts"
          className="rounded-2xl border border-red-200/80 bg-red-50/70 p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
        >
          <div className="flex items-start gap-3">
            <div className="rounded-xl bg-red-100 p-2 text-red-700 shrink-0 mt-0.5" aria-hidden="true">
              <TriangleAlertIcon size={18} />
            </div>
            <div className="space-y-1">
              <div className="text-sm font-semibold text-foreground">Action needed today</div>
              <p className="text-xs sm:text-sm text-muted-foreground leading-relaxed">
                {state.summary?.criticalRiskCount ?? urgentRisks.length} critical or high shortages
                tracked across the network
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
        </section>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <button
          type="button"
          onClick={() => onNavigate('stock')}
          aria-label={`Ready Blood Units: ${readyCount} cleared across ${orgCount} facilities. Open Stock and Usage.`}
          className="text-left rounded-xl border border-border bg-card transition-colors hover:border-primary/45 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring cursor-pointer"
        >
          <CardHeader className="pb-2 flex-row items-center justify-between space-y-0">
            <CardDescription className="text-xs font-medium">Ready Blood Units</CardDescription>
            <ScanHeartIcon size={17} className="text-primary" aria-hidden="true" />
          </CardHeader>
          <CardContent>
            <div className="text-3xl font-bold tracking-tight tabular-nums text-foreground">
              {readyCount}
            </div>
            <p className="text-xs text-muted-foreground mt-1">
              Cleared across {orgCount} facilities
            </p>
          </CardContent>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('alerts')}
          aria-label={`Shortage Warnings: ${warningsCount}. Open Alerts.`}
          className="text-left rounded-xl border border-border bg-card transition-colors hover:border-primary/45 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring cursor-pointer"
        >
          <CardHeader className="pb-2 flex-row items-center justify-between space-y-0">
            <CardDescription className="text-xs font-medium">Shortage Warnings</CardDescription>
            <TriangleAlertIcon size={17} className="text-amber-600" aria-hidden="true" />
          </CardHeader>
          <CardContent>
            <div className="text-3xl font-bold tracking-tight tabular-nums text-foreground">
              {warningsCount}
            </div>
            <p className="text-xs text-muted-foreground mt-1">
              {state.summary?.criticalRiskCount ?? 0} critical, {state.summary?.highRiskCount ?? 0} high priority
            </p>
          </CardContent>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('stock')}
          aria-label={`Expiring Within 72h: ${expiringCount} units. Open Stock and Usage.`}
          className="text-left rounded-xl border border-border bg-card transition-colors hover:border-primary/45 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring cursor-pointer"
        >
          <CardHeader className="pb-2 flex-row items-center justify-between space-y-0">
            <CardDescription className="text-xs font-medium">Expiring Within 72h</CardDescription>
            <PackagePlus className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
          </CardHeader>
          <CardContent>
            <div className="text-3xl font-bold tracking-tight tabular-nums text-foreground">
              {expiringCount}
            </div>
            <p className="text-xs text-muted-foreground mt-1">
              Prioritize earliest-expiry units first
            </p>
          </CardContent>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('coordination')}
          aria-label={`Open Requests and Transfers: ${openFlowCount}. Open Requests and Transfers.`}
          className="text-left rounded-xl border border-border bg-card transition-colors hover:border-primary/45 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring cursor-pointer"
        >
          <CardHeader className="pb-2 flex-row items-center justify-between space-y-0">
            <CardDescription className="text-xs font-medium">Open Requests &amp; Transfers</CardDescription>
            <TruckElectricIcon size={17} className="text-emerald-700" aria-hidden="true" />
          </CardHeader>
          <CardContent>
            <div className="text-3xl font-bold tracking-tight tabular-nums text-foreground">
              {openFlowCount}
            </div>
            <p className="text-xs text-muted-foreground mt-1">
              {state.summary?.pendingRequestsCount ?? 0} open requests, {state.summary?.activeTransfersCount ?? 0} transfers
            </p>
          </CardContent>
        </button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <Card className="lg:col-span-7">
          <CardHeader>
            <CardTitle>Recent Usage &amp; 72-Hour Projected Need</CardTitle>
            <CardDescription>
              Daily blood units issued across the network compared with predicted demand.
            </CardDescription>
          </CardHeader>
          <CardContent
            className="h-72"
            role="img"
            aria-label="Trend line chart showing recent daily units issued alongside 72-hour Holt-Winters demand forecast"
          >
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
                <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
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
export default OverviewWorkspace;
