import { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  Building,
  Building2,
  Compass,
  CreditCard,
  FileSpreadsheet,
  History,
  MessageSquare,
  Scale,
  ShieldCheck,
  Users,
  X,
} from 'lucide-react';
import {
  createProject,
  createUser,
  fetchBootstrap,
  fetchPriceHistory,
  fetchProject,
  getEngineLabel,
  resetBrowserDemo,
  signupWorkspace,
} from './api';
import type {
  BoqRoute,
  BootstrapPayload,
  ClientPortal,
  PortalMode,
  PriceHistoryEntry,
  ProjectBundle,
  WorkspaceTab,
} from './types';
import { WorkflowOverview } from './components/WorkflowOverview';
import { AdminWorkspace } from './components/AdminWorkspace';
import { BoqStudio } from './components/BoqStudio';
import { PurchaseWorkspace } from './components/PurchaseWorkspace';
import { VendorPortal } from './components/VendorPortal';
import { PriceHistoryView } from './components/PriceHistoryView';
import { BillingPortalsView } from './components/BillingPortalsView';
import { ClientPortalView } from './components/ClientPortalView';

const NAV_ITEMS: Array<{
  id: WorkspaceTab;
  label: string;
  icon: typeof Compass;
}> = [
  { id: 'overview', label: 'Flow Blueprint', icon: Compass },
  { id: 'admin', label: 'Admin', icon: Users },
  { id: 'boq', label: 'BOQ Studio', icon: FileSpreadsheet },
  { id: 'purchase', label: 'Purchase & Compare', icon: Scale },
  { id: 'vendor', label: 'Vendor Portal', icon: MessageSquare },
  { id: 'history', label: 'Price History', icon: History },
  { id: 'client_portal', label: 'Client Portal', icon: ShieldCheck },
  { id: 'billing', label: 'Billing & Portals', icon: CreditCard },
];

export function App() {
  const [data, setData] = useState<BootstrapPayload | null>(null);
  const [activeTab, setActiveTab] = useState<WorkspaceTab>('overview');
  const [boqRoute, setBoqRoute] = useState<BoqRoute>('excel');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [engineMode, setEngineMode] = useState<'fastapi' | 'browser'>('browser');
  const [previewPortal, setPreviewPortal] = useState<ClientPortal | null>(null);

  // Signup modal state
  const [showSignup, setShowSignup] = useState(false);
  const [orgName, setOrgName] = useState('');
  const [adminName, setAdminName] = useState('');
  const [signupEmail, setSignupEmail] = useState('');
  const [signupPassword, setSignupPassword] = useState('atelier2026');
  const [signupPlan, setSignupPlan] = useState('multi_studio');
  const [signupMode, setSignupMode] = useState<PortalMode>('multi_client');
  const [signingUp, setSigningUp] = useState(false);

  const loadAll = async (orgId?: string, projectId?: string) => {
    try {
      setError(null);
      const res = await fetchBootstrap(orgId, projectId);
      setData(res);
      setEngineMode(getEngineLabel());
      if (res.active_project?.project.boq_route) {
        setBoqRoute(res.active_project.project.boq_route);
      }
      // Check URL query for ?portal=<slug>
      const params = new URLSearchParams(window.location.search);
      const slug = params.get('portal');
      if (slug) {
        const match = res.client_portals.find((cp) => cp.portal_slug === slug);
        if (match) {
          setPreviewPortal(match);
          setActiveTab('client_portal');
        }
      }
    } catch (e) {
      setError((e as Error).message || 'Could not load workspace.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadAll();
  }, []);

  const refreshHistory = async (orgId: string): Promise<PriceHistoryEntry[]> => {
    try {
      return await fetchPriceHistory(orgId);
    } catch {
      return data?.price_history ?? [];
    }
  };

  const handleBundleUpdated = async (bundle: ProjectBundle) => {
    const orgId = data?.active_organization.id || 'org-meridian';
    const latestHistory = await refreshHistory(orgId);
    setData((prev) => {
      if (!prev) return prev;
      const projects = prev.projects.map((p) =>
        p.id === bundle.project.id ? bundle.project : p,
      );
      const exists = projects.some((p) => p.id === bundle.project.id);
      return {
        ...prev,
        projects: exists ? projects : [...projects, bundle.project],
        active_project: bundle,
        price_history: latestHistory,
      };
    });
  };

  const handleSelectOrg = async (orgId: string) => {
    setPreviewPortal(null);
    await loadAll(orgId);
  };

  const handleSelectProject = async (projectId: string) => {
    const bundle = await fetchProject(projectId);
    setBoqRoute(bundle.project.boq_route);
    setData((prev) => (prev ? { ...prev, active_project: bundle } : prev));
  };

  const handleCreateProject = async (payload: {
    name: string;
    client: string;
    location: string;
    area_sqft: number;
    boq_route: string;
    created_by: string;
  }) => {
    const orgId = data?.active_organization.id || 'org-meridian';
    try {
      const bundle = await createProject({ ...payload, org_id: orgId });
      setBoqRoute(bundle.project.boq_route);
      setData((prev) =>
        prev
          ? {
              ...prev,
              projects: [...prev.projects, bundle.project],
              active_project: bundle,
            }
          : prev,
      );
    } catch (e) {
      alert((e as Error).message);
    }
  };

  const handleCreateUser = async (payload: {
    name: string;
    email: string;
    role: string;
    specialty: string;
    company: string;
  }) => {
    const orgId = data?.active_organization.id || 'org-meridian';
    try {
      const user = await createUser({ ...payload, org_id: orgId });
      setData((prev) => (prev ? { ...prev, users: [...prev.users, user] } : prev));
    } catch (e) {
      alert((e as Error).message);
    }
  };

  const handleLaunchBoqRoute = (route: BoqRoute) => {
    setBoqRoute(route);
    setActiveTab('boq');
  };

  const handleSignupSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!orgName.trim() || !adminName.trim() || !signupEmail.trim()) return;
    setSigningUp(true);
    try {
      const boot = await signupWorkspace({
        org_name: orgName,
        admin_name: adminName,
        email: signupEmail,
        password: signupPassword,
        plan_id: signupPlan,
        portal_mode: signupMode,
      });
      setData(boot);
      setShowSignup(false);
      setOrgName('');
      setAdminName('');
      setSignupEmail('');
      setActiveTab('billing');
    } catch (err) {
      alert((err as Error).message);
    } finally {
      setSigningUp(false);
    }
  };

  const activeBundle = data?.active_project ?? null;
  const activeOrg = data?.active_organization;
  const activePlan = data?.active_plan;
  const organizations = data?.organizations ?? [];
  const users = data?.users ?? [];
  const projects = data?.projects ?? [];
  const priceHistory = data?.price_history ?? [];
  const clientPortals = data?.client_portals ?? [];

  const visiblePortal =
    previewPortal ||
    clientPortals.find((cp) => cp.project_id === activeBundle?.project.id) ||
    clientPortals[0] ||
    null;

  return (
    <div className="flex min-h-screen flex-col bg-[#faf9f5] text-[#141413]">
      {/* Apple-inspired slim top multi-tenant utility bar */}
      <div className="bg-[#141413] text-[#faf9f5]">
        <div className="mx-auto flex min-h-11 max-w-[1280px] flex-wrap items-center justify-between gap-2 px-4 py-1.5 sm:px-8">
          <div className="flex items-center gap-3">
            <span className="text-[13px] font-bold tracking-[-0.02em]">
              Atelier RFQ
            </span>
            {organizations.length > 0 && activeOrg && (
              <div className="flex items-center gap-1.5">
                <Building className="h-3.5 w-3.5 text-[#87867f]" />
                <select
                  aria-label="Subscriber Workspace"
                  value={activeOrg.id}
                  onChange={(e) => void handleSelectOrg(e.target.value)}
                  className="rounded-md border border-[#3d3d3a] bg-[#262624] px-2 py-0.5 text-[12px] text-[#faf9f5] outline-none"
                >
                  {organizations.map((o) => (
                    <option key={o.id} value={o.id}>
                      {o.name} ({o.portal_mode === 'multi_client' ? 'Multi-Client' : 'Single-Client'})
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {projects.length > 0 && (
              <div className="flex items-center gap-1.5">
                <Building2 className="h-3.5 w-3.5 text-[#87867f]" />
                <select
                  aria-label="Active Project"
                  value={activeBundle?.project.id ?? ''}
                  onChange={(e) => void handleSelectProject(e.target.value)}
                  className="rounded-md border border-[#3d3d3a] bg-[#262624] px-2.5 py-0.5 text-[12px] text-[#faf9f5] outline-none"
                >
                  {projects.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
              </div>
            )}
            <button
              type="button"
              onClick={() => setShowSignup(true)}
              className="rounded-full bg-[#ff385c] px-2.5 py-0.5 text-[11px] font-medium text-white hover:bg-[#e00b41]"
            >
              + New Studio
            </button>
            <span className="font-mono-index hidden items-center gap-1.5 rounded-full border border-[#3d3d3a] bg-[#262624] px-2.5 py-0.5 text-[10px] text-[#b0aea5] lg:inline-flex">
              <span className="h-1.5 w-1.5 rounded-full bg-[#34d399]" />
              {engineMode === 'fastapi' ? 'FASTAPI + SAAS' : 'STATIC · SAAS ENGINE'}
            </span>
            {engineMode === 'browser' && (
              <button
                type="button"
                onClick={() => setData(resetBrowserDemo())}
                className="hidden rounded border border-[#3d3d3a] px-2 py-0.5 text-[11px] text-[#b0aea5] hover:border-[#faf9f5] hover:text-white lg:inline-block"
              >
                Reset demo
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Frosted Sub-Nav with Anthropic Oat Pills */}
      <header className="frosted-subnav sticky top-0 z-30 border-b border-[#dedcd1]">
        <div className="mx-auto flex min-h-[60px] max-w-[1280px] flex-wrap items-center justify-between gap-2 px-4 py-2 sm:px-8">
          <nav className="flex flex-wrap items-center gap-1">
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const isActive = activeTab === item.id;
              const badgeCount =
                item.id === 'boq' && activeBundle?.error_report.length
                  ? activeBundle.error_report.length
                  : null;
              return (
                <button
                  key={item.id}
                  onClick={() => setActiveTab(item.id)}
                  className={`pressable relative flex h-8 items-center gap-1.5 rounded-full px-3 text-[12.5px] font-medium transition-colors ${
                    isActive
                      ? 'text-[#141413]'
                      : 'text-[#5e5d59] hover:bg-[#f5f4ed] hover:text-[#141413]'
                  }`}
                >
                  {isActive && (
                    <motion.span
                      layoutId="navPill"
                      transition={{ type: 'spring', stiffness: 450, damping: 36 }}
                      className="absolute inset-0 rounded-full border border-[#c2c0b6] bg-[#e8e6dc]"
                    />
                  )}
                  <Icon className="relative z-10 h-3.5 w-3.5" />
                  <span className="relative z-10">{item.label}</span>
                  {badgeCount !== null && (
                    <span className="relative z-10 rounded-full bg-[#c13515] px-1.5 py-0.5 text-[10px] font-semibold leading-none text-white">
                      {badgeCount}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>

          {activeOrg && activePlan && (
            <button
              type="button"
              onClick={() => setActiveTab('billing')}
              className="hidden items-center gap-2 rounded-full border border-[#dedcd1] bg-white px-3 py-1 text-[11.5px] font-medium text-[#30302e] hover:border-[#141413] xl:inline-flex"
            >
              <span className="h-1.5 w-1.5 rounded-full bg-[#1b6b46]" />
              {activePlan.name} · {activeOrg.portal_mode === 'multi_client' ? 'Multi-Client' : 'Single-Client'}
            </button>
          )}
        </div>
      </header>

      {/* Main Content Column */}
      <main className="mx-auto w-full max-w-[1280px] flex-1 px-4 pt-8 sm:px-8">
        {loading ? (
          <div className="space-y-6 py-12">
            <div className="h-10 w-2/3 animate-pulse rounded-xl bg-[#e8e6dc]" />
            <div className="h-48 w-full animate-pulse rounded-2xl bg-[#f5f4ed]" />
          </div>
        ) : error ? (
          <div className="rounded-2xl border border-[#c13515]/30 bg-[#fef2f2] p-8">
            <h2 className="text-[18px] font-semibold text-[#c13515]">Workspace Error</h2>
            <p className="mt-1 text-[14px] text-[#7f1d1d]">{error}</p>
            <button
              onClick={() => void loadAll()}
              className="pressable mt-4 rounded-full bg-[#141413] px-5 py-2 text-[13px] font-medium text-white"
            >
              Retry
            </button>
          </div>
        ) : (
          <AnimatePresence mode="wait">
            <motion.div
              key={`${activeOrg?.id}-${activeTab}`}
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
            >
              {activeTab === 'overview' && (
                <WorkflowOverview
                  bundle={activeBundle}
                  users={users}
                  priceHistory={priceHistory}
                  onNavigate={setActiveTab}
                />
              )}
              {activeTab === 'admin' && (
                <AdminWorkspace
                  users={users}
                  projects={projects}
                  activeBundle={activeBundle}
                  onSelectProject={handleSelectProject}
                  onCreateProject={handleCreateProject}
                  onCreateUser={handleCreateUser}
                  onLaunchBoqRoute={handleLaunchBoqRoute}
                  onNavigate={setActiveTab}
                />
              )}
              {activeTab === 'boq' && (
                <BoqStudio
                  bundle={activeBundle}
                  activeRoute={boqRoute}
                  onRouteChange={setBoqRoute}
                  priceHistory={priceHistory}
                  onBundleUpdated={(b) => void handleBundleUpdated(b)}
                  onNavigate={setActiveTab}
                />
              )}
              {activeTab === 'purchase' && (
                <PurchaseWorkspace
                  bundle={activeBundle}
                  users={users}
                  onBundleUpdated={(b) => void handleBundleUpdated(b)}
                  onNavigate={setActiveTab}
                />
              )}
              {activeTab === 'vendor' && (
                <VendorPortal
                  bundle={activeBundle}
                  users={users}
                  onBundleUpdated={(b) => void handleBundleUpdated(b)}
                  onNavigate={setActiveTab}
                />
              )}
              {activeTab === 'history' && <PriceHistoryView entries={priceHistory} />}
              {activeTab === 'client_portal' && activeOrg && (
                <ClientPortalView
                  org={activeOrg}
                  portal={visiblePortal}
                  bundle={activeBundle}
                  onBootstrapUpdate={(updated) => setData(updated)}
                  onExitToAgency={() => setActiveTab('overview')}
                />
              )}
              {activeTab === 'billing' && activeOrg && activePlan && (
                <BillingPortalsView
                  org={activeOrg}
                  activePlan={activePlan}
                  plans={data?.plans ?? []}
                  projects={projects}
                  users={users}
                  clientPortals={clientPortals}
                  auditLogs={data?.audit_logs ?? []}
                  onBootstrapUpdate={(updated) => setData(updated)}
                  onPreviewClientPortal={(cp) => {
                    setPreviewPortal(cp);
                    void handleSelectProject(cp.project_id).then(() => setActiveTab('client_portal'));
                  }}
                  onOpenSignup={() => setShowSignup(true)}
                />
              )}
            </motion.div>
          </AnimatePresence>
        )}
      </main>

      {/* New Subscriber Onboarding Modal */}
      {showSignup && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <form
            onSubmit={handleSignupSubmit}
            className="w-full max-w-lg rounded-2xl border border-[#dedcd1] bg-[#faf9f5] p-6 md:p-8 surface-float"
          >
            <div className="flex items-start justify-between border-b border-[#dedcd1] pb-4">
              <div>
                <h2 className="text-[22px] font-semibold text-[#141413]">
                  Start a Subscription Workspace
                </h2>
                <p className="mt-0.5 text-[13px] text-[#5e5d59]">
                  Launch in Multi-Client Agency mode or Single-Client Dedicated mode.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowSignup(false)}
                className="rounded-full p-1.5 text-[#5e5d59] hover:bg-[#e8e6dc]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-5 space-y-4">
              <div>
                <label className="block text-[12px] font-medium text-[#5e5d59]">Studio / Client Organization Name</label>
                <input
                  required
                  value={orgName}
                  onChange={(e) => setOrgName(e.target.value)}
                  placeholder="e.g., Studio Vastu & Timber"
                  className="mt-1 h-10 w-full rounded-lg border border-[#dedcd1] bg-white px-3 text-[14px] outline-none focus:border-[#141413]"
                />
              </div>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="block text-[12px] font-medium text-[#5e5d59]">Admin Name</label>
                  <input
                    required
                    value={adminName}
                    onChange={(e) => setAdminName(e.target.value)}
                    placeholder="Ashish Tripathi"
                    className="mt-1 h-10 w-full rounded-lg border border-[#dedcd1] bg-white px-3 text-[14px] outline-none focus:border-[#141413]"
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
                    className="mt-1 h-10 w-full rounded-lg border border-[#dedcd1] bg-white px-3 text-[14px] outline-none focus:border-[#141413]"
                  />
                </div>
              </div>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="block text-[12px] font-medium text-[#5e5d59]">Subscription Plan</label>
                  <select
                    value={signupPlan}
                    onChange={(e) => {
                      setSignupPlan(e.target.value);
                      if (e.target.value === 'single_starter') setSignupMode('single_client');
                    }}
                    className="mt-1 h-10 w-full rounded-lg border border-[#dedcd1] bg-white px-3 text-[13px] outline-none"
                  >
                    <option value="single_starter">Single-Client Starter (₹2,999/mo)</option>
                    <option value="multi_studio">Multi-Client Studio (₹8,999/mo)</option>
                    <option value="enterprise_whitelabel">Enterprise Turnkey (₹24,999/mo)</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[12px] font-medium text-[#5e5d59]">Portal Mode</label>
                  <select
                    value={signupMode}
                    disabled={signupPlan === 'single_starter'}
                    onChange={(e) => setSignupMode(e.target.value as PortalMode)}
                    className="mt-1 h-10 w-full rounded-lg border border-[#dedcd1] bg-white px-3 text-[13px] outline-none disabled:opacity-60"
                  >
                    <option value="multi_client">Multi-Client Agency</option>
                    <option value="single_client">Single-Client Portal</option>
                  </select>
                </div>
              </div>
              <div>
                <label className="block text-[12px] font-medium text-[#5e5d59]">Password</label>
                <input
                  type="password"
                  required
                  value={signupPassword}
                  onChange={(e) => setSignupPassword(e.target.value)}
                  className="mt-1 h-10 w-full rounded-lg border border-[#dedcd1] bg-white px-3 text-[14px] outline-none"
                />
              </div>

              <button
                type="submit"
                disabled={signingUp}
                className="pressable h-11 w-full rounded-full bg-[#ff385c] text-[14px] font-medium text-white hover:bg-[#e00b41]"
              >
                {signingUp ? 'Provisioning Workspace...' : 'Create Workspace (14-Day Trial)'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Anthropic Near-Black Editorial Footer */}
      <footer className="mt-auto bg-[#141413] text-[#faf9f5]">
        <div className="mx-auto max-w-[1280px] px-4 py-12 sm:px-8">
          <div className="grid grid-cols-1 gap-8 border-b border-[#3d3d3a] pb-10 md:grid-cols-12">
            <div className="md:col-span-5">
              <div className="text-[15px] font-bold tracking-[-0.02em]">
                Atelier RFQ
              </div>
              <p className="mt-3 max-w-sm text-[14px] leading-relaxed text-[#87867f]">
                Multi-tenant RFQ SaaS for interior companies—supporting both Multi-Client Agency workspaces and scoped Single-Client Portals.
              </p>
            </div>

            <div className="grid grid-cols-2 gap-6 text-[13px] md:col-span-7 sm:grid-cols-3">
              <div>
                <div className="text-[12px] font-semibold text-[#faf9f5]">Workflow lanes</div>
                <ul className="mt-3 space-y-2 text-[#87867f]">
                  <li><button onClick={() => setActiveTab('admin')} className="hover:text-white">Admin & Projects</button></li>
                  <li><button onClick={() => setActiveTab('boq')} className="hover:text-white">BOQ Input & Validation</button></li>
                  <li><button onClick={() => setActiveTab('purchase')} className="hover:text-white">Purchase & Selection</button></li>
                </ul>
              </div>
              <div>
                <div className="text-[12px] font-semibold text-[#faf9f5]">Portals & SaaS</div>
                <ul className="mt-3 space-y-2 text-[#87867f]">
                  <li><button onClick={() => setActiveTab('client_portal')} className="hover:text-white">Single-Client Portal</button></li>
                  <li><button onClick={() => setActiveTab('vendor')} className="hover:text-white">Vendor Quote Portal</button></li>
                  <li><button onClick={() => setActiveTab('billing')} className="hover:text-white">Subscription Plans</button></li>
                </ul>
              </div>
              <div>
                <div className="text-[12px] font-semibold text-[#faf9f5]">Scope boundary</div>
                <p className="mt-3 text-[12px] leading-relaxed text-[#87867f]">
                  PO issuance & invoicing remain in separate external PO software (outside v1.0 scope).
                </p>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-4 pt-6 text-[12px] text-[#87867f]">
            <span>Scope v1.0 · Multi-Tenant & Single-Client SaaS</span>
            <span>React & TypeScript · Python FastAPI + openpyxl</span>
          </div>
        </div>
      </footer>
    </div>
  );
}

export default App;
