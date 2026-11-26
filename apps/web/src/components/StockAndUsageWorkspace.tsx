import type { BloodNetApiClient } from '@bloodnet/api-client';
import {
  BLOOD_COMPONENTS,
  BLOOD_GROUPS,
  type BloodComponent,
  type BloodGroup,
  type UnitStatus,
} from '@bloodnet/types';
import { Plus, Search } from 'lucide-react';
import { useMemo, useState, type FormEvent } from 'react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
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
import { formatComponentName, formatUnitStatus } from '../navigation';
import ScanHeartIcon from './icons/scan-heart-icon';
import { statusBadgeVariant, type WorkspaceState } from './operations-shared';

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
                <ScanHeartIcon size={15} className="text-primary" aria-hidden="true" />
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
                <div className="space-y-1">
                  <label htmlFor="usage-org" className="block text-xs font-medium text-muted-foreground">
                    Hospital / Bank
                  </label>
                  <Select id="usage-org" value={usageOrgId} onChange={(e) => setUsageOrgId(e.target.value)}>
                    {state.organizations.map((org) => (
                      <option key={org.id} value={org.id}>
                        {org.name}
                      </option>
                    ))}
                  </Select>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <label htmlFor="usage-group" className="block text-xs font-medium text-muted-foreground">
                      Blood Group
                    </label>
                    <Select
                      id="usage-group"
                      value={usageGroup}
                      onChange={(e) => setUsageGroup(e.target.value as BloodGroup)}
                    >
                      {BLOOD_GROUPS.map((g) => (
                        <option key={g} value={g}>
                          {g}
                        </option>
                      ))}
                    </Select>
                  </div>
                  <div className="space-y-1">
                    <label htmlFor="usage-component" className="block text-xs font-medium text-muted-foreground">
                      Component
                    </label>
                    <Select
                      id="usage-component"
                      value={usageComponent}
                      onChange={(e) => setUsageComponent(e.target.value as BloodComponent)}
                    >
                      {BLOOD_COMPONENTS.map((c) => (
                        <option key={c} value={c}>
                          {formatComponentName(c)}
                        </option>
                      ))}
                    </Select>
                  </div>
                </div>
                <div className="space-y-1">
                  <label htmlFor="usage-qty" className="block text-xs font-medium text-muted-foreground">
                    Units Issued
                  </label>
                  <Input
                    id="usage-qty"
                    type="number"
                    min={1}
                    max={100}
                    value={usageQty}
                    onChange={(e) => setUsageQty(Number(e.target.value))}
                  />
                </div>
                <div className="space-y-1">
                  <label htmlFor="usage-notes" className="block text-xs font-medium text-muted-foreground">
                    Clinical Notes
                  </label>
                  <Input id="usage-notes" value={usageNotes} onChange={(e) => setUsageNotes(e.target.value)} />
                </div>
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
                <Plus className="h-4 w-4" aria-hidden="true" />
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
                  <div className="space-y-1">
                    <label htmlFor="unit-code" className="block text-xs font-medium text-muted-foreground">
                      Unit Code
                    </label>
                    <Input
                      id="unit-code"
                      required
                      value={unitCode}
                      onChange={(e) => setUnitCode(e.target.value)}
                    />
                  </div>
                  <div className="space-y-1">
                    <label htmlFor="unit-org" className="block text-xs font-medium text-muted-foreground">
                      Hospital / Bank
                    </label>
                    <Select id="unit-org" value={unitOrgId} onChange={(e) => setUnitOrgId(e.target.value)}>
                      {state.organizations.map((org) => (
                        <option key={org.id} value={org.id}>
                          {org.name}
                        </option>
                      ))}
                    </Select>
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <label htmlFor="unit-group" className="block text-xs font-medium text-muted-foreground">
                      Blood Group
                    </label>
                    <Select
                      id="unit-group"
                      value={unitGroup}
                      onChange={(e) => setUnitGroup(e.target.value as BloodGroup)}
                    >
                      {BLOOD_GROUPS.map((g) => (
                        <option key={g} value={g}>
                          {g}
                        </option>
                      ))}
                    </Select>
                  </div>
                  <div className="space-y-1">
                    <label htmlFor="unit-component" className="block text-xs font-medium text-muted-foreground">
                      Component
                    </label>
                    <Select
                      id="unit-component"
                      value={unitComponent}
                      onChange={(e) => setUnitComponent(e.target.value as BloodComponent)}
                    >
                      {BLOOD_COMPONENTS.map((c) => (
                        <option key={c} value={c}>
                          {formatComponentName(c)}
                        </option>
                      ))}
                    </Select>
                  </div>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <label htmlFor="unit-shelf" className="block text-xs font-medium text-muted-foreground">
                      Storage Shelf
                    </label>
                    <Input
                      id="unit-shelf"
                      required
                      value={unitLocation}
                      onChange={(e) => setUnitLocation(e.target.value)}
                    />
                  </div>
                  <div className="space-y-1">
                    <label htmlFor="unit-expiry" className="block text-xs font-medium text-muted-foreground">
                      Shelf Life (Days)
                    </label>
                    <Input
                      id="unit-expiry"
                      type="number"
                      min={1}
                      max={365}
                      value={unitDaysExpiry}
                      onChange={(e) => setUnitDaysExpiry(Number(e.target.value))}
                    />
                  </div>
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
        <div
          role="status"
          aria-live="polite"
          className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-sm text-emerald-900"
        >
          {feedback}
        </div>
      )}
      {errorMsg && (
        <div
          role="alert"
          className="rounded-xl border border-red-200 bg-red-50 px-4 py-2.5 text-sm text-red-900"
        >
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
              <Search className="h-4 w-4 text-muted-foreground absolute left-3 top-3" aria-hidden="true" />
              <Input
                id="stock-search"
                aria-label="Search unit code, hospital, or storage shelf"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search unit code, hospital, shelf..."
                className="pl-9"
              />
            </div>
            <Select
              id="stock-group-filter"
              aria-label="Filter by blood group"
              value={groupFilter}
              onChange={(e) => setGroupFilter(e.target.value)}
            >
              <option value="ALL">All Blood Groups</option>
              {BLOOD_GROUPS.map((g) => (
                <option key={g} value={g}>
                  {g}
                </option>
              ))}
            </Select>
            <Select
              id="stock-org-filter"
              aria-label="Filter by hospital or blood bank"
              value={orgFilter}
              onChange={(e) => setOrgFilter(e.target.value)}
            >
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
              <div className="hidden md:block overflow-x-auto">
                <table className="w-full text-left text-xs" aria-label="Tracked blood component units">
                  <thead className="border-b border-border bg-secondary/40 text-muted-foreground">
                    <tr>
                      <th scope="col" className="px-4 py-3 font-medium">Unit Code</th>
                      <th scope="col" className="px-4 py-3 font-medium">Facility</th>
                      <th scope="col" className="px-4 py-3 font-medium">Group &amp; Component</th>
                      <th scope="col" className="px-4 py-3 font-medium">Expires</th>
                      <th scope="col" className="px-4 py-3 font-medium">Status</th>
                      <th scope="col" className="px-4 py-3 font-medium text-right">Actions</th>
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
export default StockAndUsageWorkspace;
