import { useState } from 'react';
import { ArrowRight, Building, Lock, Shield, Sparkles, UserCheck } from 'lucide-react';
import type { AuthSession, BootstrapPayload, PortalMode } from '../types';
import { loginWorkspace, signupWorkspace } from '../api';

interface AuthGateProps {
  onAuthenticated: (session: AuthSession, bootstrap: BootstrapPayload) => void;
}

export function AuthGate({ onAuthenticated }: AuthGateProps) {
  const [tab, setTab] = useState<'signin' | 'signup'>('signin');
  const [email, setEmail] = useState('meera@ateliermeridian.in');
  const [password, setPassword] = useState('atelier2026');

  const [orgName, setOrgName] = useState('');
  const [adminName, setAdminName] = useState('');
  const [signupEmail, setSignupEmail] = useState('');
  const [signupPassword, setSignupPassword] = useState('');
  const [planId, setPlanId] = useState('multi_studio');
  const [portalMode, setPortalMode] = useState<PortalMode>('multi_client');

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const res = await loginWorkspace(email, password);
      onAuthenticated(
        {
          mode: 'tenant',
          user: res.user,
          org_id: res.bootstrap.active_organization.id,
          token: res.token,
        },
        res.bootstrap,
      );
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const handleSignup = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const res = await signupWorkspace({
        org_name: orgName,
        admin_name: adminName,
        email: signupEmail,
        password: signupPassword,
        plan_id: planId,
        portal_mode: portalMode,
      });
      onAuthenticated(
        {
          mode: 'tenant',
          user: res.user,
          org_id: res.bootstrap.active_organization.id,
          token: res.token,
        },
        res.bootstrap,
      );
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const handleQuickDemo = async (
    demoEmail: string,
    mode: 'super_admin' | 'tenant',
  ) => {
    setBusy(true);
    setError(null);
    try {
      const res = await loginWorkspace(demoEmail, 'atelier2026');
      onAuthenticated(
        {
          mode,
          user: res.user,
          org_id: res.bootstrap.active_organization.id,
          token: res.token,
        },
        res.bootstrap,
      );
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#faf9f5] px-4 py-10 sm:px-8">
      <div className="mx-auto max-w-[1080px]">
        <div className="flex items-center justify-between border-b border-[#dedcd1] pb-5">
          <div className="flex items-center gap-2.5">
            <span className="h-2.5 w-2.5 rounded-full bg-[#ff385c]" />
            <span className="text-[15px] font-bold tracking-[-0.02em] text-[#141413]">
              Atelier RFQ
            </span>
          </div>
          <span className="text-[12px] text-[#5e5d59]">
            Interior Procurement & Rate Intelligence SaaS
          </span>
        </div>

        <div className="mt-10 grid grid-cols-1 gap-10 lg:grid-cols-12 lg:items-start">
          {/* Left Editorial Intro + Quick Evaluation Access */}
          <div className="space-y-8 lg:col-span-6">
            <div>
              <h1 className="text-[36px] leading-[1.15] tracking-[-0.025em] text-[#141413] md:text-[42px]">
                <span className="font-sans-ui font-bold">One procurement spine, </span>
                <span className="font-serif-editorial font-normal italic text-[#30302e]">
                  role-isolated for your studio, your clients, and your vendors.
                </span>
              </h1>
              <p className="mt-4 text-[15px] leading-relaxed text-[#5e5d59]">
                Sign in to your organization workspace, or start a new Multi-Client Studio or Single-Client subscription. Client and vendor magic links open strictly isolated portals automatically.
              </p>
            </div>

            <div className="rounded-2xl border border-[#dedcd1] bg-[#f5f4ed] p-6">
              <div className="flex items-center gap-2 text-[13px] font-semibold text-[#141413]">
                <Sparkles className="h-4 w-4 text-[#ff385c]" />
                Quick Evaluation Access (Demo Accounts)
              </div>
              <p className="mt-1 text-[12px] text-[#5e5d59]">
                Test how permissions, client isolation, and workspace boundaries behave for each role:
              </p>

              <div className="mt-4 space-y-2.5">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleQuickDemo('meera@ateliermeridian.in', 'super_admin')}
                  className="pressable flex w-full items-center justify-between rounded-xl border border-[#141413] bg-[#141413] px-4 py-3 text-left text-white hover:bg-[#30302e]"
                >
                  <div>
                    <div className="flex items-center gap-2 text-[13px] font-semibold">
                      <Shield className="h-3.5 w-3.5 text-[#34d399]" />
                      Platform Founder (Super-Admin)
                    </div>
                    <div className="text-[11px] text-[#b0aea5]">
                      Full access + switch between all subscriber workspaces
                    </div>
                  </div>
                  <ArrowRight className="h-4 w-4" />
                </button>

                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleQuickDemo('meera@ateliermeridian.in', 'tenant')}
                  className="pressable flex w-full items-center justify-between rounded-xl border border-[#dedcd1] bg-white px-4 py-2.5 text-left hover:border-[#141413]"
                >
                  <div>
                    <div className="flex items-center gap-2 text-[13px] font-semibold text-[#141413]">
                      <Building className="h-3.5 w-3.5 text-[#0066cc]" />
                      Atelier Meridian · Subscriber Admin (Multi-Client)
                    </div>
                    <div className="text-[11px] text-[#5e5d59]">
                      Locked to Atelier Meridian only · all studio tabs
                    </div>
                  </div>
                  <ArrowRight className="h-3.5 w-3.5 text-[#87867f]" />
                </button>

                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleQuickDemo('ananya@korahospitality.in', 'tenant')}
                  className="pressable flex w-full items-center justify-between rounded-xl border border-[#dedcd1] bg-white px-4 py-2.5 text-left hover:border-[#141413]"
                >
                  <div>
                    <div className="flex items-center gap-2 text-[13px] font-semibold text-[#141413]">
                      <UserCheck className="h-3.5 w-3.5 text-[#1b6b46]" />
                      Kora Hospitality · Single-Client Subscriber
                    </div>
                    <div className="text-[11px] text-[#5e5d59]">
                      Locked to Kora Hospitality · 1-project starter quota
                    </div>
                  </div>
                  <ArrowRight className="h-3.5 w-3.5 text-[#87867f]" />
                </button>

                <div className="grid grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleQuickDemo('aarav@ateliermeridian.in', 'tenant')}
                    className="pressable rounded-xl border border-[#dedcd1] bg-white px-3.5 py-2.5 text-left hover:border-[#141413]"
                  >
                    <div className="text-[12px] font-semibold text-[#141413]">Design & QS Team</div>
                    <div className="text-[11px] text-[#5e5d59]">BOQ Studio & History</div>
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleQuickDemo('vikram@ateliermeridian.in', 'tenant')}
                    className="pressable rounded-xl border border-[#dedcd1] bg-white px-3.5 py-2.5 text-left hover:border-[#141413]"
                  >
                    <div className="text-[12px] font-semibold text-[#141413]">Purchase Lead</div>
                    <div className="text-[11px] text-[#5e5d59]">RFQs, Compare & Award</div>
                  </button>
                </div>
              </div>
            </div>
          </div>

          {/* Right Auth Form Card */}
          <div className="rounded-2xl border border-[#dedcd1] bg-white p-6 md:p-8 surface-float lg:col-span-6">
            <div className="inline-flex rounded-full border border-[#dedcd1] bg-[#f5f4ed] p-1">
              <button
                type="button"
                onClick={() => {
                  setTab('signin');
                  setError(null);
                }}
                className={`rounded-full px-5 py-1.5 text-[13px] font-medium ${
                  tab === 'signin' ? 'bg-[#141413] text-white' : 'text-[#5e5d59]'
                }`}
              >
                Sign In
              </button>
              <button
                type="button"
                onClick={() => {
                  setTab('signup');
                  setError(null);
                }}
                className={`rounded-full px-5 py-1.5 text-[13px] font-medium ${
                  tab === 'signup' ? 'bg-[#141413] text-white' : 'text-[#5e5d59]'
                }`}
              >
                Start Subscription
              </button>
            </div>

            {error && (
              <div className="mt-4 rounded-xl border border-[#c13515]/30 bg-[#fef2f2] px-4 py-2.5 text-[13px] text-[#c13515]">
                {error}
              </div>
            )}

            {tab === 'signin' ? (
              <form onSubmit={handleLogin} className="mt-6 space-y-4">
                <div>
                  <label className="block text-[12px] font-medium text-[#5e5d59]">Work Email</label>
                  <input
                    required
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className="mt-1.5 h-11 w-full rounded-lg border border-[#dedcd1] bg-[#faf9f5] px-3.5 text-[14px] outline-none focus:border-2 focus:border-[#141413]"
                  />
                </div>
                <div>
                  <label className="block text-[12px] font-medium text-[#5e5d59]">
                    Password <span className="text-[#87867f]">(demo: atelier2026)</span>
                  </label>
                  <input
                    required
                    type="password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    className="mt-1.5 h-11 w-full rounded-lg border border-[#dedcd1] bg-[#faf9f5] px-3.5 text-[14px] outline-none focus:border-2 focus:border-[#141413]"
                  />
                </div>

                <button
                  type="submit"
                  disabled={busy}
                  className="pressable inline-flex h-11 w-full items-center justify-center gap-2 rounded-full bg-[#ff385c] text-[14px] font-medium text-white hover:bg-[#e00b41]"
                >
                  <Lock className="h-4 w-4" />
                  {busy ? 'Signing in...' : 'Sign In to Workspace'}
                </button>
              </form>
            ) : (
              <form onSubmit={handleSignup} className="mt-6 space-y-4">
                <div>
                  <label className="block text-[12px] font-medium text-[#5e5d59]">
                    Studio / Client Organization Name
                  </label>
                  <input
                    required
                    value={orgName}
                    onChange={(e) => setOrgName(e.target.value)}
                    placeholder="e.g., Studio Vastu & Timber"
                    className="mt-1 h-10 w-full rounded-lg border border-[#dedcd1] bg-[#faf9f5] px-3 text-[14px] outline-none focus:border-[#141413]"
                  />
                </div>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label className="block text-[12px] font-medium text-[#5e5d59]">Your Name</label>
                    <input
                      required
                      value={adminName}
                      onChange={(e) => setAdminName(e.target.value)}
                      placeholder="Ashish Tripathi"
                      className="mt-1 h-10 w-full rounded-lg border border-[#dedcd1] bg-[#faf9f5] px-3 text-[14px] outline-none focus:border-[#141413]"
                    />
                  </div>
                  <div>
                    <label className="block text-[12px] font-medium text-[#5e5d59]">Work Email</label>
                    <input
                      required
                      type="email"
                      value={signupEmail}
                      onChange={(e) => setSignupEmail(e.target.value)}
                      placeholder="ashish@studio.in"
                      className="mt-1 h-10 w-full rounded-lg border border-[#dedcd1] bg-[#faf9f5] px-3 text-[14px] outline-none focus:border-[#141413]"
                    />
                  </div>
                </div>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label className="block text-[12px] font-medium text-[#5e5d59]">Plan</label>
                    <select
                      value={planId}
                      onChange={(e) => {
                        setPlanId(e.target.value);
                        if (e.target.value === 'single_starter') setPortalMode('single_client');
                      }}
                      className="mt-1 h-10 w-full rounded-lg border border-[#dedcd1] bg-[#faf9f5] px-3 text-[13px] outline-none"
                    >
                      <option value="single_starter">Single-Client Starter (₹2,999/mo)</option>
                      <option value="multi_studio">Multi-Client Studio (₹8,999/mo)</option>
                      <option value="enterprise_whitelabel">Enterprise Turnkey (₹24,999/mo)</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-[12px] font-medium text-[#5e5d59]">Portal Mode</label>
                    <select
                      value={portalMode}
                      disabled={planId === 'single_starter'}
                      onChange={(e) => setPortalMode(e.target.value as PortalMode)}
                      className="mt-1 h-10 w-full rounded-lg border border-[#dedcd1] bg-[#faf9f5] px-3 text-[13px] outline-none disabled:opacity-60"
                    >
                      <option value="multi_client">Multi-Client Agency</option>
                      <option value="single_client">Single-Client Portal</option>
                    </select>
                  </div>
                </div>
                <div>
                  <label className="block text-[12px] font-medium text-[#5e5d59]">Create Password</label>
                  <input
                    required
                    type="password"
                    value={signupPassword}
                    onChange={(e) => setSignupPassword(e.target.value)}
                    placeholder="Minimum 6 characters"
                    className="mt-1 h-10 w-full rounded-lg border border-[#dedcd1] bg-[#faf9f5] px-3 text-[14px] outline-none"
                  />
                </div>
                <button
                  type="submit"
                  disabled={busy}
                  className="pressable h-11 w-full rounded-full bg-[#141413] text-[14px] font-medium text-white hover:bg-[#30302e]"
                >
                  {busy ? 'Creating Workspace...' : 'Start 14-Day Free Trial'}
                </button>
              </form>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
