import { motion } from 'motion/react';
import { useState, type FormEvent } from 'react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import ScanHeartIcon from './icons/scan-heart-icon';
import ShieldCheckIcon from './icons/shield-check';
import UsersGroupIcon from './icons/users-group-icon';

interface TeamMemberAccount {
  label: string;
  roleLabel: string;
  email: string;
  facility: string;
}

const TEAM_ACCOUNTS: readonly TeamMemberAccount[] = [
  {
    label: 'Dr. Kavita Deshmukh',
    roleLabel: 'Network Admin',
    email: 'admin@bloodnet.example',
    facility: 'All 18 Participating Centres',
  },
  {
    label: 'Dr. Arjun Mehta',
    roleLabel: 'Medical Coordinator',
    email: 'coordinator@safdarjung.example',
    facility: 'Safdarjung Hospital, New Delhi',
  },
  {
    label: 'Priya Nair',
    roleLabel: 'Blood Bank Operator',
    email: 'operator@aiims.example',
    facility: 'AIIMS Regional Blood Centre',
  },
  {
    label: 'Dr. Rohan Kulkarni',
    roleLabel: 'Facility Admin',
    email: 'admin@kem.example',
    facility: 'KEM Hospital, Mumbai',
  },
];

const DEMO_ACCESS_PASSWORD = import.meta.env.VITE_DEMO_PASSWORD ?? '';

export function LoginView({
  onLogin,
  serviceHealthy,
}: {
  onLogin: (email: string, password: string) => Promise<void>;
  serviceHealthy: boolean;
}) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      await onLogin(email, password);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to sign in');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleQuickSelect(accountEmail: string) {
    setEmail(accountEmail);
    setError(null);
    if (!DEMO_ACCESS_PASSWORD) {
      document.getElementById('login-password')?.focus();
      return;
    }
    setPassword(DEMO_ACCESS_PASSWORD);
    setSubmitting(true);
    try {
      await onLogin(accountEmail, DEMO_ACCESS_PASSWORD);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to sign in');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="min-h-screen bg-background flex items-center justify-center p-4 sm:p-8">
      <motion.div
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.24, ease: 'easeOut' }}
        className="w-full max-w-5xl grid grid-cols-1 lg:grid-cols-12 gap-8 items-center"
      >
        <div className="lg:col-span-5 space-y-6">
          <div className="flex items-center gap-3.5">
            <img
              src="/bloodnet-logo.png"
              alt="BloodNet mark"
              width={44}
              height={44}
              className="h-11 w-11 shrink-0 object-contain"
            />
            <div>
              <h1 className="font-brand text-3xl font-bold text-foreground leading-none">
                BloodNet
              </h1>
              <p className="text-xs font-medium text-muted-foreground mt-1">
                Hospital Blood Coordination Network
              </p>
            </div>
          </div>

          <p className="text-sm leading-relaxed text-muted-foreground">
            Track component stock across hospitals and regional blood banks, spot shortages days ahead, and coordinate safe inter-facility transfers in minutes.
          </p>

          <div className="space-y-3 border-t border-border pt-4">
            <div className="flex items-start gap-3">
              <ScanHeartIcon size={18} className="text-primary mt-0.5 shrink-0" />
              <div className="text-xs text-muted-foreground leading-relaxed">
                <strong className="text-foreground block font-semibold">Early shortage warnings</strong>
                Predicts 24h, 72h, and 7-day demand from hospital issue trends and flags units nearing expiry.
              </div>
            </div>
            <div className="flex items-start gap-3">
              <UsersGroupIcon size={18} className="text-primary mt-0.5 shrink-0" />
              <div className="text-xs text-muted-foreground leading-relaxed">
                <strong className="text-foreground block font-semibold">Safe donor matching</strong>
                Applies separate compatibility rules for Red Cells, Plasma, and Platelets with coordinator sign-off.
              </div>
            </div>
            <div className="flex items-start gap-3">
              <ShieldCheckIcon size={18} className="text-emerald-700 mt-0.5 shrink-0" />
              <div className="text-xs text-muted-foreground leading-relaxed">
                <strong className="text-foreground block font-semibold">Clinical boundary respected</strong>
                Serologic crossmatching and transfusion authorization stay with your laboratory and medical team.
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2 text-xs text-muted-foreground pt-1">
            <span
              className={`inline-block h-2 w-2 rounded-full ${
                serviceHealthy ? 'bg-emerald-600' : 'bg-amber-600'
              }`}
            />
            <span>{serviceHealthy ? 'Network services online' : 'Connecting to network'}</span>
          </div>
        </div>

        <Card className="lg:col-span-7 border-border shadow-xs">
          <CardHeader>
            <CardTitle className="text-xl font-semibold">Sign in to your hospital workspace</CardTitle>
            <CardDescription>
              Select a coordinator role for instant access or enter hospital credentials.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-5">
            <form onSubmit={handleSubmit} className="space-y-3.5" noValidate>
              <div className="space-y-1.5">
                <label htmlFor="login-email" className="block text-xs font-medium text-foreground">
                  Work email
                </label>
                <Input
                  id="login-email"
                  type="email"
                  autoComplete="email"
                  placeholder="coordinator@hospital.example"
                  required
                  aria-invalid={error ? 'true' : undefined}
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <label htmlFor="login-password" className="block text-xs font-medium text-foreground">
                  Password
                </label>
                <Input
                  id="login-password"
                  type="password"
                  autoComplete="current-password"
                  placeholder="Enter your password"
                  required
                  aria-invalid={error ? 'true' : undefined}
                  aria-describedby={error ? 'login-error' : undefined}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                />
              </div>

              {error && (
                <div
                  id="login-error"
                  role="alert"
                  className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-900"
                >
                  {error}
                </div>
              )}

              <Button type="submit" disabled={submitting} size="lg" className="w-full">
                {submitting ? 'Signing in...' : 'Sign in'}
              </Button>
            </form>

            <div className="pt-4 border-t border-border space-y-2.5">
              <div className="text-xs font-medium text-muted-foreground">
                Quick-fill coordinator email
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {TEAM_ACCOUNTS.map((acct) => (
                  <button
                    key={acct.email}
                    type="button"
                    disabled={submitting}
                    onClick={() => void handleQuickSelect(acct.email)}
                    className="rounded-lg border border-border bg-secondary/45 px-3 py-2.5 text-left transition-colors hover:border-primary hover:bg-accent cursor-pointer disabled:opacity-50"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-foreground truncate">
                        {acct.label}
                      </span>
                      <span className="rounded-md bg-card border border-border px-1.5 py-0.5 text-[11px] font-medium text-accent-foreground shrink-0">
                        {acct.roleLabel}
                      </span>
                    </div>
                    <div className="text-[11px] text-muted-foreground truncate mt-0.5">
                      {acct.facility}
                    </div>
                  </button>
                ))}
              </div>
            </div>
          </CardContent>
        </Card>
      </motion.div>
    </div>
  );
}
