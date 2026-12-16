export type UserRole =
  | 'Admin'
  | 'Design & Techno-Commercial'
  | 'Purchase'
  | 'Client'
  | 'Vendor';

export type BoqRoute = 'copy_paste' | 'excel' | 'ai_upload';

export type QuoteChannel = 'Portal' | 'Email' | 'WhatsApp';

export type PortalMode = 'multi_client' | 'single_client';

export type WorkspaceTab =
  | 'overview'
  | 'admin'
  | 'boq'
  | 'purchase'
  | 'vendor'
  | 'vendor_portal'
  | 'history'
  | 'client_portal'
  | 'billing'
  | 'founder';

export type PermissionKey =
  | 'overview'
  | 'boq'
  | 'rfqs'
  | 'price_history'
  | 'manage_team'
  | 'billing'
  | 'client_portal'
  | 'vendor_portal';

export interface PlanLimits {
  max_active_projects: number;
  max_team_seats: number;
  max_ai_boq_per_month: number;
  multi_client_portal: boolean;
  whatsapp_auto_dispatch: boolean;
  white_label_portal: boolean;
}

export interface PlanSpec {
  id: string;
  name: string;
  portal_mode: PortalMode;
  price_monthly_inr: number;
  price_monthly_usd: number;
  tagline: string;
  recommended?: boolean;
  limits: PlanLimits;
  features: string[];
}

export interface Organization {
  id: string;
  name: string;
  slug: string;
  portal_mode: PortalMode;
  brand_color: string;
  custom_domain: string;
  plan_id: string;
  subscription_status:
    | 'active'
    | 'pending_payment'
    | 'suspended'
    | 'trialing'
    | 'past_due'
    | 'canceled';
  access_granted: number;
  current_period_end: string;
  last_payment_ref: string;
  ai_boq_used: number;
  billing_provider: string;
  created_at: string;
}

export interface PaymentRecord {
  id: string;
  org_id: string;
  org_name?: string;
  plan_id: string;
  amount_inr: number;
  amount_usd: number;
  currency: 'INR' | 'USD';
  provider: 'razorpay' | 'stripe' | 'upi_manual';
  status: 'pending' | 'pending_approval' | 'paid' | 'failed' | 'refunded';
  payment_reference: string;
  checkout_url: string;
  notes: string;
  paid_at: string;
  created_at: string;
}

export interface CheckoutSessionResult {
  payment: PaymentRecord;
  checkout_url: string;
  upi_id: string;
  upi_uri: string;
  mode: string;
}

export interface FounderOrgSummary extends Organization {
  project_count: number;
  user_count: number;
  admin_email: string;
  admin_name: string;
}

export interface FounderOverviewPayload {
  organizations: FounderOrgSummary[];
  payments: PaymentRecord[];
}

export interface ClientPortal {
  id: string;
  org_id: string;
  project_id: string;
  project_name?: string;
  client_name: string;
  portal_slug: string;
  access_token: string;
  show_vendor_names: number | boolean;
  show_unit_rates: number | boolean;
  allow_client_approval: number | boolean;
  client_approved_at: string;
  client_approval_note: string;
  created_at: string;
}

export interface AuditLog {
  id: string;
  org_id: string;
  actor_name: string;
  action: string;
  details: string;
  created_at: string;
}

export interface User {
  id: string;
  org_id?: string;
  name: string;
  email: string;
  role: UserRole;
  specialty: string;
  company: string;
  phone?: string;
  avatar_initials: string;
  permissions?: PermissionKey[];
  created_at: string;
}

export interface VendorBestLineRate {
  rate: number;
  vendor_id: string;
  vendor_name: string;
  lead_time_days: number;
}

export interface VendorRfqOverview extends Rfq {
  project_name: string;
  client_name: string;
  boq_items: BoqItem[];
  best_overall_quote_id: string | null;
  best_overall_amount: number | null;
  best_overall_vendor_id: string | null;
  best_overall_vendor_name: string | null;
  best_line_rates: Record<string, VendorBestLineRate>;
}

export interface Project {
  id: string;
  org_id?: string;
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
  org_id?: string;
  project_id: string;
  name: string;
  source_route: BoqRoute;
  status: 'ready' | 'rfq_issued' | 'awarded';
  created_at: string;
}

export interface BoqItem {
  id: string;
  org_id?: string;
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
  org_id?: string;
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
  gst_percent?: number;
  freight_amount?: number;
  total_amount: number;
  is_latest: number;
  items: QuoteItem[];
}

export interface Rfq {
  id: string;
  org_id?: string;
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
  org_id?: string;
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
  org_id?: string;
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

export interface PurchaseOrderItem {
  id: string;
  po_id: string;
  package_id: string;
  boq_item_id: string;
  item_code: string;
  description: string;
  specification: string;
  quantity: number;
  unit: string;
  unit_rate: number;
  line_total: number;
  lead_time_days: number;
}

export interface PurchaseOrder {
  id: string;
  org_id: string;
  project_id: string;
  project_name?: string;
  project_location?: string;
  rfq_id: string;
  rfq_code: string;
  po_number: string;
  vendor_id: string;
  vendor_name: string;
  vendor_email: string;
  vendor_company: string;
  subtotal: number;
  gst_percent: number;
  gst_amount: number;
  total_amount: number;
  status: 'issued' | 'acknowledged';
  notes: string;
  issued_at: string;
  acknowledged_at: string;
  vendor_note: string;
  items: PurchaseOrderItem[];
}

export interface AppNotification {
  id: string;
  org_id: string;
  recipient_user_id: string;
  recipient_role: string;
  category: string;
  title: string;
  message: string;
  target_tab: string;
  link_ref: string;
  is_read: boolean;
  created_at: string;
}

export interface ProjectBundle {
  project: Project;
  packages: Package[];
  boq_items: BoqItem[];
  error_report: ErrorReportItem[];
  rfqs: Rfq[];
  selections: Selection[];
  purchase_orders?: PurchaseOrder[];
}

export interface BootstrapPayload {
  organizations: Organization[];
  active_organization: Organization;
  active_plan: PlanSpec;
  plans: PlanSpec[];
  client_portals: ClientPortal[];
  audit_logs: AuditLog[];
  payments: PaymentRecord[];
  users: User[];
  projects: Project[];
  active_project: ProjectBundle | null;
  price_history: PriceHistoryEntry[];
}

export interface AuthSession {
  mode: 'super_admin' | 'tenant';
  user: User;
  org_id: string;
  token?: string;
}

export interface IsolatedClientPayload {
  portal: ClientPortal;
  organization: Organization;
  bundle: ProjectBundle;
}

export interface IsolatedVendorPayload {
  rfq_code: string;
  organization: Pick<Organization, 'id' | 'name' | 'slug' | 'brand_color'>;
  vendor: User;
  bundle: ProjectBundle;
}
