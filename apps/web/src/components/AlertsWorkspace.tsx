import type { BloodNetApiClient } from '@bloodnet/api-client';
import type { AlertDto, OrganizationDto } from '@bloodnet/contracts';
import { CheckCircle2 } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';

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
      <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Alert filter">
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
            aria-pressed={filter === key}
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
            <CheckCircle2 className="h-6 w-6 text-emerald-600" aria-hidden="true" />
            <span>No alerts in this view right now.</span>
          </CardContent>
        </Card>
      ) : (
        <ul className="space-y-3" aria-label="Network alerts">
          {visibleAlerts.map((alert) => (
            <li key={alert.id}>
              <Card className={alert.isResolved ? 'opacity-70' : ''}>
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
                        <span
                          className="h-2 w-2 rounded-full bg-primary"
                          title="Unread alert"
                          aria-label="Unread alert"
                        />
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
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
export default AlertsWorkspace;
