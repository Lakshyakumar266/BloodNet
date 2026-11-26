import type {
  OrganizationDto,
  ShortageRiskDto,
  TransferRecommendationDto,
} from '@bloodnet/contracts';
import type { RiskLevel } from '@bloodnet/types';
import { geoMercator, geoPath, type GeoPermissibleObjects } from 'd3-geo';
import { Minus, Plus, RotateCcw } from 'lucide-react';
import { memo, useMemo, useState } from 'react';
import { feature } from 'topojson-client';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Select } from '@/components/ui/input';
import indiaStatesTopo from '../data/india-states.topo.json';
import { formatComponentName } from '../navigation';

const MAP_WIDTH = 600;
const MAP_HEIGHT = 640;

const RISK_PRIORITY: Record<RiskLevel, number> = {
  CRITICAL: 4,
  HIGH: 3,
  MODERATE: 2,
  LOW: 1,
};

function riskMarkerColor(level: RiskLevel | null): string {
  if (level === 'CRITICAL') return '#C23B3B';
  if (level === 'HIGH') return '#C27803';
  if (level === 'MODERATE') return '#B45309';
  if (level === 'LOW') return '#2D6A4F';
  return '#2D6A4F';
}

function riskBadgeVariant(level: RiskLevel): 'critical' | 'high' | 'moderate' | 'healthy' {
  if (level === 'CRITICAL') return 'critical';
  if (level === 'HIGH') return 'high';
  if (level === 'MODERATE') return 'moderate';
  return 'healthy';
}

interface StateProperties {
  st_nm?: string;
  st_code?: string;
}

type IndiaTopology = Parameters<typeof feature>[0] & {
  objects: { states: Parameters<typeof feature>[1] };
};

interface StatePathItem {
  key: string;
  name: string;
  d: string;
}

export const NetworkMapView = memo(function NetworkMapView({
  organizations,
  risks,
  recommendations,
}: {
  organizations: readonly OrganizationDto[];
  risks: readonly ShortageRiskDto[];
  recommendations: readonly TransferRecommendationDto[];
}) {
  const [selectedOrgId, setSelectedOrgId] = useState<string | null>(
    organizations[0]?.id ?? null
  );
  const [hoveredOrgId, setHoveredOrgId] = useState<string | null>(null);
  const [hoveredState, setHoveredState] = useState<string | null>(null);
  const [zoom, setZoom] = useState<number>(1);

  const { statePaths, projection } = useMemo(() => {
    const topology = indiaStatesTopo as unknown as IndiaTopology;
    const fc = feature(topology, topology.objects.states);
    const proj = geoMercator().fitExtent(
      [
        [24, 20],
        [MAP_WIDTH - 24, MAP_HEIGHT - 20],
      ],
      fc as unknown as Parameters<ReturnType<typeof geoMercator>['fitExtent']>[1]
    );
    const pathGen = geoPath(proj);
    const rawFeatures =
      'features' in fc
        ? (fc.features as unknown as Array<{ properties?: StateProperties | null }>)
        : [];
    const paths: StatePathItem[] = [];
    rawFeatures.forEach((feat, idx) => {
      const name = feat.properties?.st_nm ?? `State ${idx + 1}`;
      const d = pathGen(feat as unknown as GeoPermissibleObjects);
      if (d) {
        paths.push({
          key: `${feat.properties?.st_code ?? idx}-${name}`,
          name,
          d,
        });
      }
    });
    return {
      statePaths: paths,
      projection: proj,
    };
  }, []);

  const highestRiskByOrg = useMemo(() => {
    const map = new Map<string, ShortageRiskDto>();
    for (const r of risks) {
      const prev = map.get(r.organizationId);
      if (!prev || RISK_PRIORITY[r.riskLevel] > RISK_PRIORITY[prev.riskLevel]) {
        map.set(r.organizationId, r);
      }
    }
    return map;
  }, [risks]);

  const orgMap = useMemo(
    () => new Map(organizations.map((o) => [o.id, o])),
    [organizations]
  );

  const projectedOrgs = useMemo(
    () =>
      organizations
        .filter((o) => o.coordinates !== null)
        .map((org) => {
          const point = projection([org.coordinates!.longitude, org.coordinates!.latitude]);
          if (!point) return null;
          return { org, x: point[0], y: point[1] };
        })
        .filter((item): item is NonNullable<typeof item> => item !== null),
    [organizations, projection]
  );

  const projectedRoutes = useMemo(
    () =>
      recommendations
        .filter((rec) => rec.transferStatus !== 'CANCELLED' && rec.transferStatus !== 'FAILED')
        .map((rec) => {
          const src = orgMap.get(rec.sourceOrganizationId);
          const dst = orgMap.get(rec.destinationOrganizationId);
          if (!src?.coordinates || !dst?.coordinates) return null;
          const p1 = projection([src.coordinates.longitude, src.coordinates.latitude]);
          const p2 = projection([dst.coordinates.longitude, dst.coordinates.latitude]);
          if (!p1 || !p2) return null;
          const midX = (p1[0] + p2[0]) / 2;
          const midY = (p1[1] + p2[1]) / 2;
          const dx = p2[0] - p1[0];
          const dy = p2[1] - p1[1];
          const dist = Math.hypot(dx, dy) || 1;
          const arcOffset = Math.min(48, Math.max(16, dist * 0.22));
          const cx = midX - (dy / dist) * arcOffset;
          const cy = midY + (dx / dist) * arcOffset;
          return {
            rec,
            path: `M ${p1[0].toFixed(1)} ${p1[1].toFixed(1)} Q ${cx.toFixed(1)} ${cy.toFixed(1)} ${p2[0].toFixed(1)} ${p2[1].toFixed(1)}`,
          };
        })
        .filter((x): x is NonNullable<typeof x> => x !== null),
    [recommendations, orgMap, projection]
  );

  const selectedOrg = organizations.find((o) => o.id === selectedOrgId) ?? null;
  const selectedRisks = risks.filter((r) => r.organizationId === selectedOrgId);
  const inspectedOrg =
    (hoveredOrgId ? projectedOrgs.find((p) => p.org.id === hoveredOrgId) : null) ??
    (selectedOrgId ? projectedOrgs.find((p) => p.org.id === selectedOrgId) : null);

  const vbWidth = MAP_WIDTH / zoom;
  const vbHeight = MAP_HEIGHT / zoom;
  const vbX = (MAP_WIDTH - vbWidth) / 2;
  const vbY = (MAP_HEIGHT - vbHeight) / 2;

  return (
    <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
      <Card className="lg:col-span-2 overflow-hidden">
        <CardHeader className="border-b border-border flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 pb-4">
          <div>
            <CardTitle>India Blood Bank Network Map</CardTitle>
            <CardDescription>
              Vector map of all participating facilities and active inter-city transfer corridors.
            </CardDescription>
          </div>
          <div className="flex flex-wrap items-center gap-3 text-xs text-muted-foreground">
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-full bg-[#C23B3B]" /> Critical
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-full bg-[#C27803]" /> High
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-full bg-[#2D6A4F]" /> Healthy
            </span>
          </div>
        </CardHeader>

        <div className="relative bg-[#F1F0EA] p-2 sm:p-4">
          <div className="absolute left-4 top-4 z-10 flex flex-col gap-1.5">
            {hoveredState && (
              <div className="rounded-lg border border-border bg-card/95 px-2.5 py-1 text-xs font-medium text-foreground shadow-xs">
                {hoveredState}
              </div>
            )}
            {inspectedOrg && (
              <div className="rounded-lg border border-border bg-card/95 px-2.5 py-1.5 text-xs shadow-xs max-w-[240px]">
                <div className="font-semibold text-foreground truncate">
                  {inspectedOrg.org.name}
                </div>
                <div className="text-[11px] text-muted-foreground">
                  {inspectedOrg.org.city}, {inspectedOrg.org.state}
                </div>
              </div>
            )}
          </div>

          <div className="absolute right-4 top-4 z-10 flex items-center gap-1 rounded-xl border border-border bg-card p-1 shadow-xs">
            <Button
              variant="ghost"
              size="icon"
              aria-label="Zoom out India map"
              disabled={zoom <= 1}
              onClick={() => setZoom((z) => Math.max(1, Number((z - 0.35).toFixed(2))))}
              className="h-7 w-7"
            >
              <Minus className="h-3.5 w-3.5" />
            </Button>
            <Button
              variant="ghost"
              size="icon"
              aria-label="Zoom in India map"
              disabled={zoom >= 2.4}
              onClick={() => setZoom((z) => Math.min(2.4, Number((z + 0.35).toFixed(2))))}
              className="h-7 w-7"
            >
              <Plus className="h-3.5 w-3.5" />
            </Button>
            {zoom > 1 && (
              <Button
                variant="ghost"
                size="icon"
                aria-label="Reset zoom"
                onClick={() => setZoom(1)}
                className="h-7 w-7"
              >
                <RotateCcw className="h-3.5 w-3.5" />
              </Button>
            )}
          </div>

          <svg
            viewBox={`${vbX} ${vbY} ${vbWidth} ${vbHeight}`}
            role="img"
            aria-label="India Blood Bank Network vector map"
            className="w-full h-[380px] sm:h-[490px] select-none"
          >
            <g>
              {statePaths.map((state) => {
                const isHovered = hoveredState === state.name;
                return (
                  <path
                    key={state.key}
                    d={state.d}
                    fill={isHovered ? '#D9ECE8' : '#FCFBF8'}
                    stroke="#CFCBC0"
                    strokeWidth={0.9 / zoom}
                    onMouseEnter={() => setHoveredState(state.name)}
                    onMouseLeave={() => setHoveredState(null)}
                    className="transition-colors duration-150"
                  />
                );
              })}
            </g>

            {/* Active Inter-Hospital Transfer Arcs */}
            <g>
              {projectedRoutes.map(({ rec, path }) => {
                const active = rec.transferStatus === 'IN_TRANSIT' || rec.transferStatus === 'APPROVED';
                return (
                  <path
                    key={rec.id}
                    d={path}
                    fill="none"
                    stroke={active ? '#2D6A4F' : '#0F6466'}
                    strokeWidth={(active ? 2.2 : 1.9) / zoom}
                    strokeDasharray={active ? undefined : `${5 / zoom} ${4 / zoom}`}
                    strokeLinecap="round"
                    opacity={0.88}
                  />
                );
              })}
            </g>

            {/* Hospital & Blood Bank Markers */}
            <g>
              {projectedOrgs.map(({ org, x, y }) => {
                const risk = highestRiskByOrg.get(org.id) ?? null;
                const fill = riskMarkerColor(risk?.riskLevel ?? null);
                const selected = org.id === selectedOrgId;
                const baseRadius = risk?.riskLevel === 'CRITICAL' ? 7.5 : 5.5;
                const radius = baseRadius / Math.sqrt(zoom);

                return (
                  <g
                    key={org.id}
                    role="button"
                    tabIndex={0}
                    aria-label={`${org.name} (${org.city})${risk ? `, ${risk.riskLevel.toLowerCase()} risk` : ''}`}
                    transform={`translate(${x}, ${y})`}
                    onClick={() => setSelectedOrgId(org.id)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        setSelectedOrgId(org.id);
                      }
                    }}
                    onMouseEnter={() => setHoveredOrgId(org.id)}
                    onMouseLeave={() => setHoveredOrgId(null)}
                    className="cursor-pointer focus:outline-none"
                  >
                    {selected && (
                      <circle
                        r={(baseRadius + 5) / Math.sqrt(zoom)}
                        fill="none"
                        stroke="#0F172A"
                        strokeWidth={1.8 / zoom}
                        opacity={0.85}
                      />
                    )}
                    <circle
                      r={radius}
                      fill={fill}
                      stroke="#FFFFFF"
                      strokeWidth={1.8 / zoom}
                    />
                  </g>
                );
              })}
            </g>
          </svg>
        </div>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Selected Facility</CardTitle>
          <CardDescription>Choose a hospital or blood centre to inspect</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <Select
            aria-label="Select facility"
            value={selectedOrgId ?? ''}
            onChange={(e) => setSelectedOrgId(e.target.value)}
          >
            {organizations.map((org) => (
              <option key={org.id} value={org.id}>
                {org.name} ({org.city})
              </option>
            ))}
          </Select>

          {selectedOrg ? (
            <div className="space-y-4 text-sm">
              <div className="rounded-xl border border-border bg-secondary/40 p-3.5 space-y-1">
                <div className="font-semibold text-foreground">{selectedOrg.name}</div>
                <div className="text-xs text-muted-foreground">
                  {selectedOrg.address}, {selectedOrg.city}, {selectedOrg.state}
                </div>
                <div className="text-xs text-muted-foreground">
                  Phone: {selectedOrg.contactPhone}
                </div>
              </div>

              <div className="space-y-2">
                <div className="text-xs font-semibold text-foreground">
                  Shortage Outlook ({selectedRisks.length})
                </div>
                {selectedRisks.length === 0 ? (
                  <p className="text-xs text-muted-foreground">
                    All monitored components are currently within healthy reserve levels.
                  </p>
                ) : (
                  <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
                    {selectedRisks.slice(0, 6).map((risk) => (
                      <div
                        key={risk.id}
                        className="rounded-xl border border-border p-3 flex items-center justify-between gap-2"
                      >
                        <div className="text-xs">
                          <div className="font-semibold text-foreground">
                            {risk.bloodGroup} {formatComponentName(risk.component)} ({risk.horizon})
                          </div>
                          <div className="text-muted-foreground tabular-nums mt-0.5">
                            Ready: {risk.eligibleSupplyUnits} · Needed: {risk.projectedDemandUnits} units
                          </div>
                        </div>
                        <Badge variant={riskBadgeVariant(risk.riskLevel)}>{risk.riskLevel}</Badge>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          ) : (
            <p className="text-sm text-muted-foreground">No facilities available.</p>
          )}
        </CardContent>
      </Card>
    </div>
  );
});
