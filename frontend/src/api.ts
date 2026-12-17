import type {
  AppNotification,
  BootstrapPayload,
  CheckoutSessionResult,
  FounderOverviewPayload,
  IsolatedClientPayload,
  IsolatedVendorPayload,
  PaymentRecord,
  PermissionKey,
  PortalMode,
  PriceHistoryEntry,
  ProjectBundle,
  PurchaseOrder,
  QuoteChannel,
  User,
  VendorRfqOverview,
} from './types';
import {
  localAcceptMemberInvite,
  localAcknowledgePo,
  localApproveClientPortal,
  localApproveIsolatedClientPortal,
  localBillingCheckout,
  localBootstrap,
  localCopyPastePackage,
  localCreateClientPortal,
  localCreateMemberInviteToken,
  localCreatePackagesFromBoq,
  localCreateProject,
  localCreateRfq,
  localCreateUser,
  localCreateVendorToken,
  localDownloadBoqTemplate,
  localDownloadInvoicePdf,
  localDownloadPoExcel,
  localDownloadPoPdf,
  localDownloadRfqExcel,
  localFetchPriceHistory,
  localForgotPassword,
  localFounderOverview,
  localFounderProvisionClient,
  localFounderUpdateOrgAccess,
  localGetIsolatedClientPortal,
  localGetIsolatedVendorPortal,
  localGetNotifications,
  localGetProject,
  localGetPurchaseOrders,
  localMarkAllNotificationsRead,
  localMarkNotificationRead,
  localGetVendorAllRfqs,
  localGoogleSignIn,
  localLogin,
  localResetPassword,
  localRevalidateBoq,
  localSelectVendors,
  localSignup,
  localSubmitQuote,
  localUpdateSubscription,
  localUpdateUserPassword,
  localUpdateUserPermissions,
  localUploadAiBoq,
  localUploadExcelBoq,
  localUploadQuoteExcel,
  localVerifyPayment,
  resetLocalDemoData,
} from './localEngine';

const API_OVERRIDE_KEY = 'atelier_custom_api_url';
const DEFAULT_CLOUD_API = 'https://atelier-65tl.onrender.com';

function resolveApiBase(): { base: string; isRemoteConfigured: boolean; forceBrowser: boolean } {
  if (typeof window !== 'undefined') {
    const paramApi = new URLSearchParams(window.location.search).get('api');
    if (paramApi !== null) {
      const cleaned = paramApi.trim().replace(/\/+$/, '');
      if (cleaned) {
        localStorage.setItem(API_OVERRIDE_KEY, cleaned);
      } else {
        localStorage.removeItem(API_OVERRIDE_KEY);
      }
    }
    const storedOverride = localStorage.getItem(API_OVERRIDE_KEY)?.trim().replace(/\/+$/, '');
    if (storedOverride === 'local') {
      return { base: '/api', isRemoteConfigured: false, forceBrowser: true };
    }
    if (storedOverride) {
      return { base: `${storedOverride}/api`, isRemoteConfigured: true, forceBrowser: false };
    }
  }
  const envUrl = (import.meta.env.VITE_API_BASE_URL as string | undefined)?.trim().replace(/\/+$/, '');
  if (envUrl) {
    return { base: `${envUrl}/api`, isRemoteConfigured: true, forceBrowser: false };
  }
  if (typeof window !== 'undefined' && window.location.hostname.endsWith('github.io')) {
    return { base: `${DEFAULT_CLOUD_API}/api`, isRemoteConfigured: true, forceBrowser: false };
  }
  return { base: '/api', isRemoteConfigured: false, forceBrowser: false };
}

const {
  base: BASE,
  isRemoteConfigured: HAS_REMOTE_API,
  forceBrowser: FORCE_BROWSER_MODE,
} = resolveApiBase();

let detectedBackend: boolean | null = null;
let warmupPromise: Promise<boolean> | null = null;

async function probeHealth(): Promise<boolean> {
  if (FORCE_BROWSER_MODE) {
    detectedBackend = false;
    return false;
  }
  if (
    !HAS_REMOTE_API &&
    typeof window !== 'undefined' &&
    window.location.hostname.endsWith('github.io')
  ) {
    detectedBackend = false;
    return false;
  }
  const attempts = HAS_REMOTE_API ? 2 : 1;
  for (let i = 0; i < attempts; i++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), HAS_REMOTE_API ? 25000 : 1200);
    try {
      const res = await fetch(`${BASE}/health`, { signal: controller.signal });
      const ct = res.headers.get('content-type') || '';
      const ok = res.ok && ct.includes('application/json');
      if (ok) {
        detectedBackend = true;
        return true;
      }
    } catch {
      // retry once if remote API is waking from cold start
    } finally {
      clearTimeout(timer);
    }
    if (i < attempts - 1) {
      await new Promise((r) => setTimeout(r, 1500));
    }
  }
  // Lock to browser engine for this session so reads & writes never split across localStorage and cloud DB
  detectedBackend = false;
  return false;
}

if (typeof window !== 'undefined' && HAS_REMOTE_API) {
  warmupPromise = probeHealth();
}

export async function isBackendAvailable(): Promise<boolean> {
  if (detectedBackend === true) return true;
  if (detectedBackend === false) return false;
  if (warmupPromise) {
    const ok = await warmupPromise;
    warmupPromise = null;
    if (ok || !HAS_REMOTE_API) return ok;
  }
  return probeHealth();
}

export function getEngineLabel(): 'fastapi' | 'browser' {
  return detectedBackend ? 'fastapi' : 'browser';
}

async function handleJson<T>(res: Response): Promise<T> {
  if (!res.ok) {
    let msg = `Request failed (${res.status})`;
    try {
      const data = await res.json();
      if (data?.detail) msg = String(data.detail);
    } catch {
      // fallback
    }
    throw new Error(msg);
  }
  return res.json() as Promise<T>;
}

export async function fetchBootstrap(orgId?: string, projectId?: string): Promise<BootstrapPayload> {
  if (!(await isBackendAvailable())) {
    return localBootstrap(orgId, projectId);
  }
  const params = new URLSearchParams();
  if (orgId) params.set('org_id', orgId);
  if (projectId) params.set('project_id', projectId);
  const qs = params.toString() ? `?${params.toString()}` : '';
  const res = await fetch(`${BASE}/bootstrap${qs}`);
  return handleJson<BootstrapPayload>(res);
}

export async function signupWorkspace(payload: {
  org_name: string;
  admin_name: string;
  email: string;
  password: string;
  plan_id: string;
  portal_mode: PortalMode;
}): Promise<{ user: User; bootstrap: BootstrapPayload; token?: string }> {
  if (!(await isBackendAvailable())) {
    return localSignup(payload);
  }
  const res = await fetch(`${BASE}/auth/signup`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  return handleJson<{ token: string; user: User; bootstrap: BootstrapPayload }>(res);
}

export async function loginWorkspace(
  email: string,
  password: string,
): Promise<{ user: User; bootstrap: BootstrapPayload; token?: string }> {
  if (!(await isBackendAvailable())) {
    return localLogin(email, password);
  }
  const res = await fetch(`${BASE}/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password }),
  });
  return handleJson<{ token: string; user: User; bootstrap: BootstrapPayload }>(res);
}

export async function forgotPassword(
  email: string,
): Promise<{ sent: boolean; mode: string; reset_token: string; preview_code?: string }> {
  if (!(await isBackendAvailable())) {
    return localForgotPassword(email);
  }
  const res = await fetch(`${BASE}/auth/forgot-password`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email }),
  });
  return handleJson(res);
}

export async function resetPassword(payload: {
  email: string;
  reset_token: string;
  code: string;
  new_password: string;
}): Promise<{ user: User; bootstrap: BootstrapPayload; token?: string }> {
  if (!(await isBackendAvailable())) {
    return localResetPassword(payload.email, payload.code, payload.new_password);
  }
  const res = await fetch(`${BASE}/auth/reset-password`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  return handleJson<{ token: string; user: User; bootstrap: BootstrapPayload }>(res);
}

export async function googleSignIn(payload: {
  id_token?: string;
  email?: string;
  name?: string;
  org_name?: string;
  plan_id?: string;
  portal_mode?: PortalMode;
}): Promise<{ user: User; bootstrap: BootstrapPayload; token?: string }> {
  if (!(await isBackendAvailable())) {
    return localGoogleSignIn({
      email: payload.email || '',
      name: payload.name || '',
      org_name: payload.org_name,
      plan_id: payload.plan_id,
      portal_mode: payload.portal_mode,
    });
  }
  const res = await fetch(`${BASE}/auth/google`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  return handleJson<{ token: string; user: User; bootstrap: BootstrapPayload }>(res);
}

export async function fetchIsolatedClientPortal(
  slug: string,
  token: string,
): Promise<IsolatedClientPayload> {
  if (!(await isBackendAvailable())) {
    return localGetIsolatedClientPortal(slug, token);
  }
  const res = await fetch(
    `${BASE}/client-portal/${encodeURIComponent(slug)}?token=${encodeURIComponent(token)}`,
  );
  return handleJson<IsolatedClientPayload>(res);
}

export async function approveIsolatedClientPortal(
  slug: string,
  token: string,
  note: string,
): Promise<IsolatedClientPayload> {
  if (!(await isBackendAvailable())) {
    return localApproveIsolatedClientPortal(slug, token, note);
  }
  const res = await fetch(`${BASE}/client-portal/${encodeURIComponent(slug)}/approve`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ token, note }),
  });
  return handleJson<IsolatedClientPayload>(res);
}

export async function createVendorMagicLink(
  rfqId: string,
  vendorId: string,
  channel: 'Email' | 'WhatsApp' = 'Email',
): Promise<{ vendor_magic_token: string; mode: string }> {
  if (!(await isBackendAvailable())) {
    return {
      vendor_magic_token: localCreateVendorToken(rfqId, vendorId),
      mode: 'browser_static_link',
    };
  }
  const res = await fetch(`${BASE}/rfqs/${encodeURIComponent(rfqId)}/dispatch`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ vendor_id: vendorId, channel }),
  });
  const data = await handleJson<{ dispatch: { mode: string }; vendor_magic_token: string }>(res);
  return { vendor_magic_token: data.vendor_magic_token, mode: data.dispatch.mode };
}

export async function fetchIsolatedVendorPortal(token: string): Promise<IsolatedVendorPayload> {
  if (!(await isBackendAvailable())) {
    return localGetIsolatedVendorPortal(token);
  }
  const res = await fetch(`${BASE}/vendor-link/${encodeURIComponent(token)}`);
  return handleJson<IsolatedVendorPayload>(res);
}

export async function updateSubscription(
  orgId: string,
  payload: { plan_id: string; portal_mode: PortalMode; brand_color: string; custom_domain: string },
): Promise<BootstrapPayload> {
  if (!(await isBackendAvailable())) {
    return localUpdateSubscription(orgId, payload);
  }
  const res = await fetch(`${BASE}/orgs/${encodeURIComponent(orgId)}/subscription`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  return handleJson<BootstrapPayload>(res);
}

export async function createBillingCheckout(payload: {
  org_id: string;
  plan_id: string;
  currency: 'INR' | 'USD';
  provider: 'razorpay' | 'stripe' | 'upi_manual';
  success_url?: string;
}): Promise<CheckoutSessionResult> {
  if (!(await isBackendAvailable())) {
    return localBillingCheckout(payload);
  }
  const res = await fetch(`${BASE}/billing/checkout`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  return handleJson<CheckoutSessionResult>(res);
}

export async function verifyBillingPayment(payload: {
  payment_id: string;
  transaction_ref?: string;
  mode: 'instant_gateway' | 'utr_review';
}): Promise<{ payment: PaymentRecord; bootstrap: BootstrapPayload }> {
  if (!(await isBackendAvailable())) {
    return localVerifyPayment(payload);
  }
  const res = await fetch(`${BASE}/billing/verify-payment`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  return handleJson<{ payment: PaymentRecord; bootstrap: BootstrapPayload }>(res);
}

export async function fetchFounderOverview(): Promise<FounderOverviewPayload> {
  if (!(await isBackendAvailable())) {
    return localFounderOverview();
  }
  const res = await fetch(`${BASE}/founder/overview`);
  return handleJson<FounderOverviewPayload>(res);
}

export async function founderUpdateOrgAccess(
  orgId: string,
  payload: { grant: boolean; plan_id?: string; payment_reference?: string; note?: string },
): Promise<FounderOverviewPayload> {
  if (!(await isBackendAvailable())) {
    return localFounderUpdateOrgAccess(orgId, payload);
  }
  const res = await fetch(`${BASE}/founder/orgs/${encodeURIComponent(orgId)}/access`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  return handleJson<FounderOverviewPayload>(res);
}

export async function founderProvisionClient(payload: {
  org_name: string;
  admin_name: string;
  email: string;
  password: string;
  plan_id: string;
  portal_mode: PortalMode;
  grant_immediately: boolean;
  payment_reference?: string;
}): Promise<FounderOverviewPayload> {
  if (!(await isBackendAvailable())) {
    return localFounderProvisionClient(payload);
  }
  const res = await fetch(`${BASE}/founder/provision-client`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  return handleJson<FounderOverviewPayload>(res);
}

export async function createClientPortal(
  orgId: string,
  payload: {
    project_id: string;
    client_name: string;
    show_vendor_names: boolean;
    show_unit_rates: boolean;
    allow_client_approval: boolean;
  },
): Promise<BootstrapPayload> {
  if (!(await isBackendAvailable())) {
    return localCreateClientPortal(orgId, payload);
  }
  const res = await fetch(`${BASE}/orgs/${encodeURIComponent(orgId)}/client-portals`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  return handleJson<BootstrapPayload>(res);
}

export async function approveClientPortal(
  slug: string,
  token: string,
  note: string,
  orgId?: string,
  projectId?: string,
): Promise<BootstrapPayload> {
  if (!(await isBackendAvailable())) {
    return localApproveClientPortal(slug, note);
  }
  const res = await fetch(`${BASE}/client-portal/${encodeURIComponent(slug)}/approve`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ token, note }),
  });
  await handleJson(res);
  return fetchBootstrap(orgId, projectId);
}

export async function fetchProject(projectId: string): Promise<ProjectBundle> {
  if (!(await isBackendAvailable())) {
    return localGetProject(projectId);
  }
  const res = await fetch(`${BASE}/projects/${encodeURIComponent(projectId)}`);
  return handleJson<ProjectBundle>(res);
}

export async function createUser(payload: {
  name: string;
  email: string;
  role: string;
  specialty: string;
  company: string;
  phone?: string;
  password?: string;
  permissions?: PermissionKey[];
  org_id?: string;
}): Promise<User> {
  if (!(await isBackendAvailable())) {
    return localCreateUser(payload);
  }
  const res = await fetch(`${BASE}/users`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  return handleJson<User>(res);
}

export async function updateUserPermissions(
  userId: string,
  permissions: PermissionKey[],
): Promise<User> {
  if (!(await isBackendAvailable())) {
    return localUpdateUserPermissions(userId, permissions);
  }
  const res = await fetch(`${BASE}/users/${encodeURIComponent(userId)}/permissions`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ permissions }),
  });
  return handleJson<User>(res);
}

export async function fetchVendorAllRfqs(orgId = 'org-meridian'): Promise<VendorRfqOverview[]> {
  if (!(await isBackendAvailable())) {
    return localGetVendorAllRfqs(orgId);
  }
  const res = await fetch(`${BASE}/vendor/rfqs?org_id=${encodeURIComponent(orgId)}`);
  return handleJson<VendorRfqOverview[]>(res);
}

export async function updateUserPassword(
  userId: string,
  password: string,
): Promise<{ ok: boolean }> {
  if (!(await isBackendAvailable())) {
    return localUpdateUserPassword(userId, password);
  }
  const res = await fetch(`${BASE}/users/${encodeURIComponent(userId)}/password`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ password }),
  });
  return handleJson<{ ok: boolean }>(res);
}

export async function createMemberInviteUrl(
  email: string,
  password: string,
  orgId?: string,
): Promise<string> {
  const base = `${window.location.origin}${window.location.pathname}`;
  if (!(await isBackendAvailable())) {
    const tok = localCreateMemberInviteToken(email, password, orgId);
    return tok ? `${base}?member_invite=${encodeURIComponent(tok)}#/signin` : `${base}#/signin`;
  }
  return `${base}#/signin`;
}

export function acceptMemberInvite(token: string): {
  email: string;
  orgName: string;
  role: string;
} {
  return localAcceptMemberInvite(token);
}

export async function createProject(payload: {
  name: string;
  client: string;
  location: string;
  area_sqft: number;
  boq_route: string;
  created_by: string;
  org_id?: string;
}): Promise<ProjectBundle> {
  if (!(await isBackendAvailable())) {
    return localCreateProject(payload);
  }
  const res = await fetch(`${BASE}/projects`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  return handleJson<ProjectBundle>(res);
}

export async function copyPastePackage(
  projectId: string,
  payload: {
    package_name: string;
    lines: Array<{
      item_code?: string;
      description: string;
      specification?: string;
      quantity: number;
      unit: string;
    }>;
  },
): Promise<ProjectBundle> {
  if (!(await isBackendAvailable())) {
    return localCopyPastePackage(projectId, payload);
  }
  const res = await fetch(`${BASE}/projects/${encodeURIComponent(projectId)}/boq/copy-paste`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  return handleJson<ProjectBundle>(res);
}

export async function uploadExcelBoq(projectId: string, file: File): Promise<ProjectBundle> {
  if (!(await isBackendAvailable())) {
    return localUploadExcelBoq(projectId, file);
  }
  const form = new FormData();
  form.append('file', file);
  const res = await fetch(`${BASE}/projects/${encodeURIComponent(projectId)}/boq/excel-upload`, {
    method: 'POST',
    body: form,
  });
  return handleJson<ProjectBundle>(res);
}

export async function uploadAiBoq(
  projectId: string,
  opts: { file?: File; rawText?: string },
): Promise<ProjectBundle> {
  if (!(await isBackendAvailable())) {
    return localUploadAiBoq(projectId, opts);
  }
  const form = new FormData();
  if (opts.file) form.append('file', opts.file);
  if (opts.rawText) form.append('raw_text', opts.rawText);
  const res = await fetch(`${BASE}/projects/${encodeURIComponent(projectId)}/boq/ai-upload`, {
    method: 'POST',
    body: form,
  });
  return handleJson<ProjectBundle>(res);
}

export async function revalidateBoq(
  projectId: string,
  rows: Array<{
    id: string;
    item_code: string;
    description: string;
    specification: string;
    quantity: number | string | null;
    unit: string;
    package_name: string;
  }>,
): Promise<ProjectBundle> {
  if (!(await isBackendAvailable())) {
    return localRevalidateBoq(projectId, rows);
  }
  const res = await fetch(`${BASE}/projects/${encodeURIComponent(projectId)}/boq/revalidate`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ rows }),
  });
  return handleJson<ProjectBundle>(res);
}

export async function createPackagesFromBoq(projectId: string): Promise<ProjectBundle> {
  if (!(await isBackendAvailable())) {
    return localCreatePackagesFromBoq(projectId);
  }
  const res = await fetch(`${BASE}/projects/${encodeURIComponent(projectId)}/packages/create`, {
    method: 'POST',
  });
  return handleJson<ProjectBundle>(res);
}

export async function createRfq(
  projectId: string,
  payload: {
    title: string;
    package_ids: string[];
    vendor_ids: string[];
    due_date: string;
    notes: string;
  },
): Promise<ProjectBundle> {
  if (!(await isBackendAvailable())) {
    return localCreateRfq(projectId, payload);
  }
  const res = await fetch(`${BASE}/projects/${encodeURIComponent(projectId)}/rfqs`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  return handleJson<ProjectBundle>(res);
}

export async function submitQuote(payload: {
  rfq_code: string;
  vendor_id: string;
  channel: QuoteChannel;
  notes: string;
  items: Array<{
    boq_item_id: string;
    unit_rate: number;
    lead_time_days: number;
    remarks: string;
  }>;
}): Promise<ProjectBundle> {
  if (!(await isBackendAvailable())) {
    return localSubmitQuote(payload);
  }
  const res = await fetch(`${BASE}/quotes/submit`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  return handleJson<ProjectBundle>(res);
}

export async function uploadQuoteExcel(
  file: File,
  vendorId: string,
  channel: QuoteChannel,
  notes = '',
): Promise<{
  captured_rfq_code: string;
  captured_items_count: number;
  bundle: ProjectBundle;
}> {
  if (!(await isBackendAvailable())) {
    return localUploadQuoteExcel(file, vendorId, channel, notes);
  }
  const form = new FormData();
  form.append('file', file);
  form.append('vendor_id', vendorId);
  form.append('channel', channel);
  if (notes) form.append('notes', notes);
  const res = await fetch(`${BASE}/quotes/upload-excel`, {
    method: 'POST',
    body: form,
  });
  return handleJson(res);
}

export async function downloadBoqTemplate(withErrors = false): Promise<void> {
  if (!(await isBackendAvailable())) {
    localDownloadBoqTemplate(withErrors);
    return;
  }
  const url = withErrors ? `${BASE}/boq/sample-with-errors.xlsx` : `${BASE}/boq/template.xlsx`;
  const a = document.createElement('a');
  a.href = url;
  a.download = withErrors ? 'Atelier_BOQ_Sample_With_Errors.xlsx' : 'Atelier_BOQ_Template.xlsx';
  document.body.appendChild(a);
  a.click();
  a.remove();
}

export async function downloadRfqExcel(rfqId: string, rfqCode: string, prefill = false): Promise<void> {
  if (!(await isBackendAvailable())) {
    localDownloadRfqExcel(rfqId, prefill);
    return;
  }
  const url = `${BASE}/rfqs/${encodeURIComponent(rfqId)}/rfq.xlsx${prefill ? '?prefill=true' : ''}`;
  const a = document.createElement('a');
  a.href = url;
  a.download = `${rfqCode}${prefill ? '_Filled_Sample' : ''}.xlsx`;
  document.body.appendChild(a);
  a.click();
  a.remove();
}

export async function selectVendors(
  projectId: string,
  payload: {
    rfq_id: string;
    mode: 'package' | 'split_line';
    awards: Array<{
      package_id: string;
      boq_item_id: string | null;
      vendor_id: string;
      quote_id: string;
      awarded_amount: number;
    }>;
  },
): Promise<ProjectBundle> {
  if (!(await isBackendAvailable())) {
    return localSelectVendors(projectId, payload);
  }
  const res = await fetch(`${BASE}/projects/${encodeURIComponent(projectId)}/selections`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  return handleJson<ProjectBundle>(res);
}

export async function fetchPriceHistory(orgId = 'org-meridian', q = ''): Promise<PriceHistoryEntry[]> {
  if (!(await isBackendAvailable())) {
    return localFetchPriceHistory(orgId, q);
  }
  const params = new URLSearchParams({ org_id: orgId });
  if (q) params.set('q', q);
  const res = await fetch(`${BASE}/price-history?${params.toString()}`);
  return handleJson<PriceHistoryEntry[]>(res);
}

export async function fetchPurchaseOrders(
  orgId = 'org-meridian',
  vendorId?: string,
  projectId?: string,
): Promise<PurchaseOrder[]> {
  if (!(await isBackendAvailable())) {
    return localGetPurchaseOrders(orgId, vendorId, projectId);
  }
  const params = new URLSearchParams({ org_id: orgId });
  if (vendorId) params.set('vendor_id', vendorId);
  if (projectId) params.set('project_id', projectId);
  const res = await fetch(`${BASE}/purchase-orders?${params.toString()}`);
  return handleJson<PurchaseOrder[]>(res);
}

export async function downloadPoExcel(poId: string, poNumber: string): Promise<void> {
  if (!(await isBackendAvailable())) {
    localDownloadPoExcel(poId);
    return;
  }
  const url = `${BASE}/purchase-orders/${encodeURIComponent(poId)}/po.xlsx`;
  const a = document.createElement('a');
  a.href = url;
  a.download = `${poNumber}.xlsx`;
  document.body.appendChild(a);
  a.click();
  a.remove();
}

export async function downloadPoPdf(poId: string, poNumber: string): Promise<void> {
  if (!(await isBackendAvailable())) {
    await localDownloadPoPdf(poId);
    return;
  }
  const url = `${BASE}/purchase-orders/${encodeURIComponent(poId)}/po.pdf`;
  const a = document.createElement('a');
  a.href = url;
  a.download = `${poNumber}.pdf`;
  document.body.appendChild(a);
  a.click();
  a.remove();
}

export async function downloadInvoicePdf(
  paymentId: string,
  orgId = 'org-meridian',
  planName?: string,
): Promise<void> {
  if (!(await isBackendAvailable())) {
    await localDownloadInvoicePdf(paymentId, orgId, planName);
    return;
  }
  const url = `${BASE}/payments/${encodeURIComponent(paymentId)}/invoice.pdf`;
  const a = document.createElement('a');
  a.href = url;
  a.download = `Atelier_Invoice_${paymentId}.pdf`;
  document.body.appendChild(a);
  a.click();
  a.remove();
}

export async function acknowledgePurchaseOrder(
  poId: string,
  vendorId: string,
  note = '',
): Promise<PurchaseOrder> {
  if (!(await isBackendAvailable())) {
    return localAcknowledgePo(poId, vendorId, note);
  }
  const res = await fetch(`${BASE}/purchase-orders/${encodeURIComponent(poId)}/acknowledge`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ vendor_id: vendorId, note }),
  });
  return handleJson<PurchaseOrder>(res);
}

export async function fetchNotifications(
  orgId = 'org-meridian',
  userId = '',
  role = '',
): Promise<AppNotification[]> {
  if (!(await isBackendAvailable())) {
    return localGetNotifications(orgId, userId, role);
  }
  const params = new URLSearchParams({ org_id: orgId, user_id: userId, role });
  const res = await fetch(`${BASE}/notifications?${params.toString()}`);
  return handleJson<AppNotification[]>(res);
}

export async function markNotificationRead(notifId: string): Promise<{ ok: boolean }> {
  if (!(await isBackendAvailable())) {
    return localMarkNotificationRead(notifId);
  }
  const res = await fetch(`${BASE}/notifications/${encodeURIComponent(notifId)}/read`, { method: 'POST' });
  return handleJson<{ ok: boolean }>(res);
}

export async function markAllNotificationsRead(
  orgId = 'org-meridian',
  userId = '',
  role = '',
): Promise<{ ok: boolean }> {
  if (!(await isBackendAvailable())) {
    return localMarkAllNotificationsRead(orgId, userId, role);
  }
  const params = new URLSearchParams({ org_id: orgId, user_id: userId, role });
  const res = await fetch(`${BASE}/notifications/read-all?${params.toString()}`, { method: 'POST' });
  return handleJson<{ ok: boolean }>(res);
}

export function resetBrowserDemo(): BootstrapPayload {
  return resetLocalDemoData();
}

export function formatCurrency(amount: number | null | undefined): string {
  if (amount == null || Number.isNaN(amount)) return '—';
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 0,
  }).format(amount);
}

export function formatShortDate(iso: string): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}
