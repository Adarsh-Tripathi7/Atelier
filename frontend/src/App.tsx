import { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  Building2,
  Compass,
  FileSpreadsheet,
  History,
  MessageSquare,
  Scale,
  Users,
} from 'lucide-react';
import {
  createProject,
  createUser,
  fetchBootstrap,
  fetchPriceHistory,
  fetchProject,
  getEngineLabel,
  resetBrowserDemo,
} from './api';
import type {
  BoqRoute,
  BootstrapPayload,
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
];

export function App() {
  const [data, setData] = useState<BootstrapPayload | null>(null);
  const [activeTab, setActiveTab] = useState<WorkspaceTab>('overview');
  const [boqRoute, setBoqRoute] = useState<BoqRoute>('excel');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [engineMode, setEngineMode] = useState<'fastapi' | 'browser'>('browser');

  const loadAll = async (projectId?: string) => {
    try {
      setError(null);
      const res = await fetchBootstrap(projectId);
      setData(res);
      setEngineMode(getEngineLabel());
      if (res.active_project?.project.boq_route) {
        setBoqRoute(res.active_project.project.boq_route);
      }
    } catch (e) {
      setError((e as Error).message || 'Could not reach Python FastAPI backend.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadAll();
  }, []);

  const refreshHistory = async (): Promise<PriceHistoryEntry[]> => {
    try {
      return await fetchPriceHistory();
    } catch {
      return data?.price_history ?? [];
    }
  };

  const handleBundleUpdated = async (bundle: ProjectBundle) => {
    const latestHistory = await refreshHistory();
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
    const bundle = await createProject(payload);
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
  };

  const handleCreateUser = async (payload: {
    name: string;
    email: string;
    role: string;
    specialty: string;
    company: string;
  }) => {
    const user = await createUser(payload);
    setData((prev) => (prev ? { ...prev, users: [...prev.users, user] } : prev));
  };

  const handleLaunchBoqRoute = (route: BoqRoute) => {
    setBoqRoute(route);
    setActiveTab('boq');
  };

  const activeBundle = data?.active_project ?? null;
  const users = data?.users ?? [];
  const projects = data?.projects ?? [];
  const priceHistory = data?.price_history ?? [];

  return (
    <div className="flex min-h-screen flex-col bg-[#faf9f5] text-[#141413]">
      {/* Apple-inspired slim top utility strip */}
      <div className="bg-[#141413] text-[#faf9f5]">
        <div className="mx-auto flex h-11 max-w-[1280px] items-center justify-between px-4 sm:px-8">
          <div className="flex items-center gap-3">
            <span className="text-[13px] font-bold tracking-[-0.02em]">
              Atelier RFQ
            </span>
            <span className="hidden text-[#5e5d59] sm:inline">·</span>
            <span className="hidden text-[12px] text-[#b0aea5] sm:inline">
              Interior Procurement & Rate Intelligence
            </span>
          </div>

          <div className="flex items-center gap-3">
            {projects.length > 0 && (
              <div className="flex items-center gap-2">
                <Building2 className="h-3.5 w-3.5 text-[#87867f]" />
                <select
                  aria-label="Active Project"
                  value={activeBundle?.project.id ?? ''}
                  onChange={(e) => void handleSelectProject(e.target.value)}
                  className="rounded-md bg-[#262624] px-2.5 py-1 text-[12px] text-[#faf9f5] outline-none border border-[#3d3d3a]"
                >
                  {projects.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
              </div>
            )}
            <span className="font-mono-index hidden items-center gap-1.5 rounded-full border border-[#3d3d3a] bg-[#262624] px-2.5 py-0.5 text-[10px] text-[#b0aea5] md:inline-flex">
              <span className="h-1.5 w-1.5 rounded-full bg-[#34d399]" />
              {engineMode === 'fastapi' ? 'FASTAPI + SQLITE' : 'STATIC · BROWSER ENGINE'}
            </span>
            {engineMode === 'browser' && (
              <button
                type="button"
                onClick={() => setData(resetBrowserDemo())}
                className="hidden rounded border border-[#3d3d3a] px-2 py-0.5 text-[11px] text-[#b0aea5] hover:border-[#faf9f5] hover:text-white md:inline-block"
              >
                Reset demo
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Frosted Sub-Nav with Anthropic Oat Pills */}
      <header className="frosted-subnav sticky top-0 z-30 border-b border-[#dedcd1]">
        <div className="mx-auto flex min-h-[64px] max-w-[1280px] flex-wrap items-center justify-between gap-3 px-4 py-2 sm:px-8">
          <nav className="flex flex-wrap items-center gap-1.5">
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
                  className={`pressable relative flex h-9 items-center gap-1.5 rounded-full px-3.5 text-[13px] font-medium transition-colors ${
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

          {activeBundle && (
            <div className="hidden items-center gap-2 lg:flex">
              <span className="text-[12px] text-[#87867f]">
                Stage
              </span>
              <span className="rounded-full border border-[#dedcd1] bg-white px-3 py-1 text-[12px] font-medium text-[#141413]">
                {activeBundle.project.status}
              </span>
            </div>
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
            <h2 className="text-[18px] font-semibold text-[#c13515]">
              Backend Connection Issue
            </h2>
            <p className="mt-1 text-[14px] text-[#7f1d1d]">{error}</p>
            <button
              onClick={() => void loadAll()}
              className="pressable mt-4 rounded-full bg-[#141413] px-5 py-2 text-[13px] font-medium text-white"
            >
              Retry Connection
            </button>
          </div>
        ) : (
          <AnimatePresence mode="wait">
            <motion.div
              key={activeTab}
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
            </motion.div>
          </AnimatePresence>
        )}
      </main>

      {/* Anthropic Near-Black Editorial Footer */}
      <footer className="mt-auto bg-[#141413] text-[#faf9f5]">
        <div className="mx-auto max-w-[1280px] px-4 py-12 sm:px-8">
          <div className="grid grid-cols-1 gap-8 border-b border-[#3d3d3a] pb-10 md:grid-cols-12">
            <div className="md:col-span-5">
              <div className="text-[15px] font-bold tracking-[-0.02em]">
                Atelier RFQ
              </div>
              <p className="mt-3 max-w-sm text-[14px] leading-relaxed text-[#87867f]">
                Purpose-built RFQ orchestration for interior companies—from team onboarding and three BOQ routes through quote versioning, split-line vendor selection, and price history.
              </p>
            </div>

            <div className="grid grid-cols-2 gap-6 text-[13px] md:col-span-7 sm:grid-cols-3">
              <div>
                <div className="text-[12px] font-semibold text-[#faf9f5]">
                  Workflow lanes
                </div>
                <ul className="mt-3 space-y-2 text-[#87867f]">
                  <li>
                    <button onClick={() => setActiveTab('admin')} className="hover:text-white">
                      Admin & Projects
                    </button>
                  </li>
                  <li>
                    <button onClick={() => setActiveTab('boq')} className="hover:text-white">
                      BOQ Input & Validation
                    </button>
                  </li>
                  <li>
                    <button onClick={() => setActiveTab('purchase')} className="hover:text-white">
                      Purchase & Selection
                    </button>
                  </li>
                </ul>
              </div>
              <div>
                <div className="text-[12px] font-semibold text-[#faf9f5]">
                  External & memory
                </div>
                <ul className="mt-3 space-y-2 text-[#87867f]">
                  <li>
                    <button onClick={() => setActiveTab('vendor')} className="hover:text-white">
                      Vendor Quote Portal
                    </button>
                  </li>
                  <li>
                    <button onClick={() => setActiveTab('history')} className="hover:text-white">
                      Item-wise Price History
                    </button>
                  </li>
                </ul>
              </div>
              <div>
                <div className="text-[12px] font-semibold text-[#faf9f5]">
                  Scope boundary
                </div>
                <p className="mt-3 text-[12px] leading-relaxed text-[#87867f]">
                  PO issuance & invoicing remain in separate external PO software (outside v1.0 scope).
                </p>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-4 pt-6 text-[12px] text-[#87867f]">
            <span>Scope v1.0 · 30 November 2026 baseline</span>
            <span>
              React & TypeScript · Python FastAPI + openpyxl
            </span>
          </div>
        </div>
      </footer>
    </div>
  );
}

export default App;
