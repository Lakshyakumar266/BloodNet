import type { BloodNetApiClient } from '@bloodnet/api-client';
import type {
  AlertDto,
  AuditLogDto,
  OrganizationDto,
  UserSummaryDto,
  WorkerHealthDto,
} from '@bloodnet/contracts';
import {
  BLOOD_COMPONENTS,
  BLOOD_GROUPS,
  COMPONENT_STORAGE_STANDARDS,
  INDIA_BLOOD_GROUP_DISTRIBUTION,
  isUnitEligibleForSupply,
  type OrganizationType,
  type UserRole,
} from '@bloodnet/types';
import {
  Activity,
  Building2,
  CheckCircle2,
  Plus,
} from 'lucide-react';
import { useMemo, useState, type FormEvent } from 'react';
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
import { formatComponentName, formatRoleName } from '../navigation';
import MapPinIcon from './icons/map-pin-icon';
import RefreshIcon from './icons/refresh-icon';
import ShieldCheckIcon from './icons/shield-check';
import UsersGroupIcon from './icons/users-group-icon';
import { NetworkMapView } from './NetworkMapView';
import type { WorkspaceState } from './OperationsViews';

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
          <MapPinIcon size={15} className="mr-1.5" />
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
          <div className="flex flex-wrap items-center gap-1.5">
            {(['ALL', '24H', '72H', '7D'] as const).map((h) => (
              <Button
                key={h}
                size="sm"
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
            <RefreshIcon size={14} className={running ? 'animate-spin' : ''} />
            <span>{running ? 'Refreshing forecasts...' : 'Update Forecasts'}</span>
          </Button>
        </div>

        {notice && (
          <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-sm text-emerald-900">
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
              <table className="w-full text-left text-xs">
                <thead className="border-b border-border bg-secondary/40 text-muted-foreground">
                  <tr>
                    <th className="px-4 py-3 font-medium">Hospital / Blood Bank</th>
                    <th className="px-4 py-3 font-medium">Group &amp; Component</th>
                    <th className="px-4 py-3 font-medium">Window</th>
                    <th className="px-4 py-3 font-medium">Projected Need</th>
                    <th className="px-4 py-3 font-medium">Range</th>
                    <th className="px-4 py-3 font-medium">Confidence</th>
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

export function AlertsWorkspace({
  alerts,
  organizations,
  client,
  onRefresh,
}: {
  alerts: AlertDto[];
  organizations: OrganizationDto[];
  client: BloodNetApiClient;
  onRefresh: () => Promise<void>;
}) {
  const [filter, setFilter] = useState<'OPEN' | 'UNREAD' | 'RESOLVED' | 'ALL'>('OPEN');
  const orgMap = useMemo(
    () => new Map(organizations.map((o) => [o.id, o.name])),
    [organizations]
  );

  const visibleAlerts = useMemo(
    () =>
      alerts.filter((a) => {
        if (filter === 'OPEN') return !a.isResolved;
        if (filter === 'UNREAD') return !a.isRead && !a.isResolved;
        if (filter === 'RESOLVED') return a.isResolved;
        return true;
      }),
    [alerts, filter]
  );

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        {(
          [
            ['OPEN', 'Active Alerts'],
            ['UNREAD', 'Unread Only'],
            ['RESOLVED', 'Resolved'],
            ['ALL', 'All History'],
          ] as const
        ).map(([key, label]) => (
          <Button
            key={key}
            size="sm"
            variant={filter === key ? 'default' : 'outline'}
            onClick={() => setFilter(key)}
          >
            {label}
          </Button>
        ))}
      </div>

      {visibleAlerts.length === 0 ? (
        <Card>
          <CardContent className="p-8 text-center text-sm text-muted-foreground flex flex-col items-center gap-2">
            <CheckCircle2 className="h-6 w-6 text-emerald-600" />
            <span>No alerts in this view right now.</span>
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-3">
          {visibleAlerts.map((alert) => (
            <Card key={alert.id} className={alert.isResolved ? 'opacity-70' : ''}>
              <CardContent className="p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge
                      variant={
                        alert.severity === 'CRITICAL'
                          ? 'critical'
                          : alert.severity === 'HIGH' || alert.severity === 'MEDIUM'
                            ? 'high'
                            : 'secondary'
                      }
                    >
                      {alert.severity}
                    </Badge>
                    <span className="text-xs font-medium text-muted-foreground">
                      {orgMap.get(alert.organizationId) ?? 'Hospital'}
                    </span>
                    {!alert.isRead && !alert.isResolved && (
                      <span className="h-2 w-2 rounded-full bg-primary" title="Unread alert" />
                    )}
                  </div>
                  <div className="text-sm font-semibold text-foreground">{alert.title}</div>
                  <p className="text-xs sm:text-sm text-muted-foreground">{alert.message}</p>
                </div>

                {!alert.isResolved && (
                  <div className="flex items-center gap-2 shrink-0">
                    {!alert.isRead && (
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => void client.markAlertRead(alert.id).then(onRefresh)}
                      >
                        Mark Read
                      </Button>
                    )}
                    <Button
                      size="sm"
                      onClick={() => void client.resolveAlert(alert.id).then(onRefresh)}
                    >
                      Resolve
                    </Button>
                  </div>
                )}
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}

export function AdminWorkspace({
  state,
  users,
  auditLogs,
  workerHealth,
  client,
  onRefresh,
}: {
  state: WorkspaceState;
  users: UserSummaryDto[];
  auditLogs: AuditLogDto[];
  workerHealth: WorkerHealthDto | null;
  client: BloodNetApiClient;
  onRefresh: () => Promise<void>;
}) {
  const isAdmin =
    state.user.role === 'NETWORK_ADMIN' || state.user.role === 'ORGANIZATION_ADMIN';
  const orgMap = useMemo(
    () => new Map(state.organizations.map((o) => [o.id, o.name])),
    [state.organizations]
  );

  const [orgModalOpen, setOrgModalOpen] = useState(false);
  const [orgName, setOrgName] = useState('');
  const [orgType, setOrgType] = useState<OrganizationType>('HOSPITAL');
  const [orgCity, setOrgCity] = useState('Mumbai');
  const [orgState, setOrgState] = useState('Maharashtra');
  const [orgAddress, setOrgAddress] = useState('');
  const [orgEmail, setOrgEmail] = useState('');
  const [orgPhone, setOrgPhone] = useState('+91-22-24136051');
  const [savingOrg, setSavingOrg] = useState(false);

  const [userModalOpen, setUserModalOpen] = useState(false);
  const [userFullName, setUserFullName] = useState('');
  const [userEmail, setUserEmail] = useState('');
  const [userRole, setUserRole] = useState<UserRole>('MEDICAL_COORDINATOR');
  const [userOrgId, setUserOrgId] = useState<string>(state.organizations[0]?.id ?? '');
  const [userPassword, setUserPassword] = useState('BloodNet@2026');
  const [savingUser, setSavingUser] = useState(false);

  const [notice, setNotice] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  async function handleAddOrg(e: FormEvent) {
    e.preventDefault();
    setSavingOrg(true);
    setErrorMsg(null);
    setNotice(null);
    try {
      await client.createOrganization({
        name: orgName,
        type: orgType,
        address: orgAddress || `${orgCity}, ${orgState}`,
        city: orgCity,
        state: orgState,
        coordinates: null,
        contactEmail: orgEmail,
        contactPhone: orgPhone,
      });
      setNotice(`Added facility "${orgName}" to the BloodNet directory.`);
      setOrgName('');
      setOrgEmail('');
      setOrgAddress('');
      setOrgModalOpen(false);
      await onRefresh();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to register facility.');
    } finally {
      setSavingOrg(false);
    }
  }

  async function handleAddUser(e: FormEvent) {
    e.preventDefault();
    setSavingUser(true);
    setErrorMsg(null);
    setNotice(null);
    try {
      await client.createUser({
        fullName: userFullName,
        email: userEmail,
        role: userRole,
        organizationId: userOrgId || null,
        password: userPassword,
      });
      setNotice(`Added team member "${userFullName}".`);
      setUserFullName('');
      setUserEmail('');
      setUserModalOpen(false);
      await onRefresh();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to create team account.');
    } finally {
      setSavingUser(false);
    }
  }

  return (
    <div className="space-y-4">
      {notice && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-sm text-emerald-900">
          {notice}
        </div>
      )}
      {errorMsg && (
        <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-2.5 text-sm text-red-900">
          {errorMsg}
        </div>
      )}

      <Tabs defaultValue="hospitals">
        <TabsList>
          <TabsTrigger value="hospitals">
            <Building2 className="h-3.5 w-3.5 mr-1.5" />
            Hospitals &amp; Banks ({state.organizations.length})
          </TabsTrigger>
          {isAdmin && (
            <TabsTrigger value="team">
              <UsersGroupIcon size={15} className="mr-1.5" />
              Team ({users.length})
            </TabsTrigger>
          )}
          <TabsTrigger value="health">
            <Activity className="h-3.5 w-3.5 mr-1.5" />
            Account &amp; System Health
          </TabsTrigger>
        </TabsList>

        <TabsContent value="hospitals" className="space-y-4">
          {state.user.role === 'NETWORK_ADMIN' && (
            <div className="flex justify-end">
              <Dialog open={orgModalOpen} onOpenChange={setOrgModalOpen}>
                <DialogTrigger asChild>
                  <Button size="sm">
                    <Plus className="h-4 w-4" />
                    <span>Add Hospital / Blood Bank</span>
                  </Button>
                </DialogTrigger>
                <DialogContent>
                  <DialogHeader>
                    <DialogTitle>Register Participating Blood Bank</DialogTitle>
                    <DialogDescription>
                      Connect another licensed hospital blood bank or red-cross hub.
                    </DialogDescription>
                  </DialogHeader>
                  <form onSubmit={handleAddOrg} className="space-y-3">
                    <label className="block space-y-1">
                      <span className="text-xs font-medium text-muted-foreground">Facility Name</span>
                      <Input required value={orgName} onChange={(e) => setOrgName(e.target.value)} />
                    </label>
                    <div className="grid grid-cols-2 gap-3">
                      <label className="block space-y-1">
                        <span className="text-xs font-medium text-muted-foreground">Type</span>
                        <Select
                          value={orgType}
                          onChange={(e) => setOrgType(e.target.value as OrganizationType)}
                        >
                          <option value="HOSPITAL">Hospital Blood Bank</option>
                          <option value="BLOOD_BANK">Standalone Blood Bank</option>
                        </Select>
                      </label>
                      <label className="block space-y-1">
                        <span className="text-xs font-medium text-muted-foreground">City</span>
                        <Input required value={orgCity} onChange={(e) => setOrgCity(e.target.value)} />
                      </label>
                    </div>
                    <div className="grid grid-cols-2 gap-3">
                      <label className="block space-y-1">
                        <span className="text-xs font-medium text-muted-foreground">State</span>
                        <Input required value={orgState} onChange={(e) => setOrgState(e.target.value)} />
                      </label>
                      <label className="block space-y-1">
                        <span className="text-xs font-medium text-muted-foreground">Contact Phone</span>
                        <Input required value={orgPhone} onChange={(e) => setOrgPhone(e.target.value)} />
                      </label>
                    </div>
                    <label className="block space-y-1">
                      <span className="text-xs font-medium text-muted-foreground">Coordinator Email</span>
                      <Input
                        required
                        type="email"
                        value={orgEmail}
                        onChange={(e) => setOrgEmail(e.target.value)}
                      />
                    </label>
                    <div className="flex justify-end gap-2 pt-2">
                      <Button variant="outline" onClick={() => setOrgModalOpen(false)}>
                        Cancel
                      </Button>
                      <Button type="submit" disabled={savingOrg}>
                        {savingOrg ? 'Registering...' : 'Add Facility'}
                      </Button>
                    </div>
                  </form>
                </DialogContent>
              </Dialog>
            </div>
          )}

          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
            {state.organizations.map((org) => (
              <Card key={org.id}>
                <CardContent className="p-5 space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="text-sm font-semibold text-foreground">{org.name}</div>
                      <div className="text-xs text-muted-foreground mt-0.5">
                        {org.city}, {org.state}
                      </div>
                    </div>
                    <Badge variant={org.isActive ? 'healthy' : 'secondary'}>
                      {org.isActive ? 'Active' : 'Paused'}
                    </Badge>
                  </div>
                  <div className="text-xs text-muted-foreground space-y-0.5">
                    <div>{org.contactEmail}</div>
                    <div>{org.contactPhone}</div>
                  </div>
                  {state.user.role === 'NETWORK_ADMIN' && (
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() =>
                        void client.toggleOrganizationActive(org.id, !org.isActive).then(onRefresh)
                      }
                    >
                      {org.isActive ? 'Pause Participation' : 'Activate Facility'}
                    </Button>
                  )}
                </CardContent>
              </Card>
            ))}
          </div>
        </TabsContent>

        {isAdmin && (
          <TabsContent value="team" className="space-y-4">
            <div className="flex justify-end">
              <Dialog open={userModalOpen} onOpenChange={setUserModalOpen}>
                <DialogTrigger asChild>
                  <Button size="sm">
                    <Plus className="h-4 w-4" />
                    <span>Invite Team Member</span>
                  </Button>
                </DialogTrigger>
                <DialogContent>
                  <DialogHeader>
                    <DialogTitle>Add Blood Bank Coordinator</DialogTitle>
                    <DialogDescription>
                      Create role-scoped login credentials for hospital staff.
                    </DialogDescription>
                  </DialogHeader>
                  <form onSubmit={handleAddUser} className="space-y-3">
                    <label className="block space-y-1">
                      <span className="text-xs font-medium text-muted-foreground">Full Name</span>
                      <Input
                        required
                        value={userFullName}
                        onChange={(e) => setUserFullName(e.target.value)}
                      />
                    </label>
                    <label className="block space-y-1">
                      <span className="text-xs font-medium text-muted-foreground">Work Email</span>
                      <Input
                        required
                        type="email"
                        value={userEmail}
                        onChange={(e) => setUserEmail(e.target.value)}
                      />
                    </label>
                    <div className="grid grid-cols-2 gap-3">
                      <label className="block space-y-1">
                        <span className="text-xs font-medium text-muted-foreground">Role</span>
                        <Select
                          value={userRole}
                          onChange={(e) => setUserRole(e.target.value as UserRole)}
                        >
                          <option value="MEDICAL_COORDINATOR">Medical Coordinator</option>
                          <option value="INVENTORY_OPERATOR">Blood Bank Operator</option>
                          <option value="ORGANIZATION_ADMIN">Facility Administrator</option>
                          <option value="NETWORK_ADMIN">Network Administrator</option>
                        </Select>
                      </label>
                      <label className="block space-y-1">
                        <span className="text-xs font-medium text-muted-foreground">Facility</span>
                        <Select
                          value={userOrgId}
                          onChange={(e) => setUserOrgId(e.target.value)}
                        >
                          <option value="">All Facilities (Network)</option>
                          {state.organizations.map((org) => (
                            <option key={org.id} value={org.id}>
                              {org.name}
                            </option>
                          ))}
                        </Select>
                      </label>
                    </div>
                    <label className="block space-y-1">
                      <span className="text-xs font-medium text-muted-foreground">Initial Password</span>
                      <Input
                        required
                        type="password"
                        value={userPassword}
                        onChange={(e) => setUserPassword(e.target.value)}
                      />
                    </label>
                    <div className="flex justify-end gap-2 pt-2">
                      <Button variant="outline" onClick={() => setUserModalOpen(false)}>
                        Cancel
                      </Button>
                      <Button type="submit" disabled={savingUser}>
                        {savingUser ? 'Creating...' : 'Create Account'}
                      </Button>
                    </div>
                  </form>
                </DialogContent>
              </Dialog>
            </div>

            <Card>
              <CardContent className="divide-y divide-border p-0">
                {users.map((u) => (
                  <div
                    key={u.id}
                    className="px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                  >
                    <div>
                      <div className="text-sm font-semibold text-foreground">{u.fullName}</div>
                      <div className="text-xs text-muted-foreground">
                        {u.email} ·{' '}
                        {u.organizationId
                          ? orgMap.get(u.organizationId) ?? 'Assigned Facility'
                          : 'National Network'}
                      </div>
                    </div>
                    <Badge variant="outline">{formatRoleName(u.role)}</Badge>
                  </div>
                ))}
              </CardContent>
            </Card>
          </TabsContent>
        )}

        <TabsContent value="health" className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <ShieldCheckIcon size={17} className="text-primary" />
                <span>Your Signed-In Profile</span>
              </CardTitle>
              <CardDescription>Current access scope and background worker telemetry</CardDescription>
            </CardHeader>
            <CardContent className="space-y-3 text-sm">
              <div className="rounded-xl border border-border bg-background/70 p-4 space-y-1.5">
                <div className="font-semibold text-foreground">{state.user.fullName}</div>
                <div className="text-xs text-muted-foreground">{state.user.email}</div>
                <div className="pt-1 flex flex-wrap gap-2">
                  <Badge variant="outline">{formatRoleName(state.user.role)}</Badge>
                  <Badge variant="secondary">
                    {state.user.organizationId
                      ? orgMap.get(state.user.organizationId) ?? 'Assigned Hospital'
                      : 'Network-Wide Access'}
                  </Badge>
                </div>
              </div>

              <div className="rounded-xl border border-border bg-background/70 p-4 space-y-2 text-xs">
                <div className="flex items-center justify-between">
                  <span className="font-medium text-muted-foreground">Background Worker</span>
                  <Badge variant={workerHealth?.status === 'online' ? 'healthy' : 'high'}>
                    {workerHealth?.status === 'online'
                      ? 'Online'
                      : workerHealth?.status ?? 'Checking'}
                  </Badge>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-muted-foreground">Queued Forecast Jobs</span>
                  <span className="font-medium tabular-nums">
                    {workerHealth?.queuedJobsCount ?? 0}
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-muted-foreground">Pending Domain Events</span>
                  <span className="font-medium tabular-nums">
                    {workerHealth?.pendingEventsCount ?? 0}
                  </span>
                </div>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Recent Coordinator Audit Trail</CardTitle>
              <CardDescription>Security and clinical accountability log</CardDescription>
            </CardHeader>
            <CardContent className="divide-y divide-border p-0">
              {auditLogs.length === 0 ? (
                <div className="p-6 text-xs text-muted-foreground">
                  Detailed audit logs are visible to Network and Facility Administrators.
                </div>
              ) : (
                auditLogs.slice(0, 12).map((log) => (
                  <div key={log.id} className="px-5 py-3 flex items-center justify-between gap-3 text-xs">
                    <div>
                      <div className="font-medium text-foreground">
                        {log.action.replaceAll('_', ' ')} · {log.resourceType}
                      </div>
                      <div className="text-muted-foreground">{formatRoleName(log.actorRole)}</div>
                    </div>
                    <span className="text-muted-foreground tabular-nums shrink-0">
                      {log.occurredAt.slice(0, 16).replace('T', ' ')}
                    </span>
                  </div>
                ))
              )}
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>
    </div>
  );
}
