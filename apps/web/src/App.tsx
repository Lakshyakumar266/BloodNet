import { BloodNetApiClient } from '@bloodnet/api-client';
import type {
  AlertDto,
  AuditLogDto,
  UserSummaryDto,
  WorkerHealthDto,
} from '@bloodnet/contracts';
import { Menu, X } from 'lucide-react';
import { AnimatePresence, MotionConfig, motion } from 'motion/react';
import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import FilledBellIcon from './components/icons/filled-bell-icon';
import RefreshIcon from './components/icons/refresh-icon';
import SparklesIcon from './components/icons/sparkles-icon';
import Volume2Icon from './components/icons/volume-2-icon';
import VolumeXIcon from './components/icons/volume-x-icon';
import { LoginView } from './components/LoginView';
import type { WorkspaceState } from './components/operations-shared';
import { playAlertPing } from './lib/alert-ping';
import { formatRoleName, NAVIGATION_ITEMS, type NavSectionId } from './navigation';

const AiAssistantChat = lazy(() => import('./components/AiAssistantChat').then((m) => ({ default: m.AiAssistantChat })));
const OverviewWorkspace = lazy(() => import('./components/OverviewWorkspace'));
const StockAndUsageWorkspace = lazy(() => import('./components/StockAndUsageWorkspace'));
const CoordinationWorkspace = lazy(() => import('./components/CoordinationWorkspace'));
const MapAndForecastsWorkspace = lazy(() => import('./components/MapAndForecastsWorkspace'));
const AlertsWorkspace = lazy(() => import('./components/AlertsWorkspace'));
const AdminWorkspace = lazy(() => import('./components/AdminWorkspace'));

const API_BASE_URL =
  import.meta.env.VITE_API_BASE_URL ??
  (import.meta.env.PROD && typeof window !== 'undefined'
    ? window.location.origin
    : 'http://localhost:4000');
const TOKEN_STORAGE_KEY = 'bloodnet_jwt_token';

interface AlertToast {
  id: string;
  title: string;
  severity: 'CRITICAL' | 'HIGH' | 'MEDIUM' | 'LOW' | 'INFO';
  message: string;
}

export function App() {
  const [activeNav, setActiveNav] = useState<NavSectionId>('overview');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [token, setToken] = useState<string | null>(() =>
    typeof window !== 'undefined' ? window.localStorage.getItem(TOKEN_STORAGE_KEY) : null
  );
  const [serviceHealthy, setServiceHealthy] = useState<boolean>(false);
  const [liveConnected, setLiveConnected] = useState<boolean>(false);
  const [loading, setLoading] = useState<boolean>(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [chatDrawerOpen, setChatDrawerOpen] = useState<boolean>(false);
  const [soundEnabled, setSoundEnabled] = useState<boolean>(true);
  const [alertToast, setAlertToast] = useState<AlertToast | null>(null);

  const [state, setState] = useState<WorkspaceState | null>(null);
  const [alerts, setAlerts] = useState<AlertDto[]>([]);
  const [users, setUsers] = useState<UserSummaryDto[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLogDto[]>([]);
  const [workerHealth, setWorkerHealth] = useState<WorkerHealthDto | null>(null);

  const seenAlertIdsRef = useRef<Set<string> | null>(null);
  const soundEnabledRef = useRef<boolean>(soundEnabled);
  soundEnabledRef.current = soundEnabled;

  const client = useMemo(
    () =>
      new BloodNetApiClient({
        baseUrl: API_BASE_URL,
        getToken: () => token,
      }),
    [token]
  );

  useEffect(() => {
    client
      .getHealth()
      .then((res) => setServiceHealthy(res.status === 'ok'))
      .catch(() => setServiceHealthy(false));
  }, [client]);

  const triggerAlertNotification = useCallback((toast: AlertToast) => {
    setAlertToast(toast);
    if (soundEnabledRef.current) {
      playAlertPing(toast.severity);
    }
  }, []);

  useEffect(() => {
    if (!alertToast) return;
    const timer = setTimeout(() => setAlertToast(null), 8000);
    return () => clearTimeout(timer);
  }, [alertToast]);

  const loadWorkspace = useCallback(async () => {
    if (!token) {
      setState(null);
      seenAlertIdsRef.current = null;
      return;
    }

    setLoading(true);
    setLoadError(null);
    try {
      const user = await client.getCurrentUser();
      const [
        summary,
        orgsRes,
        unitsRes,
        movementsRes,
        consumptionRes,
        requestsRes,
        recsRes,
        predsRes,
        risksRes,
        alertsRes,
        wHealth,
      ] = await Promise.all([
        client.getDashboardSummary(),
        client.listOrganizations(),
        client.listBloodUnits(),
        client.listMovements(),
        client.listConsumption(),
        client.listRequests(),
        client.listRecommendations(),
        client.listPredictions(),
        client.listShortageRisks(),
        client.listAlerts(),
        client.getWorkerHealth(),
      ]);

      setState({
        user,
        summary,
        organizations: orgsRes.items,
        units: unitsRes.items,
        movements: movementsRes.items,
        consumption: consumptionRes.items,
        requests: requestsRes.items,
        recommendations: recsRes.items,
        predictions: predsRes.items,
        risks: risksRes.items,
      });

      const incomingAlerts = alertsRes.items;
      setAlerts(incomingAlerts);
      setWorkerHealth(wHealth);

      const unresolved = incomingAlerts.filter((a) => !a.isResolved);
      if (seenAlertIdsRef.current === null) {
        seenAlertIdsRef.current = new Set(incomingAlerts.map((a) => a.id));
      } else {
        const newlyAdded = unresolved.find((a) => !seenAlertIdsRef.current?.has(a.id));
        for (const item of incomingAlerts) {
          seenAlertIdsRef.current.add(item.id);
        }
        if (newlyAdded) {
          triggerAlertNotification({
            id: newlyAdded.id,
            title: newlyAdded.title,
            severity: newlyAdded.severity,
            message: newlyAdded.message,
          });
        }
      }

      if (user.role === 'NETWORK_ADMIN' || user.role === 'ORGANIZATION_ADMIN') {
        const [usersRes, auditsRes] = await Promise.all([
          client.listUsers(),
          client.listAuditLogs(),
        ]);
        setUsers(usersRes.items);
        setAuditLogs(auditsRes.items);
      } else {
        setUsers([]);
        setAuditLogs([]);
      }
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : 'Unable to load workspace');
      if (err instanceof Error && err.message.toLowerCase().includes('token')) {
        window.localStorage.removeItem(TOKEN_STORAGE_KEY);
        setToken(null);
      }
    } finally {
      setLoading(false);
    }
  }, [client, token, triggerAlertNotification]);

  useEffect(() => {
    void loadWorkspace();
  }, [loadWorkspace]);

  useEffect(() => {
    if (!token) return;
    const wsUrl = API_BASE_URL.replace(/^http/, 'ws') + '/ws';
    const ws = new WebSocket(wsUrl);
    ws.onopen = () => setLiveConnected(true);
    ws.onclose = () => setLiveConnected(false);
    ws.onmessage = (evt) => {
      try {
        const msg = JSON.parse(String(evt.data)) as {
          type?: string;
          payload?: { title?: string; severity?: 'CRITICAL' | 'HIGH' | 'MEDIUM' | 'LOW' | 'INFO'; organizationName?: string };
        };
        if (msg.type === 'alert.created') {
          triggerAlertNotification({
            id: `ws-${Date.now()}`,
            title: msg.payload?.title ?? 'New BloodNet Alert',
            severity: msg.payload?.severity ?? 'HIGH',
            message: msg.payload?.organizationName
              ? `Flagged for ${msg.payload.organizationName}`
              : 'Live operational alert received.',
          });
        }
        if (msg.type && msg.type !== 'connected') {
          void loadWorkspace();
        }
      } catch {
        // ignore malformed frames
      }
    };
    return () => ws.close();
  }, [token, loadWorkspace, triggerAlertNotification]);

  async function handleLogin(email: string, password: string) {
    const auth = await client.login(email, password);
    window.localStorage.setItem(TOKEN_STORAGE_KEY, auth.accessToken);
    setToken(auth.accessToken);
  }

  async function handleLogout() {
    try {
      await client.logout();
    } catch {
      // ignore logout audit failure on expired session
    }
    window.localStorage.removeItem(TOKEN_STORAGE_KEY);
    setToken(null);
    setState(null);
    seenAlertIdsRef.current = null;
  }

  useEffect(() => {
    if (!mobileMenuOpen && !chatDrawerOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setMobileMenuOpen(false);
        setChatDrawerOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [mobileMenuOpen, chatDrawerOpen]);

  function handleSelectNav(id: NavSectionId) {
    setActiveNav(id);
    setMobileMenuOpen(false);
    if (typeof window !== 'undefined') {
      window.scrollTo({ top: 0, behavior: 'auto' });
    }
  }

  if (!token || !state) {
    return (
      <MotionConfig reducedMotion="user">
        <LoginView onLogin={handleLogin} serviceHealthy={serviceHealthy} />
      </MotionConfig>
    );
  }

  const currentSection =
    NAVIGATION_ITEMS.find((item) => item.id === activeNav) ?? NAVIGATION_ITEMS[0];
  const unreadAlerts = alerts.filter((a) => !a.isRead && !a.isResolved).length;
  const isAssistantView = activeNav === 'assistant';

  function renderNavList(layoutScope: string) {
    return (
      <nav className="p-3 space-y-1 flex-1 overflow-y-auto" aria-label="Primary navigation">
        {NAVIGATION_ITEMS.map((item) => {
          const Icon = item.icon;
          const active = item.id === activeNav;
          return (
            <button
              key={item.id}
              type="button"
              aria-current={active ? 'page' : undefined}
              onClick={() => handleSelectNav(item.id)}
              className={`relative w-full flex items-center justify-between gap-2.5 rounded-lg px-3 py-2.5 text-left text-sm font-medium transition-colors cursor-pointer ${active
                ? 'text-primary-foreground'
                : 'text-sidebar-foreground/80 hover:bg-card/80 hover:text-foreground'
                }`}
            >
              {active && (
                <motion.span
                  layoutId={layoutScope}
                  transition={{ type: 'spring', stiffness: 420, damping: 34 }}
                  className="absolute inset-0 rounded-lg bg-primary shadow-xs"
                />
              )}
              <span className="relative z-10 flex items-center gap-3 truncate">
                <Icon size={17} strokeWidth={2} className="shrink-0" />
                <span className="truncate">{item.label}</span>
              </span>
              {item.id === 'alerts' && unreadAlerts > 0 && (
                <Badge
                  variant={active ? 'outline' : 'critical'}
                  className={`relative z-10 tabular-nums ${active ? 'border-white/35 bg-white/15 text-white' : ''
                    }`}
                >
                  {unreadAlerts}
                </Badge>
              )}
            </button>
          );
        })}
      </nav>
    );
  }

  return (
    <MotionConfig reducedMotion="user">
      <div className="min-h-screen bg-background text-foreground flex flex-col lg:flex-row">
        <a
          href="#main-content"
          className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:rounded-lg focus:bg-primary focus:px-3 focus:py-2 focus:text-xs focus:font-semibold focus:text-primary-foreground"
        >
          Skip to main content
        </a>
        {/* Desktop Mineral Porcelain Navigation Rail */}
        <aside className="hidden lg:flex lg:w-64 lg:flex-col shrink-0 bg-sidebar text-sidebar-foreground border-r border-border sticky top-0 h-screen">
          <div className="px-5 py-4 border-b border-border flex items-center gap-3">
            <img
              src="/bloodnet-logo.png"
              alt="BloodNet mark"
              width={32}
              height={32}
              className="h-8 w-8 shrink-0 object-contain"
            />
            <div className="min-w-0">
              <h1 className="font-brand text-lg font-bold text-foreground leading-none truncate">
                BloodNet
              </h1>
              <p className="text-[11px] text-muted-foreground mt-1 truncate">
                Blood Coordination
              </p>
            </div>
          </div>

          {renderNavList('desktopNavPill')}

          <div className="p-4 border-t border-border space-y-3 text-xs bg-background/50">
            <div>
              <div className="font-semibold text-foreground truncate">{state.user.fullName}</div>
              <div className="text-muted-foreground mt-0.5">{formatRoleName(state.user.role)}</div>
            </div>
            <Button
              variant="outline"
              size="sm"
              className="w-full"
              onClick={() => void handleLogout()}
            >
              Sign out
            </Button>
          </div>
        </aside>

        {/* Mobile Top Bar & Slide-Over Drawer */}
        <div className="lg:hidden sticky top-0 z-30 bg-card text-foreground px-4 py-3 flex items-center justify-between border-b border-border">
          <div className="flex items-center gap-2.5">
            <img
              src="/bloodnet-logo.png"
              alt="BloodNet mark"
              width={28}
              height={28}
              className="h-7 w-7 shrink-0 object-contain"
            />
            <span className="font-brand text-base font-bold text-foreground leading-none">
              BloodNet
            </span>
          </div>
          <div className="flex items-center gap-2">
            {unreadAlerts > 0 && (
              <button
                type="button"
                onClick={() => handleSelectNav('alerts')}
                className="rounded-full bg-destructive px-2.5 py-0.5 text-xs font-semibold text-destructive-foreground tabular-nums"
              >
                {unreadAlerts} alerts
              </button>
            )}
            <Button
              variant="ghost"
              size="icon"
              aria-label="Open navigation menu"
              aria-expanded={mobileMenuOpen}
              onClick={() => setMobileMenuOpen(true)}
            >
              <Menu className="h-5 w-5" />
            </Button>
          </div>
        </div>

        <AnimatePresence>
          {mobileMenuOpen && (
            <div
              className="fixed inset-0 z-50 lg:hidden flex"
              role="dialog"
              aria-modal="true"
              aria-label="Mobile navigation"
            >
              <motion.button
                type="button"
                aria-label="Close navigation backdrop"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.16 }}
                className="fixed inset-0 bg-foreground/35"
                onClick={() => setMobileMenuOpen(false)}
              />
              <motion.div
                initial={{ x: '-100%' }}
                animate={{ x: 0 }}
                exit={{ x: '-100%' }}
                transition={{ duration: 0.22, ease: 'easeOut' }}
                className="relative z-10 w-72 max-w-[82vw] h-full bg-sidebar text-sidebar-foreground border-r border-border flex flex-col shadow-xl"
              >
                <div className="px-5 py-4 border-b border-border flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5">
                    <img
                      src="/bloodnet-logo.png"
                      alt="BloodNet mark"
                      width={28}
                      height={28}
                      className="h-7 w-7 shrink-0 object-contain"
                    />
                    <div className="min-w-0">
                      <div className="font-brand text-base font-bold text-foreground leading-none">
                        BloodNet
                      </div>
                      <div className="text-xs text-muted-foreground mt-1 truncate max-w-[140px]">
                        {state.user.fullName}
                      </div>
                    </div>
                  </div>
                  <button
                    type="button"
                    aria-label="Close navigation menu"
                    onClick={() => setMobileMenuOpen(false)}
                    className="rounded-lg p-1.5 text-muted-foreground hover:bg-card hover:text-foreground cursor-pointer"
                  >
                    <X className="h-5 w-5" />
                  </button>
                </div>
                {renderNavList('mobileNavPill')}
                <div className="p-4 border-t border-border">
                  <Button
                    variant="outline"
                    size="sm"
                    className="w-full"
                    onClick={() => void handleLogout()}
                  >
                    Sign out
                  </Button>
                </div>
              </motion.div>
            </div>
          )}
        </AnimatePresence>

        {/* Real-Time Alert Ping Toast */}
        <AnimatePresence>
          {alertToast && (
            <motion.div
              role="status"
              initial={{ opacity: 0, y: -12, scale: 0.98 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -8, scale: 0.98 }}
              transition={{ duration: 0.18, ease: 'easeOut' }}
              className="fixed top-4 right-4 z-50 w-[calc(100vw-2rem)] max-w-sm rounded-xl border border-red-200 bg-card p-4 shadow-xl space-y-2"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-2">
                  <FilledBellIcon size={16} className="text-destructive shrink-0" />
                  <Badge
                    variant={
                      alertToast.severity === 'CRITICAL'
                        ? 'critical'
                        : alertToast.severity === 'HIGH' || alertToast.severity === 'MEDIUM'
                          ? 'high'
                          : 'secondary'
                    }
                  >
                    {alertToast.severity}
                  </Badge>
                </div>
                <button
                  type="button"
                  aria-label="Dismiss notification"
                  onClick={() => setAlertToast(null)}
                  className="rounded-md p-1 text-muted-foreground hover:bg-secondary cursor-pointer"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
              <div className="text-sm font-semibold text-foreground">{alertToast.title}</div>
              <p className="text-xs text-muted-foreground">{alertToast.message}</p>
              <div className="pt-1 flex justify-end">
                <Button
                  size="sm"
                  onClick={() => {
                    setAlertToast(null);
                    handleSelectNav('alerts');
                  }}
                >
                  Open Alerts
                </Button>
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Main Content Area */}
        {isAssistantView ? (
          <main
            id="main-content"
            tabIndex={-1}
            className="flex-1 min-w-0 h-[calc(100vh-3.5rem)] lg:h-screen flex flex-col overflow-hidden focus:outline-none"
          >
            <header className="shrink-0 px-4 sm:px-8 py-3 border-b border-border bg-card flex items-center justify-between gap-3">
              <h2 className="text-lg font-semibold tracking-tight text-foreground">
                BloodNet AI
              </h2>
              <div className="flex flex-wrap items-center gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  aria-pressed={soundEnabled}
                  onClick={() => {
                    const next = !soundEnabled;
                    setSoundEnabled(next);
                    if (next) playAlertPing('HIGH');
                  }}
                  title={soundEnabled ? 'Mute alert ping sound' : 'Enable alert ping sound'}
                >
                  {soundEnabled ? (
                    <Volume2Icon size={15} className="text-primary" aria-hidden="true" />
                  ) : (
                    <VolumeXIcon size={15} aria-hidden="true" />
                  )}
                  <span className="hidden sm:inline">
                    {soundEnabled ? 'Alert ping on' : 'Muted'}
                  </span>
                </Button>
                <span className="inline-flex items-center gap-1.5 rounded-full border border-border bg-background px-3 py-1 text-xs text-muted-foreground">
                  <span
                    className={`h-2 w-2 rounded-full ${liveConnected ? 'bg-emerald-600' : 'bg-slate-400'
                      }`}
                  />
                  {liveConnected ? 'Live' : 'Synced'}
                </span>
              </div>
            </header>

            <Suspense fallback={<div className="p-6 text-sm text-muted-foreground">Loading BloodNet AI…</div>}>
              <AiAssistantChat client={client} onWorkspaceMutated={loadWorkspace} />
            </Suspense>
          </main>
        ) : (
          <main
            id="main-content"
            tabIndex={-1}
            className="flex-1 min-w-0 px-4 sm:px-6 lg:px-8 py-6 space-y-6 max-w-7xl mx-auto w-full pb-24 focus:outline-none"
          >
            <header className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 border-b border-border pb-4">
              <div>
                <h2 className="text-2xl font-bold tracking-tight text-foreground">
                  {currentSection?.label ?? 'Overview'}
                </h2>
                <p className="text-sm text-muted-foreground mt-0.5">
                  {currentSection?.description}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  aria-pressed={soundEnabled}
                  onClick={() => {
                    const next = !soundEnabled;
                    setSoundEnabled(next);
                    if (next) playAlertPing('HIGH');
                  }}
                  title={soundEnabled ? 'Mute alert ping sound' : 'Enable alert ping sound'}
                >
                  {soundEnabled ? (
                    <Volume2Icon size={15} className="text-primary" aria-hidden="true" />
                  ) : (
                    <VolumeXIcon size={15} aria-hidden="true" />
                  )}
                  <span className="hidden sm:inline">
                    {soundEnabled ? 'Alert ping on' : 'Muted'}
                  </span>
                </Button>
                <span className="inline-flex items-center gap-1.5 rounded-full border border-border bg-card px-3 py-1 text-xs text-muted-foreground">
                  <span
                    className={`h-2 w-2 rounded-full ${liveConnected ? 'bg-emerald-600' : 'bg-slate-400'
                      }`}
                  />
                  {liveConnected ? 'Live' : 'Synced'}
                </span>
                <Button variant="outline" size="sm" disabled={loading} onClick={() => void loadWorkspace()}>
                  <RefreshIcon size={14} className={loading ? 'animate-spin' : ''} aria-hidden="true" />
                  <span>{loading ? 'Updating...' : 'Refresh'}</span>
                </Button>
              </div>
            </header>

            {loadError && (
              <div role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-900">
                {loadError}
              </div>
            )}

            <motion.div
              key={activeNav}
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.18, ease: 'easeOut' }}
            >
              <Suspense fallback={<div className="p-6 text-sm text-muted-foreground">Loading workspace…</div>}>
                {activeNav === 'overview' && (
                  <OverviewWorkspace
                    state={state}
                    client={client}
                    onRefresh={loadWorkspace}
                    onNavigate={handleSelectNav}
                  />
                )}
                {activeNav === 'stock' && (
                  <StockAndUsageWorkspace state={state} client={client} onRefresh={loadWorkspace} />
                )}
                {activeNav === 'coordination' && (
                  <CoordinationWorkspace state={state} client={client} onRefresh={loadWorkspace} />
                )}
                {activeNav === 'insights' && (
                  <MapAndForecastsWorkspace state={state} client={client} onRefresh={loadWorkspace} />
                )}
                {activeNav === 'alerts' && (
                  <AlertsWorkspace
                    alerts={alerts}
                    organizations={state.organizations}
                    client={client}
                    onRefresh={loadWorkspace}
                  />
                )}
                {activeNav === 'admin' && (
                  <AdminWorkspace
                    state={state}
                    users={users}
                    auditLogs={auditLogs}
                    workerHealth={workerHealth}
                    client={client}
                    onRefresh={loadWorkspace}
                  />
                )}
              </Suspense>
            </motion.div>
          </main>
        )}

        {/* Compact Floating Copilot Trigger */}
        {!isAssistantView && (
          <div className="fixed bottom-4 right-4 sm:bottom-5 sm:right-5 z-40">
            <AnimatePresence mode="wait">
              {chatDrawerOpen ? (
                <motion.div
                  key="copilot-drawer"
                  role="dialog"
                  aria-label="Quick AI Copilot"
                  initial={{ opacity: 0, y: 12, scale: 0.97 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, y: 10, scale: 0.97 }}
                  transition={{ duration: 0.18, ease: 'easeOut' }}
                  className="w-[calc(100vw-2rem)] sm:w-[440px] h-[min(560px,calc(100vh-2rem))] shadow-2xl rounded-2xl"
                >
                  <Suspense fallback={<div className="p-6 text-sm text-muted-foreground">Loading BloodNet AI…</div>}>
                    <AiAssistantChat
                      client={client}
                      compact
                      onClose={() => setChatDrawerOpen(false)}
                      onWorkspaceMutated={loadWorkspace}
                    />
                  </Suspense>
                </motion.div>
              ) : (
                <motion.div
                  key="copilot-pill"
                  initial={{ opacity: 0, scale: 0.95 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={{ opacity: 0, scale: 0.95 }}
                  transition={{ duration: 0.15 }}
                >
                  <Button
                    size="lg"
                    aria-expanded={chatDrawerOpen}
                    onClick={() => setChatDrawerOpen(true)}
                    className="rounded-full shadow-lg px-5"
                  >
                    <SparklesIcon size={17} aria-hidden="true" />
                    <span>Ask AI</span>
                  </Button>
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        )}
      </div>
    </MotionConfig>
  );
}
