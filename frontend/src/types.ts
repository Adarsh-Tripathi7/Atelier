export type UserRole =
  | 'Admin'
  | 'Design & Techno-Commercial'
  | 'Purchase'
  | 'Vendor';

export type BoqRoute = 'copy_paste' | 'excel' | 'ai_upload';

export type QuoteChannel = 'Portal' | 'Email' | 'WhatsApp';

export type WorkspaceTab =
  | 'overview'
  | 'admin'
  | 'boq'
  | 'purchase'
  | 'vendor'
  | 'history';

export interface User {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  specialty: string;
  company: string;
  avatar_initials: string;
  created_at: string;
}

export interface Project {
  id: string;
  name: string;
  client: string;
  location: string;
  area_sqft: number;
  boq_route: BoqRoute;
  status: string;
  created_by: string;
  created_at: string;
}

export interface Package {
  id: string;
  project_id: string;
  name: string;
  source_route: BoqRoute;
  status: 'ready' | 'rfq_issued' | 'awarded';
  created_at: string;
}

export interface BoqItem {
  id: string;
  project_id: string;
  package_id: string | null;
  source_route: BoqRoute;
  item_code: string;
  description: string;
  specification: string;
  quantity: number | null;
  unit: string;
  package_name: string;
  validation_status: 'valid' | 'error' | 'bypassed';
  validation_error: string;
  row_number: number;
  created_at: string;
}

export interface ErrorReportItem {
  id: string;
  row_number: number;
  item_code: string;
  description: string;
  error: string;
}

export interface QuoteItem {
  id: string;
  quote_id: string;
  boq_item_id: string;
  unit_rate: number;
  amount: number;
  lead_time_days: number;
  remarks: string;
}

export interface Quote {
  id: string;
  rfq_id: string;
  rfq_code: string;
  vendor_id: string;
  vendor_name: string;
  vendor_initials: string;
  vendor_specialty: string;
  version: number;
  channel: QuoteChannel;
  submitted_at: string;
  notes: string;
  total_amount: number;
  is_latest: number;
  items: QuoteItem[];
}

export interface Rfq {
  id: string;
  project_id: string;
  rfq_code: string;
  title: string;
  package_ids: string[];
  vendor_ids: string[];
  due_date: string;
  status: 'open' | 'closed' | 'awarded';
  notes: string;
  created_at: string;
  quotes: Quote[];
}

export interface Selection {
  id: string;
  project_id: string;
  rfq_id: string;
  mode: 'package' | 'split_line';
  package_id: string;
  boq_item_id: string | null;
  vendor_id: string;
  vendor_name: string;
  package_name: string;
  quote_id: string;
  awarded_amount: number;
  selected_at: string;
  handoff_status: string;
}

export interface PriceHistoryEntry {
  id: string;
  item_name: string;
  normalized_key: string;
  unit: string;
  rate: number;
  vendor_name: string;
  project_name: string;
  rfq_code: string;
  package_name: string;
  recorded_at: string;
}

export interface ProjectBundle {
  project: Project;
  packages: Package[];
  boq_items: BoqItem[];
  error_report: ErrorReportItem[];
  rfqs: Rfq[];
  selections: Selection[];
}

export interface BootstrapPayload {
  users: User[];
  projects: Project[];
  active_project: ProjectBundle | null;
  price_history: PriceHistoryEntry[];
}
