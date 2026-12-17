import { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  Building,
  Building2,
  Compass,
  CreditCard,
  FileSpreadsheet,
  History,
  Lock,
  LogOut,
  MessageSquare,
  Scale,
  ShieldCheck,
  Users,
  X,
} from 'lucide-react';
import {
  acceptMemberInvite,
  createProject,
  createUser,
  fetchBootstrap,
  fetchIsolatedClientPortal,
  fetchIsolatedVendorPortal,
  fetchNotifications,
  fetchPriceHistory,
  fetchProject,
  getEngineLabel,
  markAllNotificationsRead,
  markNotificationRead,
  resetBrowserDemo,
  signupWorkspace,
  updateUserPassword,
  updateUserPermissions,
} from './api';
import type {
  AppNotification,
  AuthSession,
  BoqRoute,
  BootstrapPayload,
  ClientPortal,
  IsolatedClientPayload,
  IsolatedVendorPayload,
  PermissionKey,
  PortalMode,
  PriceHistoryEntry,
  ProjectBundle,
  User,
  UserRole,
  WorkspaceTab,
} from './types';
import { defaultPermissionsForRole } from './localEngine';
import { AuthGate } from './components/AuthGate';
import { AtelierLogo } from './components/AtelierLogo';
import { HeaderDropdown } from './components/HeaderDropdown';
import { ThemeToggle } from './components/ThemeToggle';
import { NotificationCenter, fireDesktopNotification } from './components/NotificationCenter';
import { ConfirmDialog } from './components/ConfirmDialog';
import { WorkflowOverview } from './components/WorkflowOverview';
import { AdminWorkspace } from './components/AdminWorkspace';
import { BoqStudio } from './components/BoqStudio';
import { PurchaseWorkspace } from './components/PurchaseWorkspace';
import { VendorPortal } from './components/VendorPortal';
import { VendorHubPortal } from './components/VendorHubPortal';
import { PriceHistoryView } from './components/PriceHistoryView';
import { BillingPortalsView } from './components/BillingPortalsView';
import { ClientPortalView } from './components/ClientPortalView';
import { FounderAccessView } from './components/FounderAccessView';
import { PaywallGate } from './components/PaywallGate';
import { PublicSite, type PublicPage } from './components/PublicSite';

const SESSION_KEY = 'atelier_rfq_session_v1';

type PublicRoute = PublicPage | 'signin' | 'signup';

const TAB_TO_HASH: Record<WorkspaceTab, string> = {
  overview: '#/overview',
  admin: '#/settings',
  boq: '#/boq',
  purchase: '#/rfqs',
  history: '#/price-history',
  billing: '#/billing',
  client_portal: '#/client-portal',
  vendor: '#/vendor-simulator',
  vendor_portal: '#/vendor-portal',
  founder: '#/founder',
};

const HASH_TO_TAB: Record<string, WorkspaceTab> = {
  '#/overview': 'overview',
  '#/settings': 'admin',
  '#/boq': 'boq',
  '#/rfqs': 'purchase',
  '#/price-history': 'history',
  '#/billing': 'billing',
  '#/client-portal': 'client_portal',
  '#/vendor-simulator': 'vendor',
  '#/vendor-portal': 'vendor_portal',
  '#/founder': 'founder',
};

function parseHashRoute(hash: string): {
  publicRoute: PublicRoute;
  planId?: string;
  workspaceTab?: WorkspaceTab;
} {
  const clean = (hash || '').split('?')[0].toLowerCase();
  const queryPart = hash.includes('?') ? hash.split('?')[1] : '';
  const planId = queryPart ? new URLSearchParams(queryPart).get('plan') || undefined : undefined;
  const workspaceTab = HASH_TO_TAB[clean];
  if (clean === '#/features') return { publicRoute: 'features', planId, workspaceTab };
  if (clean === '#/pricing') return { publicRoute: 'pricing', planId, workspaceTab };
  if (clean === '#/signin') return { publicRoute: 'signin', planId, workspaceTab };
  if (clean === '#/signup') return { publicRoute: 'signup', planId, workspaceTab };
  return { publicRoute: 'home', planId, workspaceTab };
}

const ALL_NAV_ITEMS: Array<{
  id: WorkspaceTab;
  label: string;
  icon: typeof Compass;
  roles: UserRole[];
  requiredPerm: PermissionKey;
  anyPerms?: PermissionKey[];
  matchTabs?: WorkspaceTab[];
  superAdminOnly?: boolean;
}> = [
  { id: 'overview', label: 'Overview', icon: Compass, roles: ['Admin', 'Design & Techno-Commercial', 'Purchase'], requiredPerm: 'overview' },
  { id: 'boq', label: 'BOQ & Packages', icon: FileSpreadsheet, roles: ['Admin', 'Design & Techno-Commercial'], requiredPerm: 'boq' },
  { id: 'purchase', label: 'RFQs & Quotes', icon: Scale, roles: ['Admin', 'Purchase'], requiredPerm: 'rfqs' },
  { id: 'history', label: 'Price History', icon: History, roles: ['Admin', 'Design & Techno-Commercial', 'Purchase'], requiredPerm: 'price_history' },
  { id: 'admin', label: 'Studio & Settings', icon: Users, roles: ['Admin'], requiredPerm: 'manage_team', anyPerms: ['manage_team', 'billing'], matchTabs: ['admin', 'billing', 'client_portal'] },
  { id: 'client_portal', label: 'Client Portal', icon: ShieldCheck, roles: ['Client'], requiredPerm: 'client_portal' },
  { id: 'vendor_portal', label: 'Vendor Portal', icon: MessageSquare, roles: ['Vendor'], requiredPerm: 'vendor_portal' },
  { id: 'vendor', label: 'Vendor Simulator', icon: MessageSquare, roles: ['Admin'], requiredPerm: 'overview', superAdminOnly: true },
  { id: 'founder', label: 'Client Access & Revenue', icon: CreditCard, roles: ['Admin'], requiredPerm: 'overview', superAdminOnly: true },
];

function userHasPerm(user: User | undefined | null, perm: PermissionKey): boolean {
  if (!user) return false;
  const perms = user.permissions?.length ? user.permissions : defaultPermissionsForRole(user.role);
  return perms.includes(perm);
}

export function App() {
  const urlParams = useMemo(() => new URLSearchParams(window.location.search), []);
  const portalSlug = urlParams.get('portal');
  const portalToken = urlParams.get('token') || '';
  const vendorToken = urlParams.get('vendor_token');
  const memberInviteToken = urlParams.get('member_invite');

  // Isolated mode states (Client Portal link or Vendor Magic Link)
  const [isolatedClient, setIsolatedClient] = useState<IsolatedClientPayload | null>(null);
  const [isolatedVendor, setIsolatedVendor] = useState<IsolatedVendorPayload | null>(null);
  const [isolatedError, setIsolatedError] = useState<string | null>(null);
  const [isolatedLoading, setIsolatedLoading] = useState(Boolean(portalSlug || vendorToken));

  // Authenticated SaaS workspace state
  const [session, setSession] = useState<AuthSession | null>(() => {
    try {
      const raw = sessionStorage.getItem(SESSION_KEY);
      return raw ? (JSON.parse(raw) as AuthSession) : null;
    } catch {
      return null;
    }
  });
  const [data, setData] = useState<BootstrapPayload | null>(null);
  const [hashState, setHashState] = useState(() => parseHashRoute(window.location.hash));
  const [activeTab, setActiveTabState] = useState<WorkspaceTab>(
    () => parseHashRoute(window.location.hash).workspaceTab || 'overview',
  );
  const [boqRoute, setBoqRoute] = useState<BoqRoute>('excel');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [engineMode, setEngineMode] = useState<'fastapi' | 'browser'>('browser');
  const [previewPortal, setPreviewPortal] = useState<ClientPortal | null>(null);
  const [inviteEmail, setInviteEmail] = useState<string>('');
  const [inviteNotice, setInviteNotice] = useState<string | null>(null);

  // Super-Admin "+ New Studio" modal
  const [showSignup, setShowSignup] = useState(false);
  const [orgName, setOrgName] = useState('');
  const [adminName, setAdminName] = useState('');
  const [signupEmail, setSignupEmail] = useState('');
  const [signupPassword, setSignupPassword] = useState('atelier2026');
  const [signupPlan, setSignupPlan] = useState('multi_studio');
  const [signupMode, setSignupMode] = useState<PortalMode>('multi_client');
  const [signingUp, setSigningUp] = useState(false);

  // In-App & Out-of-App Desktop Notifications state
  const [notifications, setNotifications] = useState<AppNotification[]>([]);
  const [toastNotif, setToastNotif] = useState<AppNotification | null>(null);
  const [vendorPortalSubTab, setVendorPortalSubTab] = useState<'rfqs' | 'pos'>('rfqs');
  const [confirmResetOpen, setConfirmResetOpen] = useState(false);
  const [draftRfqRequest, setDraftRfqRequest] = useState<{
    packageIds: string[];
    title?: string;
    nonce: number;
  } | null>(null);
  const seenNotifIdsRef = useRef<Set<string>>(new Set());
  const notifBootstrappedRef = useRef(false);
  const activeProjectIdRef = useRef<string | undefined>(undefined);
  activeProjectIdRef.current = data?.active_project?.project.id;

  const syncNotifications = async (orgId: string, userId: string, role: string, announceNew: boolean) => {
    try {
      const list = await fetchNotifications(orgId, userId, role);
      setNotifications(list);
      if (!notifBootstrappedRef.current) {
        list.forEach((n) => seenNotifIdsRef.current.add(n.id));
        notifBootstrappedRef.current = true;
        return;
      }
      const unseen = list.filter((n) => !n.is_read && !seenNotifIdsRef.current.has(n.id));
      list.forEach((n) => seenNotifIdsRef.current.add(n.id));
      if (announceNew && unseen.length > 0) {
        const latest = unseen[0];
        setToastNotif(latest);
        fireDesktopNotification(latest.title, latest.message);
        setTimeout(() => setToastNotif((cur) => (cur?.id === latest.id ? null : cur)), 6500);
        // Refresh active project bundle so PO status ("Vendor Acknowledged") updates live
        try {
          const fresh = await fetchBootstrap(orgId, activeProjectIdRef.current);
          setData(fresh);
        } catch {
          // Ignore refresh race
        }
      }
    } catch {
      // Ignore transient polling failures
    }
  };

  useEffect(() => {
    const preventNav = (e: DragEvent) => {
      e.preventDefault();
    };
    window.addEventListener('dragover', preventNav);
    window.addEventListener('drop', preventNav);
    return () => {
      window.removeEventListener('dragover', preventNav);
      window.removeEventListener('drop', preventNav);
    };
  }, []);

  useEffect(() => {
    notifBootstrappedRef.current = false;
    seenNotifIdsRef.current.clear();
    if (!session) {
      setNotifications([]);
      return;
    }
    const oid = data?.active_organization?.id || session.org_id;
    const uid = session.user.id;
    const role = session.user.role;
    void syncNotifications(oid, uid, role, false);
    const timer = window.setInterval(() => {
      void syncNotifications(oid, uid, role, true);
    }, 15000);
    return () => window.clearInterval(timer);
  }, [session?.user.id, session?.user.role, data?.active_organization?.id]);

  // 1. Handle Team Member Invite Link (?member_invite=...), Isolated Client Portal, or Vendor Magic Link on mount
  useEffect(() => {
    if (memberInviteToken) {
      try {
        const res = acceptMemberInvite(memberInviteToken);
        setInviteEmail(res.email);
        setInviteNotice(
          `Team invite activated for ${res.orgName} (${res.role}). Sign in with the password shared by your studio admin.`,
        );
        sessionStorage.removeItem(SESSION_KEY);
        setSession(null);
        window.history.replaceState({}, '', `${window.location.pathname}#/signin`);
        setHashState({ publicRoute: 'signin' });
      } catch (err) {
        setInviteNotice((err as Error).message);
      }
      return;
    }
    if (portalSlug) {
      setIsolatedLoading(true);
      fetchIsolatedClientPortal(portalSlug, portalToken)
        .then((res) => {
          setIsolatedClient(res);
          setIsolatedError(null);
        })
        .catch((err) => setIsolatedError((err as Error).message))
        .finally(() => setIsolatedLoading(false));
      return;
    }
    if (vendorToken) {
      setIsolatedLoading(true);
      fetchIsolatedVendorPortal(vendorToken)
        .then((res) => {
          setIsolatedVendor(res);
          setIsolatedError(null);
        })
        .catch((err) => setIsolatedError((err as Error).message))
        .finally(() => setIsolatedLoading(false));
    }
  }, [portalSlug, portalToken, vendorToken]);

  const loadWorkspace = async (orgId: string, projectId?: string) => {
    setLoading(true);
    try {
      setError(null);
      const res = await fetchBootstrap(orgId, projectId);
      setData(res);
      setEngineMode(getEngineLabel());
      if (res.active_project?.project.boq_route) {
        setBoqRoute(res.active_project.project.boq_route);
      }
    } catch (e) {
      setError((e as Error).message || 'Could not load workspace.');
    } finally {
      setLoading(false);
    }
  };

  // 2. Restore session on mount if not in isolated link mode
  useEffect(() => {
    if (!portalSlug && !vendorToken && session && !data) {
      void loadWorkspace(session.org_id);
    }
  }, [portalSlug, vendorToken, session]);

  const setActiveTab = (tab: WorkspaceTab) => {
    setActiveTabState(tab);
    const targetHash = TAB_TO_HASH[tab] || '#/overview';
    if (window.location.hash !== targetHash) {
      window.location.hash = targetHash;
    }
  };

  const navigatePublic = (target: PublicRoute, planId?: string) => {
    const baseHash = target === 'home' ? '#/' : `#/${target}`;
    const nextHash = planId ? `${baseHash}?plan=${encodeURIComponent(planId)}` : baseHash;
    setHashState({ publicRoute: target, planId });
    if (window.location.hash !== nextHash) {
      window.location.hash = nextHash;
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  useEffect(() => {
    const onHashChange = () => {
      const parsed = parseHashRoute(window.location.hash);
      setHashState(parsed);
      if (parsed.workspaceTab) {
        setActiveTabState(parsed.workspaceTab);
      }
    };
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

  const handleAuthenticated = (newSession: AuthSession, bootstrap: BootstrapPayload) => {
    const resolvedUser =
      bootstrap.users.find((u) => u.id === newSession.user.id) || newSession.user;
    const syncedSession: AuthSession = { ...newSession, user: resolvedUser };
    sessionStorage.setItem(SESSION_KEY, JSON.stringify(syncedSession));
    setSession(syncedSession);
    setData(bootstrap);
    setEngineMode(getEngineLabel());
    if (bootstrap.active_project?.project.boq_route) {
      setBoqRoute(bootstrap.active_project.project.boq_route);
    }
    if (resolvedUser.role === 'Vendor' || (userHasPerm(resolvedUser, 'vendor_portal') && !userHasPerm(resolvedUser, 'overview'))) {
      setActiveTab('vendor_portal');
    } else if (resolvedUser.role === 'Client' || (userHasPerm(resolvedUser, 'client_portal') && !userHasPerm(resolvedUser, 'overview'))) {
      setActiveTab('client_portal');
    } else if (resolvedUser.role === 'Design & Techno-Commercial' && userHasPerm(resolvedUser, 'boq')) {
      setActiveTab('boq');
    } else if (resolvedUser.role === 'Purchase' && userHasPerm(resolvedUser, 'rfqs')) {
      setActiveTab('purchase');
    } else if (userHasPerm(resolvedUser, 'overview')) {
      setActiveTab('overview');
    } else {
      const firstPerm = ALL_NAV_ITEMS.find((i) => !i.superAdminOnly && userHasPerm(resolvedUser, i.requiredPerm));
      setActiveTab(firstPerm?.id || 'overview');
    }
  };

  const handleSignOut = () => {
    sessionStorage.removeItem(SESSION_KEY);
    setSession(null);
    setData(null);
    setPreviewPortal(null);
    navigatePublic('home');
  };

  const liveUser = useMemo(
    () => (session ? data?.users.find((u) => u.id === session.user.id) || session.user : null),
    [session, data?.users],
  );

  const visibleNavItems = useMemo(() => {
    if (!session) return [];
    if (session.mode === 'super_admin') return ALL_NAV_ITEMS;
    return ALL_NAV_ITEMS.filter((item) => {
      if (item.superAdminOnly) return false;
      if (item.id === 'client_portal' && userHasPerm(liveUser, 'manage_team')) return false;
      if (item.anyPerms) return item.anyPerms.some((p) => userHasPerm(liveUser, p));
      return userHasPerm(liveUser, item.requiredPerm);
    });
  }, [session, liveUser]);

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
    if (session?.mode !== 'super_admin') return;
    setPreviewPortal(null);
    const updatedSession = { ...session, org_id: orgId };
    sessionStorage.setItem(SESSION_KEY, JSON.stringify(updatedSession));
    setSession(updatedSession);
    await loadWorkspace(orgId);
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
  };

  const handleCreateUser = async (payload: {
    name: string;
    email: string;
    role: string;
    specialty: string;
    company: string;
    password?: string;
    permissions?: PermissionKey[];
  }) => {
    const orgId = data?.active_organization.id || 'org-meridian';
    const user = await createUser({ ...payload, org_id: orgId });
    setData((prev) => (prev ? { ...prev, users: [...prev.users, user] } : prev));
  };

  const handleUpdateUserPassword = async (userId: string, password: string) => {
    await updateUserPassword(userId, password);
  };

  const handleUpdateUserPermissions = async (
    userId: string,
    permissions: PermissionKey[],
  ) => {
    const updated = await updateUserPermissions(userId, permissions);
    setData((prev) =>
      prev
        ? { ...prev, users: prev.users.map((u) => (u.id === userId ? updated : u)) }
        : prev,
    );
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
      const res = await signupWorkspace({
        org_name: orgName,
        admin_name: adminName,
        email: signupEmail,
        password: signupPassword,
        plan_id: signupPlan,
        portal_mode: signupMode,
      });
      setData(res.bootstrap);
      if (session) {
        const updatedSession: AuthSession = {
          ...session,
          org_id: res.bootstrap.active_organization.id,
        };
        sessionStorage.setItem(SESSION_KEY, JSON.stringify(updatedSession));
        setSession(updatedSession);
      }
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

  // --- ISOLATED CLIENT PORTAL VIEW (?portal=<slug>&token=<token>) ---
  if (portalSlug) {
    if (isolatedLoading) {
      return (
        <div className="flex min-h-screen items-center justify-center bg-[#ffffff] text-[#5e5d59]">
          Loading dedicated Client Portal...
        </div>
      );
    }
    if (isolatedError || !isolatedClient) {
      return (
        <div className="flex min-h-screen items-center justify-center bg-[#faebd7] p-6">
          <div className="max-w-md rounded-2xl border border-[#c13515]/30 bg-white p-8 text-center surface-float">
            <Lock className="mx-auto h-8 w-8 text-[#c13515]" />
            <h1 className="mt-4 text-[22px] font-semibold text-[#141413]">
              Client Portal Access Denied
            </h1>
            <p className="mt-2 text-[14px] text-[#5e5d59]">
              {isolatedError || 'Invalid or expired Client Portal link. Request an updated link from your interior studio.'}
            </p>
            <button
              type="button"
              onClick={() => {
                window.location.href = window.location.pathname;
              }}
              className="pressable mt-6 inline-flex h-10 items-center justify-center rounded-full bg-[#141413] px-5 text-[13px] font-medium text-white hover:bg-[#30302e]"
            >
              Return to Atelier Sign In
            </button>
          </div>
        </div>
      );
    }
    return (
      <div className="min-h-screen bg-[#faebd7] text-[#141413]">
        <header className="frosted-subnav sticky top-0 z-30 border-b border-[#e5e5e5]">
          <div className="mx-auto flex h-16 max-w-[1160px] items-center justify-between px-4 sm:px-8">
            <div className="flex items-center gap-3">
              <AtelierLogo size={24} showWordmark={false} />
              <span className="text-[15px] font-semibold text-[#141413]">{isolatedClient.organization.name}</span>
              <span className="text-[#c2c0b6]">/</span>
              <span className="text-[13px] text-[#5e5d59]">Client Portal</span>
            </div>
            <div className="flex items-center gap-3">
              <ThemeToggle />
              <span className="rounded-full border border-[#e5e5e5] bg-white px-3.5 py-1 text-[12px] font-medium text-[#30302e]">
                {isolatedClient.portal.client_name}
              </span>
            </div>
          </div>
        </header>
        <main className="mx-auto max-w-[1160px] px-4 pt-8 sm:px-8">
          <ClientPortalView
            isIsolated={true}
            org={isolatedClient.organization}
            portal={isolatedClient.portal}
            bundle={isolatedClient.bundle}
            onIsolatedUpdate={(updated) => setIsolatedClient(updated)}
          />
        </main>
      </div>
    );
  }

  // --- ISOLATED VENDOR PORTAL VIEW (?vendor_token=<token>) ---
  if (vendorToken) {
    if (isolatedLoading) {
      return (
        <div className="flex min-h-screen items-center justify-center bg-[#ffffff] text-[#5e5d59]">
          Verifying Vendor RFQ Invite...
        </div>
      );
    }
    if (isolatedError || !isolatedVendor) {
      return (
        <div className="flex min-h-screen items-center justify-center bg-[#faebd7] p-6">
          <div className="max-w-md rounded-2xl border border-[#c13515]/30 bg-white p-8 text-center surface-float">
            <Lock className="mx-auto h-8 w-8 text-[#c13515]" />
            <h1 className="mt-4 text-[22px] font-semibold text-[#141413]">
              Vendor Link Invalid or Expired
            </h1>
            <p className="mt-2 text-[14px] text-[#5e5d59]">
              {isolatedError || 'Please request a fresh RFQ link from the procurement team.'}
            </p>
            <p className="mt-2 text-[12px] text-[#87867f]">
              Note: On static GitHub Pages mode, vendor invite links open inside the same browser where the RFQ was created.
            </p>
            <button
              type="button"
              onClick={() => {
                window.location.href = window.location.pathname;
              }}
              className="pressable mt-6 inline-flex h-10 items-center justify-center rounded-full bg-[#141413] px-5 text-[13px] font-medium text-white hover:bg-[#30302e]"
            >
              Return to Atelier Sign In
            </button>
          </div>
        </div>
      );
    }
    return (
      <div className="min-h-screen bg-[#faebd7] text-[#141413]">
        <header className="frosted-subnav sticky top-0 z-30 border-b border-[#e5e5e5]">
          <div className="mx-auto flex h-16 max-w-[1160px] items-center justify-between px-4 sm:px-8">
            <div className="flex items-center gap-3">
              <AtelierLogo size={24} showWordmark={false} />
              <span className="text-[15px] font-semibold text-[#141413]">{isolatedVendor.organization.name}</span>
              <span className="text-[#c2c0b6]">/</span>
              <span className="text-[13px] text-[#5e5d59]">Vendor Quote Portal</span>
            </div>
            <div className="flex items-center gap-3">
              <ThemeToggle />
              <span className="font-mono-index rounded-full border border-[#e5e5e5] bg-white px-3.5 py-1 text-[12px] font-medium text-[#141413]">
                {isolatedVendor.rfq_code}
              </span>
            </div>
          </div>
        </header>
        <main className="mx-auto max-w-[1160px] px-4 pt-8 sm:px-8">
          <VendorPortal
            isIsolated={true}
            lockedRfqCode={isolatedVendor.rfq_code}
            lockedVendor={isolatedVendor.vendor}
            bundle={isolatedVendor.bundle}
            users={[isolatedVendor.vendor]}
            onBundleUpdated={(updatedBundle) =>
              setIsolatedVendor((prev) =>
                prev
                  ? {
                      ...prev,
                      bundle: {
                        ...updatedBundle,
                        rfqs: updatedBundle.rfqs
                          .filter((r) => r.rfq_code === prev.rfq_code)
                          .map((r) => ({
                            ...r,
                            quotes: r.quotes.filter((q) => q.vendor_id === prev.vendor.id),
                          })),
                      },
                    }
                  : prev,
              )
            }
          />
        </main>
      </div>
    );
  }

  // --- PUBLIC WEBSITE PAGES & AUTH GATE (Home, Workflow, Pricing, Sign In, Sign Up) ---
  const showPublicWebsite =
    !hashState.workspaceTab &&
    (hashState.publicRoute === 'home' ||
      hashState.publicRoute === 'features' ||
      hashState.publicRoute === 'pricing');

  if (!session) {
    if (hashState.publicRoute === 'signin' || hashState.publicRoute === 'signup') {
      return (
        <AuthGate
          initialView={hashState.publicRoute}
          initialPlanId={hashState.planId}
          initialEmail={inviteEmail}
          initialNotice={inviteNotice}
          onNavigatePublic={(t) => navigatePublic(t)}
          onAuthenticated={handleAuthenticated}
        />
      );
    }
    return (
      <PublicSite
        page={hashState.publicRoute}
        onNavigate={(t, planId) => navigatePublic(t, planId)}
        onAuthenticated={handleAuthenticated}
      />
    );
  }

  if (showPublicWebsite) {
    return (
      <PublicSite
        page={hashState.publicRoute as PublicPage}
        session={session}
        onSignOut={handleSignOut}
        onNavigate={(t, planId) => navigatePublic(t, planId)}
        onAuthenticated={handleAuthenticated}
      />
    );
  }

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

  const isWorkspaceLocked =
    session.mode !== 'super_admin' && Boolean(activeOrg && activeOrg.access_granted !== 1);

  return (
    <div className="flex min-h-screen flex-col bg-[#faebd7] text-[#1d1d1f]">
      {/* Unified Clean Antique-White Header */}
      <header className="frosted-subnav sticky top-0 z-30 border-b border-[#ede6e3]">
        {/* Row 1: Brand, Org/Project Switcher & User Session */}
        <div className="mx-auto flex h-14 max-w-[1280px] items-center justify-between gap-4 px-4 sm:px-8">
          <div className="flex min-w-0 items-center gap-2.5">
            <a href="#/" title="Atelier RFQ Home" className="pressable flex items-center">
              <AtelierLogo size={24} />
            </a>

            {session.mode === 'super_admin' && organizations.length > 0 && activeOrg ? (
              <div className="flex items-center gap-1">
                <span className="text-[#d6ccc8]">/</span>
                <HeaderDropdown
                  ariaLabel="Subscriber Workspace"
                  icon={<Building className="h-3.5 w-3.5 text-[#6a6a6a]" />}
                  value={activeOrg.id}
                  options={organizations.map((o) => ({
                    id: o.id,
                    label: o.name,
                    sub: o.portal_mode === 'multi_client' ? 'Multi-Client Agency' : 'Single-Client',
                  }))}
                  onChange={(id) => void handleSelectOrg(id)}
                />
              </div>
            ) : (
              activeOrg && (
                <div className="hidden items-center gap-2 text-[13px] text-[#6a6a6a] sm:flex">
                  <span className="text-[#d6ccc8]">/</span>
                  <span className="truncate font-medium text-[#1d1d1f]">{activeOrg.name}</span>
                </div>
              )
            )}
          </div>

          <div className="flex items-center gap-3">
            {projects.length > 0 && activeBundle && session.user.role !== 'Vendor' && (
              <div className="hidden md:block">
                <HeaderDropdown
                  ariaLabel="Active Project"
                  icon={<Building2 className="h-3.5 w-3.5 text-[#86868b]" />}
                  value={activeBundle.project.id}
                  options={projects.map((p) => ({
                    id: p.id,
                    label: p.name,
                    sub: `${p.client} · ${p.status}`,
                  }))}
                  onChange={(id) => void handleSelectProject(id)}
                  maxWidthClass="max-w-[220px]"
                />
              </div>
            )}

            {session && activeOrg && (
              <NotificationCenter
                notifications={notifications}
                onMarkRead={(id) => {
                  setNotifications((prev) => prev.map((n) => (n.id === id ? { ...n, is_read: true } : n)));
                  void markNotificationRead(id);
                }}
                onMarkAllRead={() => {
                  setNotifications((prev) => prev.map((n) => ({ ...n, is_read: true })));
                  void markAllNotificationsRead(activeOrg.id, session.user.id, session.user.role);
                }}
                onNavigate={(n) => {
                  if (n.target_tab === 'vendor_portal') {
                    setVendorPortalSubTab('pos');
                    setActiveTab('vendor_portal');
                  } else if (n.target_tab === 'rfqs') {
                    setActiveTab('purchase');
                    void fetchBootstrap(activeOrg.id, activeProjectIdRef.current).then((fresh) => setData(fresh)).catch(() => {});
                  }
                }}
              />
            )}

            {session.mode === 'super_admin' && (
              <button
                type="button"
                onClick={() => setShowSignup(true)}
                className="pressable h-8 rounded-full bg-[#ff385c] px-3.5 text-[12px] font-medium text-white hover:bg-[#e00b41]"
              >
                + New Studio
              </button>
            )}

            <div className="hidden h-4 w-px bg-[#ede6e3] sm:block" />

            <div className="hidden items-center gap-2 text-[12.5px] text-[#1d1d1f] sm:inline-flex">
              <span
                className="flex h-6 w-6 items-center justify-center rounded-full bg-[#1d1d1f] text-[10px] font-semibold text-white dark:bg-[#3a3a42] dark:text-[#f5f5f7]"
              >
                {session.user.avatar_initials}
              </span>
              <span className="font-medium">{session.user.name}</span>
            </div>

            {engineMode === 'browser' && session.mode === 'super_admin' && (
              <button
                type="button"
                onClick={() => setConfirmResetOpen(true)}
                className="hidden text-[12px] font-medium text-[#6a6a6a] hover:text-[#1d1d1f] lg:inline-block"
              >
                Reset
              </button>
            )}

            <ThemeToggle />

            <button
              type="button"
              onClick={handleSignOut}
              title="Sign out"
              className="inline-flex items-center gap-1 text-[12.5px] font-medium text-[#6a6a6a] transition-colors hover:text-[#1d1d1f]"
            >
              <LogOut className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Sign out</span>
            </button>
          </div>
        </div>

        {/* Row 2: Clean Pill Navigation */}
        {!isWorkspaceLocked && (
        <div className="border-t border-[#f3ece9]">
          <div className="mx-auto flex max-w-[1280px] items-center justify-between gap-3 px-4 py-2 sm:px-8">
            <nav className="flex items-center gap-1 overflow-x-auto">
              {visibleNavItems.map((item) => {
                const Icon = item.icon;
                const isActive = item.matchTabs ? item.matchTabs.includes(activeTab) : activeTab === item.id;
                const badgeCount =
                  item.id === 'boq' && activeBundle?.error_report.length
                    ? activeBundle.error_report.length
                    : null;
                return (
                  <a
                    key={item.id}
                    href={TAB_TO_HASH[item.id] || '#/overview'}
                    onClick={() => setActiveTabState(item.id)}
                    className={`pressable relative flex h-8 shrink-0 items-center gap-1.5 rounded-full px-3.5 text-[12.5px] font-medium transition-colors ${
                      isActive
                        ? 'text-[#1d1d1f]'
                        : 'text-[#6a6a6a] hover:bg-[#f9f4f2] hover:text-[#1d1d1f]'
                    }`}
                  >
                    {isActive && (
                      <motion.span
                        layoutId="navPill"
                        transition={{ type: 'spring', stiffness: 450, damping: 36 }}
                        className="absolute inset-0 rounded-full bg-[#f3ece9]"
                      />
                    )}
                    <Icon className="relative z-10 h-3.5 w-3.5" />
                    <span className="relative z-10">{item.label}</span>
                    {badgeCount !== null && (
                      <span className="relative z-10 rounded-full bg-[#c13515] px-1.5 py-0.5 text-[10px] font-semibold leading-none text-white">
                        {badgeCount}
                      </span>
                    )}
                  </a>
                );
              })}
            </nav>

            {activeOrg && activePlan && (
              <div className="hidden shrink-0 items-center gap-1.5 text-[12px] font-medium text-[#6a6a6a] lg:inline-flex">
                <span
                  className={`h-1.5 w-1.5 rounded-full ${
                    activeOrg.access_granted === 1 ? 'bg-[#1b6b46]' : 'bg-[#c13515]'
                  }`}
                />
                {activePlan.name}
                {activeOrg.access_granted !== 1 && (
                  <span className="text-[#c13515]">· Pending Access</span>
                )}
              </div>
            )}
          </div>
        </div>
        )}
      </header>

      {/* Main Content Column */}
      <main className="mx-auto w-full max-w-[1280px] flex-1 px-4 pt-8 sm:px-8">
        {loading || !data ? (
          <div className="space-y-6 py-12">
            <div className="h-10 w-2/3 animate-pulse rounded-xl bg-[#f0f0f0]" />
            <div className="h-48 w-full animate-pulse rounded-2xl bg-[#f7f7f7]" />
          </div>
        ) : error ? (
          <div className="rounded-2xl border border-[#c13515]/30 bg-[#fef2f2] p-8">
            <h2 className="text-[18px] font-semibold text-[#c13515]">Workspace Error</h2>
            <p className="mt-1 text-[14px] text-[#7f1d1d]">{error}</p>
            <button
              onClick={() => void loadWorkspace(session.org_id)}
              className="pressable mt-4 rounded-full bg-[#141413] px-5 py-2 text-[13px] font-medium text-white"
            >
              Retry
            </button>
          </div>
        ) : isWorkspaceLocked && activeOrg ? (
          <PaywallGate
            org={activeOrg}
            plans={data?.plans ?? []}
            payments={data?.payments ?? []}
            userEmail={session.user.email}
            onUnlocked={(updated) => setData(updated)}
            onSignOut={handleSignOut}
          />
        ) : (
          <AnimatePresence mode="wait">
            <motion.div
              key={`${activeOrg?.id}-${activeTab}`}
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
            >
              {(session.mode === 'super_admin' ||
                userHasPerm(liveUser, 'manage_team') ||
                userHasPerm(liveUser, 'billing')) &&
                (activeTab === 'admin' || activeTab === 'billing' || activeTab === 'client_portal') && (
                  <div className="mb-8 flex flex-wrap items-center justify-between gap-3 border-b border-[#e5e5e5] pb-4">
                    <div className="inline-flex flex-wrap gap-1 rounded-full border border-[#e5e5e5] bg-[#f7f7f7] p-1">
                      {(session.mode === 'super_admin' || userHasPerm(liveUser, 'manage_team')) && (
                        <button
                          type="button"
                          onClick={() => setActiveTab('admin')}
                          className={`pressable inline-flex items-center gap-1.5 rounded-full px-4 py-1.5 text-[12.5px] font-medium ${
                            activeTab === 'admin'
                              ? 'bg-[#141413] text-white'
                              : 'text-[#5e5d59] hover:text-[#141413]'
                          }`}
                        >
                          <Users className="h-3.5 w-3.5" />
                          Projects, Team & Permissions
                        </button>
                      )}
                      {(session.mode === 'super_admin' || userHasPerm(liveUser, 'billing')) && (
                        <button
                          type="button"
                          onClick={() => setActiveTab('billing')}
                          className={`pressable inline-flex items-center gap-1.5 rounded-full px-4 py-1.5 text-[12.5px] font-medium ${
                            activeTab === 'billing'
                              ? 'bg-[#141413] text-white'
                              : 'text-[#5e5d59] hover:text-[#141413]'
                          }`}
                        >
                          <CreditCard className="h-3.5 w-3.5" />
                          Plan & Client Portals
                        </button>
                      )}
                      {activeOrg?.portal_mode === 'multi_client' &&
                        (session.mode === 'super_admin' || userHasPerm(liveUser, 'client_portal')) && (
                        <button
                          type="button"
                          onClick={() => setActiveTab('client_portal')}
                          className={`pressable inline-flex items-center gap-1.5 rounded-full px-4 py-1.5 text-[12.5px] font-medium ${
                            activeTab === 'client_portal'
                              ? 'bg-[#141413] text-white'
                              : 'text-[#5e5d59] hover:text-[#141413]'
                          }`}
                        >
                          <ShieldCheck className="h-3.5 w-3.5" />
                          Client Portal View
                        </button>
                      )}
                    </div>
                    <span className="text-[12px] text-[#5e5d59]">
                      Business administration, employee permissions & portal controls
                    </span>
                  </div>
                )}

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
                  orgId={activeOrg?.id}
                  orgName={activeOrg?.name}
                  users={users}
                  projects={projects}
                  activeBundle={activeBundle}
                  onSelectProject={handleSelectProject}
                  onCreateProject={handleCreateProject}
                  onCreateUser={handleCreateUser}
                  onUpdateUserPassword={handleUpdateUserPassword}
                  onUpdateUserPermissions={handleUpdateUserPermissions}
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
                  onCreateRfqFromPackages={(packageIds, title) => {
                    setDraftRfqRequest({ packageIds, title, nonce: Date.now() });
                    setActiveTab('purchase');
                  }}
                />
              )}
              {activeTab === 'purchase' && (
                <PurchaseWorkspace
                  bundle={activeBundle}
                  users={users}
                  draftRfqRequest={draftRfqRequest}
                  onClearDraftRfq={() => setDraftRfqRequest(null)}
                  onBundleUpdated={(b) => {
                    void handleBundleUpdated(b);
                    if (activeOrg && session) {
                      void syncNotifications(activeOrg.id, session.user.id, session.user.role, true);
                    }
                  }}
                  onPoIssued={() => {
                    if (activeOrg && session) {
                      void syncNotifications(activeOrg.id, session.user.id, session.user.role, true);
                    }
                  }}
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
              {activeTab === 'vendor_portal' && activeOrg && liveUser && (
                <VendorHubPortal
                  orgId={activeOrg.id}
                  orgName={activeOrg.name}
                  vendorUser={liveUser}
                  initialSubTab={vendorPortalSubTab}
                  onQuoteSubmitted={() => void loadWorkspace(activeOrg.id)}
                  onPoAcknowledged={() => {
                    void loadWorkspace(activeOrg.id);
                    if (session) {
                      void syncNotifications(activeOrg.id, session.user.id, session.user.role, true);
                    }
                  }}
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
                  payments={data?.payments ?? []}
                  auditLogs={data?.audit_logs ?? []}
                  onBootstrapUpdate={(updated) => setData(updated)}
                  onPreviewClientPortal={(cp) => {
                    const url = `${window.location.origin}${window.location.pathname}?portal=${encodeURIComponent(cp.portal_slug)}&token=${encodeURIComponent(cp.access_token)}`;
                    window.open(url, '_blank');
                  }}
                  onOpenSignup={() => setShowSignup(true)}
                />
              )}
              {activeTab === 'founder' && session.mode === 'super_admin' && (
                <FounderAccessView
                  plans={data?.plans ?? []}
                  onSwitchToOrg={(orgId) => {
                    void handleSelectOrg(orgId);
                    setActiveTab('overview');
                  }}
                  onOverviewSynced={() => {
                    if (activeOrg) void loadWorkspace(activeOrg.id);
                  }}
                />
              )}
            </motion.div>
          </AnimatePresence>
        )}
      </main>

      {/* Super-Admin New Subscriber Onboarding Modal */}
      {showSignup && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <form
            onSubmit={handleSignupSubmit}
            className="w-full max-w-lg rounded-2xl border border-[#e5e5e5] bg-[#ffffff] p-6 md:p-8 surface-float"
          >
            <div className="flex items-start justify-between border-b border-[#e5e5e5] pb-4">
              <div>
                <h2 className="text-[22px] font-semibold text-[#141413]">
                  Provision Subscriber Workspace
                </h2>
                <p className="mt-0.5 text-[13px] text-[#5e5d59]">
                  Launch in Multi-Client Agency mode or Single-Client Dedicated mode.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowSignup(false)}
                className="rounded-full p-1.5 text-[#5e5d59] hover:bg-[#f0f0f0]"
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
                  className="mt-1 h-10 w-full rounded-lg border border-[#e5e5e5] bg-white px-3 text-[14px] outline-none focus:border-[#141413]"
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
                    className="mt-1 h-10 w-full rounded-lg border border-[#e5e5e5] bg-white px-3 text-[14px] outline-none focus:border-[#141413]"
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
                    className="mt-1 h-10 w-full rounded-lg border border-[#e5e5e5] bg-white px-3 text-[14px] outline-none focus:border-[#141413]"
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
                    className="mt-1 h-10 w-full rounded-lg border border-[#e5e5e5] bg-white px-3 text-[13px] outline-none"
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
                    className="mt-1 h-10 w-full rounded-lg border border-[#e5e5e5] bg-white px-3 text-[13px] outline-none disabled:opacity-60"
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
                  className="mt-1 h-10 w-full rounded-lg border border-[#e5e5e5] bg-white px-3 text-[14px] outline-none"
                />
              </div>

              <button
                type="submit"
                disabled={signingUp}
                className="pressable h-11 w-full rounded-full bg-[#ff385c] text-[14px] font-medium text-white hover:bg-[#e00b41]"
              >
                {signingUp ? 'Provisioning Workspace...' : 'Create Workspace (Checkout Required)'}
              </button>
            </div>
          </form>
        </div>
      )}

      {toastNotif && (
        <div
          role="status"
          onClick={() => {
            if (!toastNotif.is_read) {
              setNotifications((prev) => prev.map((n) => (n.id === toastNotif.id ? { ...n, is_read: true } : n)));
              void markNotificationRead(toastNotif.id);
            }
            if (toastNotif.target_tab === 'vendor_portal') {
              setVendorPortalSubTab('pos');
              setActiveTab('vendor_portal');
            } else if (toastNotif.target_tab === 'rfqs') {
              setActiveTab('purchase');
              if (activeOrg) {
                void fetchBootstrap(activeOrg.id, activeProjectIdRef.current).then((fresh) => setData(fresh)).catch(() => {});
              }
            }
            setToastNotif(null);
          }}
          className="dark-band fixed right-5 bottom-5 z-50 max-w-sm cursor-pointer rounded-2xl border border-[#2c2c30] bg-[#141413] p-4 text-white shadow-2xl transition hover:scale-[1.01]"
        >
          <div className="flex items-start justify-between gap-3">
            <div>
              <div className="text-[11px] font-semibold uppercase tracking-wide text-[#ff385c]">
                New Notification
              </div>
              <div className="mt-0.5 text-[13.5px] font-semibold">{toastNotif.title}</div>
              <p className="mt-1 text-[12px] leading-relaxed text-[#e5e5e5]">{toastNotif.message}</p>
            </div>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setToastNotif(null);
              }}
              className="rounded-full p-1 text-[#b0aea5] hover:text-white"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* Reset Demo Confirmation */}
      <ConfirmDialog
        open={confirmResetOpen}
        title="Reset Browser Demo Data?"
        description="This clears any local projects, BOQs, quotes, Purchase Orders, and notifications saved in this browser and restores the initial seed workspace."
        confirmLabel="Reset All Data"
        tone="danger"
        onCancel={() => setConfirmResetOpen(false)}
        onConfirm={() => {
          setData(resetBrowserDemo());
          setConfirmResetOpen(false);
        }}
      />

      {/* Anthropic Near-Black Editorial Footer */}
      <footer className="dark-band mt-auto bg-[#141413] text-[#ffffff]">
        <div className="mx-auto max-w-[1280px] px-4 py-10 sm:px-8">
          <div className="flex flex-wrap items-center justify-between gap-4 text-[12px] text-[#87867f]">
            <span>Atelier RFQ · Interior Procurement & Rate Intelligence</span>
            <span>Purchase Orders are issued in your external accounting software</span>
          </div>
        </div>
      </footer>
    </div>
  );
}

export default App;
