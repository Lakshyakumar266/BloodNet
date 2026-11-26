import type { BloodNetApiClient } from '@bloodnet/api-client';
import {
  BLOOD_COMPONENTS,
  BLOOD_GROUPS,
  type BloodComponent,
  type BloodGroup,
} from '@bloodnet/types';
import { Plus } from 'lucide-react';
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
import { formatComponentName } from '../navigation';
import {
  formatTransferLabel,
  priorityBadgeVariant,
  type RequestPriority,
  transferBadgeVariant,
  type WorkspaceState,
} from './operations-shared';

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
              <Plus className="h-4 w-4" aria-hidden="true" />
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
              <div className="space-y-1">
                <label htmlFor="req-org" className="block text-xs font-medium text-muted-foreground">
                  Requesting Hospital
                </label>
                <Select id="req-org" value={reqOrgId} onChange={(e) => setReqOrgId(e.target.value)}>
                  {state.organizations.map((org) => (
                    <option key={org.id} value={org.id}>
                      {org.name}
                    </option>
                  ))}
                </Select>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label htmlFor="req-group" className="block text-xs font-medium text-muted-foreground">
                    Blood Group
                  </label>
                  <Select
                    id="req-group"
                    value={bloodGroup}
                    onChange={(e) => setBloodGroup(e.target.value as BloodGroup)}
                  >
                    {BLOOD_GROUPS.map((g) => (
                      <option key={g} value={g}>
                        {g}
                      </option>
                    ))}
                  </Select>
                </div>
                <div className="space-y-1">
                  <label htmlFor="req-component" className="block text-xs font-medium text-muted-foreground">
                    Component
                  </label>
                  <Select
                    id="req-component"
                    value={component}
                    onChange={(e) => setComponent(e.target.value as BloodComponent)}
                  >
                    {BLOOD_COMPONENTS.map((c) => (
                      <option key={c} value={c}>
                        {formatComponentName(c)}
                      </option>
                    ))}
                  </Select>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label htmlFor="req-qty" className="block text-xs font-medium text-muted-foreground">
                    Quantity (Units)
                  </label>
                  <Input
                    id="req-qty"
                    type="number"
                    min={1}
                    max={50}
                    value={quantityUnits}
                    onChange={(e) => setQuantityUnits(Number(e.target.value))}
                  />
                </div>
                <div className="space-y-1">
                  <label htmlFor="req-priority" className="block text-xs font-medium text-muted-foreground">
                    Urgency
                  </label>
                  <Select
                    id="req-priority"
                    value={priority}
                    onChange={(e) => setPriority(e.target.value as RequestPriority)}
                  >
                    <option value="EMERGENCY">Emergency (Immediate)</option>
                    <option value="URGENT">Urgent (Within 12h)</option>
                    <option value="ROUTINE">Routine</option>
                  </Select>
                </div>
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

      <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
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
export default CoordinationWorkspace;
