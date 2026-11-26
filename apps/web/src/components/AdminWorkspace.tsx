import type { BloodNetApiClient } from '@bloodnet/api-client';
import type { AuditLogDto, UserSummaryDto, WorkerHealthDto } from '@bloodnet/contracts';
import type { OrganizationType, UserRole } from '@bloodnet/types';
import { Activity, Building2, Plus } from 'lucide-react';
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
import { formatRoleName } from '../navigation';
import ShieldCheckIcon from './icons/shield-check';
import UsersGroupIcon from './icons/users-group-icon';
import type { WorkspaceState } from './operations-shared';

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
  const [userPassword, setUserPassword] = useState('');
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
      setUserPassword('');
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
        <div
          role="status"
          aria-live="polite"
          className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-sm text-emerald-900"
        >
          {notice}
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

      <Tabs defaultValue="hospitals">
        <TabsList>
          <TabsTrigger value="hospitals">
            <Building2 className="h-3.5 w-3.5 mr-1.5" aria-hidden="true" />
            Hospitals &amp; Banks ({state.organizations.length})
          </TabsTrigger>
          {isAdmin && (
            <TabsTrigger value="team">
              <UsersGroupIcon size={15} className="mr-1.5" aria-hidden="true" />
              Team ({users.length})
            </TabsTrigger>
          )}
          <TabsTrigger value="health">
            <Activity className="h-3.5 w-3.5 mr-1.5" aria-hidden="true" />
            Account &amp; System Health
          </TabsTrigger>
        </TabsList>

        <TabsContent value="hospitals" className="space-y-4">
          {state.user.role === 'NETWORK_ADMIN' && (
            <div className="flex justify-end">
              <Dialog open={orgModalOpen} onOpenChange={setOrgModalOpen}>
                <DialogTrigger asChild>
                  <Button size="sm">
                    <Plus className="h-4 w-4" aria-hidden="true" />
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
                    <div className="space-y-1">
                      <label htmlFor="org-name" className="block text-xs font-medium text-muted-foreground">
                        Facility Name
                      </label>
                      <Input id="org-name" required value={orgName} onChange={(e) => setOrgName(e.target.value)} />
                    </div>
                    <div className="grid grid-cols-2 gap-3">
                      <div className="space-y-1">
                        <label htmlFor="org-type" className="block text-xs font-medium text-muted-foreground">
                          Type
                        </label>
                        <Select
                          id="org-type"
                          value={orgType}
                          onChange={(e) => setOrgType(e.target.value as OrganizationType)}
                        >
                          <option value="HOSPITAL">Hospital Blood Bank</option>
                          <option value="BLOOD_BANK">Standalone Blood Bank</option>
                        </Select>
                      </div>
                      <div className="space-y-1">
                        <label htmlFor="org-city" className="block text-xs font-medium text-muted-foreground">
                          City
                        </label>
                        <Input id="org-city" required value={orgCity} onChange={(e) => setOrgCity(e.target.value)} />
                      </div>
                    </div>
                    <div className="grid grid-cols-2 gap-3">
                      <div className="space-y-1">
                        <label htmlFor="org-state" className="block text-xs font-medium text-muted-foreground">
                          State
                        </label>
                        <Input id="org-state" required value={orgState} onChange={(e) => setOrgState(e.target.value)} />
                      </div>
                      <div className="space-y-1">
                        <label htmlFor="org-phone" className="block text-xs font-medium text-muted-foreground">
                          Contact Phone
                        </label>
                        <Input id="org-phone" required value={orgPhone} onChange={(e) => setOrgPhone(e.target.value)} />
                      </div>
                    </div>
                    <div className="space-y-1">
                      <label htmlFor="org-email" className="block text-xs font-medium text-muted-foreground">
                        Coordinator Email
                      </label>
                      <Input
                        id="org-email"
                        required
                        type="email"
                        value={orgEmail}
                        onChange={(e) => setOrgEmail(e.target.value)}
                      />
                    </div>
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
                    <Plus className="h-4 w-4" aria-hidden="true" />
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
                    <div className="space-y-1">
                      <label htmlFor="user-name" className="block text-xs font-medium text-muted-foreground">
                        Full Name
                      </label>
                      <Input
                        id="user-name"
                        required
                        value={userFullName}
                        onChange={(e) => setUserFullName(e.target.value)}
                      />
                    </div>
                    <div className="space-y-1">
                      <label htmlFor="user-email" className="block text-xs font-medium text-muted-foreground">
                        Work Email
                      </label>
                      <Input
                        id="user-email"
                        required
                        type="email"
                        value={userEmail}
                        onChange={(e) => setUserEmail(e.target.value)}
                      />
                    </div>
                    <div className="grid grid-cols-2 gap-3">
                      <div className="space-y-1">
                        <label htmlFor="user-role" className="block text-xs font-medium text-muted-foreground">
                          Role
                        </label>
                        <Select
                          id="user-role"
                          value={userRole}
                          onChange={(e) => setUserRole(e.target.value as UserRole)}
                        >
                          <option value="MEDICAL_COORDINATOR">Medical Coordinator</option>
                          <option value="INVENTORY_OPERATOR">Blood Bank Operator</option>
                          <option value="ORGANIZATION_ADMIN">Facility Administrator</option>
                          <option value="NETWORK_ADMIN">Network Administrator</option>
                        </Select>
                      </div>
                      <div className="space-y-1">
                        <label htmlFor="user-facility" className="block text-xs font-medium text-muted-foreground">
                          Facility
                        </label>
                        <Select
                          id="user-facility"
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
                      </div>
                    </div>
                    <div className="space-y-1">
                      <label htmlFor="user-password" className="block text-xs font-medium text-muted-foreground">
                        Initial Password
                      </label>
                      <Input
                        id="user-password"
                        required
                        minLength={8}
                        type="password"
                        placeholder="Minimum 8 characters"
                        value={userPassword}
                        onChange={(e) => setUserPassword(e.target.value)}
                      />
                    </div>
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
                <ShieldCheckIcon size={17} className="text-primary" aria-hidden="true" />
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
export default AdminWorkspace;
