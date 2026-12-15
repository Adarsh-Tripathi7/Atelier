import type {
  BootstrapPayload,
  PriceHistoryEntry,
  ProjectBundle,
  QuoteChannel,
  User,
} from './types';
import {
  localBootstrap,
  localCopyPastePackage,
  localCreatePackagesFromBoq,
  localCreateProject,
  localCreateRfq,
  localCreateUser,
  localDownloadBoqTemplate,
  localDownloadRfqExcel,
  localFetchPriceHistory,
  localGetProject,
  localRevalidateBoq,
  localSelectVendors,
  localSubmitQuote,
  localUploadAiBoq,
  localUploadExcelBoq,
  localUploadQuoteExcel,
  resetLocalDemoData,
} from './localEngine';

const BASE = '/api';

let detectedBackend: boolean | null = null;

export async function isBackendAvailable(): Promise<boolean> {
  if (detectedBackend !== null) return detectedBackend;
  // On GitHub Pages (*.github.io), immediately run in browser-native mode
  if (typeof window !== 'undefined' && window.location.hostname.endsWith('github.io')) {
    detectedBackend = false;
    return false;
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 1100);
  try {
    const res = await fetch(`${BASE}/health`, { signal: controller.signal });
    const ct = res.headers.get('content-type') || '';
    detectedBackend = res.ok && ct.includes('application/json');
  } catch {
    detectedBackend = false;
  } finally {
    clearTimeout(timer);
  }
  return detectedBackend;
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

export async function fetchBootstrap(projectId?: string): Promise<BootstrapPayload> {
  if (!(await isBackendAvailable())) {
    return localBootstrap(projectId);
  }
  const qs = projectId ? `?project_id=${encodeURIComponent(projectId)}` : '';
  const res = await fetch(`${BASE}/bootstrap${qs}`);
  return handleJson<BootstrapPayload>(res);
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

export async function createProject(payload: {
  name: string;
  client: string;
  location: string;
  area_sqft: number;
  boq_route: string;
  created_by: string;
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

export async function fetchPriceHistory(q = ''): Promise<PriceHistoryEntry[]> {
  if (!(await isBackendAvailable())) {
    return localFetchPriceHistory(q);
  }
  const qs = q ? `?q=${encodeURIComponent(q)}` : '';
  const res = await fetch(`${BASE}/price-history${qs}`);
  return handleJson<PriceHistoryEntry[]>(res);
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
