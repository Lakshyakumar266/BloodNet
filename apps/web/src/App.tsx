import { BloodNetApiClient } from '@bloodnet/api-client';
import { Button, Panel, RiskBadge } from '@bloodnet/ui';
import { useEffect, useMemo, useState } from 'react';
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
import {
  NAVIGATION_ITEMS,
  type NavSectionId,
  SIMULATED_FORECAST_SERIES,
  SIMULATED_RISK_ROWS,
} from './navigation';

const API_BASE_URL =
  import.meta.env.VITE_API_BASE_URL ?? 'http://localhost:4000';

export function App() {
  const [activeNav, setActiveNav] = useState<NavSectionId>('dashboard');
  const [apiStatus, setApiStatus] = useState<string>('checking');

  const client = useMemo(
    () => new BloodNetApiClient({ baseUrl: API_BASE_URL }),
    []
  );

  useEffect(() => {
    let mounted = true;
    client
      .getHealth()
      .then((res) => {
        if (mounted) {
          setApiStatus(`${res.status} (MongoDB: ${res.dependencies.mongodb})`);
        }
      })
      .catch(() => {
        if (mounted) {
          setApiStatus('offline (previewing simulated baseline)');
        }
      });

    return () => {
      mounted = false;
    };
  }, [client]);

  const currentSection =
    NAVIGATION_ITEMS.find((item) => item.id === activeNav) ?? NAVIGATION_ITEMS[0];

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex flex-col md:flex-row">
      <aside className="w-full md:w-64 shrink-0 border-b md:border-b-0 md:border-r border-slate-200 bg-white">
        <div className="px-5 py-4 border-b border-slate-200">
          <div className="flex items-center gap-2">
            <span className="inline-flex h-8 w-8 items-center justify-center rounded-md bg-rose-700 text-sm font-bold text-white">
              BN
            </span>
            <div>
              <h1 className="text-base font-semibold tracking-tight text-slate-900">
                BloodNet
              </h1>
              <p className="text-xs text-slate-500">Inventory &amp; Shortage Network</p>
            </div>
          </div>
        </div>

        <nav className="p-3 grid grid-cols-2 sm:grid-cols-3 md:grid-cols-1 gap-1" aria-label="Primary navigation">
          {NAVIGATION_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = item.id === activeNav;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveNav(item.id)}
                className={`flex items-center gap-2.5 rounded-md px-3 py-2 text-left text-sm font-medium transition-colors ${
                  active
                    ? 'bg-rose-50 text-rose-800 border border-rose-200'
                    : 'text-slate-700 hover:bg-slate-100 border border-transparent'
                }`}
              >
                <Icon className="h-4 w-4 shrink-0" />
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}
        </nav>
      </aside>

      <main className="flex-1 p-6 space-y-6 max-w-6xl">
        <header className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 border-b border-slate-200 pb-4">
          <div>
            <h2 className="text-xl font-semibold text-slate-900">
              {currentSection?.label ?? 'Dashboard'}
            </h2>
            <p className="text-sm text-slate-600">
              Operational visibility only — clinical crossmatching and transfusion authorization remain outside BloodNet.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <span className="rounded-md border border-amber-300 bg-amber-50 px-2.5 py-1 text-xs font-medium text-amber-900">
              Simulated Demo Records Labelled
            </span>
            <span className="rounded-md border border-slate-200 bg-white px-2.5 py-1 text-xs text-slate-700">
              API: {apiStatus}
            </span>
          </div>
        </header>

        <section className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <Panel>
            <p className="text-xs font-medium text-slate-500">Participating Organizations</p>
            <p className="mt-1 text-2xl font-semibold text-slate-900">3 (Simulated)</p>
            <p className="mt-1 text-xs text-slate-600">Hospitals &amp; Regional Blood Banks</p>
          </Panel>
          <Panel>
            <p className="text-xs font-medium text-slate-500">Active Shortage Risks</p>
            <p className="mt-1 text-2xl font-semibold text-rose-700">2 Alerts</p>
            <p className="mt-1 text-xs text-slate-600">1 Critical (O- RBC), 1 High</p>
          </Panel>
          <Panel>
            <p className="text-xs font-medium text-slate-500">Forecasting Engine</p>
            <p className="mt-1 text-2xl font-semibold text-slate-900">72h Horizon</p>
            <p className="mt-1 text-xs text-slate-600">Deterministic numerical baseline</p>
          </Panel>
        </section>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <Panel className="space-y-3">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-sm font-semibold text-slate-900">
                  Actual Consumption vs. Predicted Demand (Units)
                </h3>
                <p className="text-xs text-slate-500">
                  Solid line: actual historical units • Dashed line: simulated illustrative forecast
                </p>
              </div>
              <Button variant="outline" size="sm" onClick={() => setActiveNav('predictions')}>
                Inspect Forecasts
              </Button>
            </div>
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={SIMULATED_FORECAST_SERIES}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                  <XAxis dataKey="day" tick={{ fontSize: 12 }} />
                  <YAxis tick={{ fontSize: 12 }} />
                  <Tooltip />
                  <Legend />
                  <Line
                    type="monotone"
                    dataKey="actual"
                    name="Actual Units"
                    stroke="#0f172a"
                    strokeWidth={2}
                    connectNulls={false}
                  />
                  <Line
                    type="monotone"
                    dataKey="predicted"
                    name="Predicted Units (Simulated)"
                    stroke="#be123c"
                    strokeWidth={2}
                    strokeDasharray="6 4"
                    connectNulls={false}
                  />
                </LineChart>
              </ResponsiveContainer>
            </div>
          </Panel>

          <Panel className="space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-slate-900">
                Shortage Risk Snapshot (Simulated)
              </h3>
              <Button variant="primary" size="sm" onClick={() => setActiveNav('coordination')}>
                Review Matches
              </Button>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b border-slate-200 text-xs text-slate-500">
                    <th className="py-2 pr-3 font-medium">Organization</th>
                    <th className="py-2 pr-3 font-medium">Type</th>
                    <th className="py-2 pr-3 font-medium">Supply / 72h</th>
                    <th className="py-2 font-medium">Risk</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {SIMULATED_RISK_ROWS.map((row) => (
                    <tr key={row.id}>
                      <td className="py-2.5 pr-3 font-medium text-slate-800">
                        {row.organizationName}
                      </td>
                      <td className="py-2.5 pr-3 text-slate-600">
                        {row.bloodGroup} {row.component}
                      </td>
                      <td className="py-2.5 pr-3 text-slate-700">
                        {row.eligibleUnits} / {row.projectedDemand72h} u
                      </td>
                      <td className="py-2.5">
                        <RiskBadge level={row.riskLevel} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Panel>
        </div>
      </main>
    </div>
  );
}
