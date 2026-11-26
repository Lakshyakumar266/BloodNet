import type { BloodNetApiClient } from '@bloodnet/api-client';
import {
  BLOOD_COMPONENTS,
  BLOOD_GROUPS,
  COMPONENT_STORAGE_STANDARDS,
  INDIA_BLOOD_GROUP_DISTRIBUTION,
  isUnitEligibleForSupply,
} from '@bloodnet/types';
import { useMemo, useState } from 'react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { formatComponentName } from '../navigation';
import MapPinIcon from './icons/map-pin-icon';
import RefreshIcon from './icons/refresh-icon';
import { NetworkMapView } from './NetworkMapView';
import type { WorkspaceState } from './operations-shared';

export function MapAndForecastsWorkspace({
  state,
  client,
  onRefresh,
}: {
  state: WorkspaceState;
  client: BloodNetApiClient;
  onRefresh: () => Promise<void>;
}) {
  const [running, setRunning] = useState(false);
  const [horizonFilter, setHorizonFilter] = useState<'ALL' | '24H' | '72H' | '7D'>('ALL');
  const [notice, setNotice] = useState<string | null>(null);

  const orgMap = useMemo(
    () => new Map(state.organizations.map((o) => [o.id, o.name])),
    [state.organizations]
  );

  const visiblePredictions = useMemo(
    () =>
      state.predictions.filter((p) => horizonFilter === 'ALL' || p.horizon === horizonFilter),
    [state.predictions, horizonFilter]
  );

  const groupBalance = useMemo(
    () =>
      BLOOD_GROUPS.map((group) => {
        const eligibleCount = state.units.filter(
          (u) => u.bloodGroup === group && isUnitEligibleForSupply(u)
        ).length;
        const sharePct = INDIA_BLOOD_GROUP_DISTRIBUTION[group];
        return { group, eligibleCount, sharePct };
      }),
    [state.units]
  );

  async function handleRunForecasts() {
    setRunning(true);
    setNotice(null);
    try {
      const res = await client.runForecastPipeline({
        horizon: horizonFilter === 'ALL' ? '72H' : horizonFilter,
      });
      setNotice(
        `Generated ${res.forecastsGenerated} projections and refreshed ${res.risksUpdated} shortage assessments.`
      );
      await onRefresh();
    } catch (err) {
      setNotice(err instanceof Error ? err.message : 'Unable to refresh forecasts.');
    } finally {
      setRunning(false);
    }
  }

  return (
    <Tabs defaultValue="map" className="space-y-4">
      <TabsList>
        <TabsTrigger value="map">
          <MapPinIcon size={15} className="mr-1.5" aria-hidden="true" />
          India Hospital Map
        </TabsTrigger>
        <TabsTrigger value="forecasts">Demand Forecasts ({state.predictions.length})</TabsTrigger>
        <TabsTrigger value="supply">Supply &amp; Cold-Chain</TabsTrigger>
      </TabsList>

      <TabsContent value="map">
        <NetworkMapView
          organizations={state.organizations}
          risks={state.risks}
          recommendations={state.recommendations}
        />
      </TabsContent>

      <TabsContent value="forecasts" className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Forecast horizon filter">
            {(['ALL', '24H', '72H', '7D'] as const).map((h) => (
              <Button
                key={h}
                size="sm"
                aria-pressed={horizonFilter === h}
                variant={horizonFilter === h ? 'default' : 'outline'}
                onClick={() => setHorizonFilter(h)}
              >
                {h === 'ALL'
                  ? 'All Windows'
                  : h === '24H'
                    ? 'Next 24h'
                    : h === '72H'
                      ? 'Next 72h'
                      : 'Next 7 Days'}
              </Button>
            ))}
          </div>
          <Button size="sm" disabled={running} onClick={() => void handleRunForecasts()}>
            <RefreshIcon size={14} className={running ? 'animate-spin' : ''} aria-hidden="true" />
            <span>{running ? 'Refreshing forecasts...' : 'Update Forecasts'}</span>
          </Button>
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

        <Card>
          <CardHeader>
            <CardTitle>Projected Blood Demand ({visiblePredictions.length})</CardTitle>
            <CardDescription>
              Statistical projections trained on each hospital&apos;s historical transfusion trends.
            </CardDescription>
          </CardHeader>
          <CardContent className="p-0">
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left text-xs" aria-label="Hospital blood demand projections">
                <thead className="border-b border-border bg-secondary/40 text-muted-foreground">
                  <tr>
                    <th scope="col" className="px-4 py-3 font-medium">Hospital / Blood Bank</th>
                    <th scope="col" className="px-4 py-3 font-medium">Group &amp; Component</th>
                    <th scope="col" className="px-4 py-3 font-medium">Window</th>
                    <th scope="col" className="px-4 py-3 font-medium">Projected Need</th>
                    <th scope="col" className="px-4 py-3 font-medium">Range</th>
                    <th scope="col" className="px-4 py-3 font-medium">Confidence</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {visiblePredictions.slice(0, 60).map((pred) => {
                    const accuracy = pred.metrics
                      ? `${Math.max(0, Math.round(100 - pred.metrics.wape))}% accuracy`
                      : 'Baseline model';
                    return (
                      <tr key={pred.id} className="hover:bg-secondary/25">
                        <td className="px-4 py-3 font-medium text-foreground">
                          {orgMap.get(pred.organizationId) ?? 'Hospital'}
                        </td>
                        <td className="px-4 py-3">
                          <span className="font-semibold text-foreground">{pred.bloodGroup}</span> ·{' '}
                          <span className="text-muted-foreground">
                            {formatComponentName(pred.component)}
                          </span>
                        </td>
                        <td className="px-4 py-3">
                          <Badge variant="outline">
                            {pred.horizon === '24H'
                              ? 'Next 24h'
                              : pred.horizon === '72H'
                                ? 'Next 72h'
                                : 'Next 7 days'}
                          </Badge>
                        </td>
                        <td className="px-4 py-3 font-semibold text-foreground tabular-nums">
                          {pred.predictedDemandUnits.toFixed(1)} units
                        </td>
                        <td className="px-4 py-3 text-muted-foreground tabular-nums">
                          {pred.confidenceLower.toFixed(1)} – {pred.confidenceUpper.toFixed(1)}
                        </td>
                        <td className="px-4 py-3 text-muted-foreground">{accuracy}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            <div className="md:hidden divide-y divide-border">
              {visiblePredictions.slice(0, 30).map((pred) => (
                <div key={pred.id} className="p-4 space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-semibold text-foreground">
                      {orgMap.get(pred.organizationId) ?? 'Hospital'}
                    </span>
                    <Badge variant="outline">{pred.horizon}</Badge>
                  </div>
                  <div className="text-xs text-muted-foreground">
                    {pred.bloodGroup} · {formatComponentName(pred.component)} ·{' '}
                    <span className="font-semibold text-foreground">
                      {pred.predictedDemandUnits.toFixed(1)} units needed
                    </span>
                  </div>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      </TabsContent>

      <TabsContent value="supply" className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <Card>
          <CardHeader>
            <CardTitle>Network Stock vs National Donor Profile</CardTitle>
            <CardDescription>
              Cleared blood units available compared with India&apos;s population blood group share.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-2.5">
            {groupBalance.map((row) => (
              <div
                key={row.group}
                className="flex items-center justify-between rounded-xl border border-border bg-background/70 px-3.5 py-2.5 text-sm"
              >
                <div className="flex items-center gap-3">
                  <span className="inline-flex h-7 w-10 items-center justify-center rounded-md bg-primary/10 font-bold text-primary text-xs">
                    {row.group}
                  </span>
                  <span className="text-xs text-muted-foreground">
                    ~{(row.sharePct * 100).toFixed(1)}% of national donor demand
                  </span>
                </div>
                <span className="font-semibold text-foreground tabular-nums text-xs sm:text-sm">
                  {row.eligibleCount} unit{row.eligibleCount === 1 ? '' : 's'} ready
                </span>
              </div>
            ))}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>NBTC Cold-Chain Storage Standards</CardTitle>
            <CardDescription>
              Reference storage temperature and maximum shelf life by blood component.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            {BLOOD_COMPONENTS.map((comp) => {
              const std = COMPONENT_STORAGE_STANDARDS[comp];
              return (
                <div
                  key={comp}
                  className="rounded-xl border border-border bg-background/70 p-4 flex items-center justify-between gap-3"
                >
                  <div>
                    <div className="text-sm font-semibold text-foreground">
                      {formatComponentName(comp)}
                    </div>
                    <div className="text-xs text-muted-foreground mt-0.5">
                      Hold strictly at {std.storageTempRange}
                    </div>
                  </div>
                  <Badge variant="outline" className="tabular-nums">
                    Max {std.shelfLifeDays} days
                  </Badge>
                </div>
              );
            })}
          </CardContent>
        </Card>
      </TabsContent>
    </Tabs>
  );
}
export default MapAndForecastsWorkspace;
