import * as XLSX from 'xlsx';
import type {
  AppNotification,
  AuditLog,
  BoqItem,
  BoqRoute,
  BootstrapPayload,
  CheckoutSessionResult,
  ClientPortal,
  ErrorReportItem,
  FounderOrgSummary,
  FounderOverviewPayload,
  IsolatedClientPayload,
  IsolatedVendorPayload,
  Organization,
  Package,
  PaymentRecord,
  PermissionKey,
  PlanSpec,
  PortalMode,
  PriceHistoryEntry,
  Project,
  ProjectBundle,
  PurchaseOrder,
  PurchaseOrderItem,
  Quote,
  QuoteChannel,
  Rfq,
  Selection,
  User,
  VendorBestLineRate,
  VendorRfqOverview,
} from './types';

const STORAGE_KEY = 'atelier_rfq_gh_pages_v5';

export const DEFAULT_ROLE_PERMISSIONS: Record<string, PermissionKey[]> = {
  Admin: ['overview', 'boq', 'rfqs', 'price_history', 'manage_team', 'billing', 'client_portal'],
  'Design & Techno-Commercial': ['overview', 'boq', 'price_history'],
  Purchase: ['overview', 'rfqs', 'price_history'],
  Client: ['client_portal'],
  Vendor: ['vendor_portal'],
};

export function defaultPermissionsForRole(role: string): PermissionKey[] {
  return [...(DEFAULT_ROLE_PERMISSIONS[role] || ['overview'])];
}

export const PLANS: PlanSpec[] = [
  {
    id: 'single_starter',
    name: 'Single-Client Starter',
    portal_mode: 'single_client',
    price_monthly_inr: 2999,
    price_monthly_usd: 39,
    tagline: 'Dedicated portal for one client or single turnkey project.',
    limits: {
      max_active_projects: 1,
      max_team_seats: 4,
      max_ai_boq_per_month: 5,
      multi_client_portal: false,
      whatsapp_auto_dispatch: false,
      white_label_portal: false,
    },
    features: [
      'Dedicated Single-Client Portal view',
      '1 active interior project & unlimited RFQs',
      'Copy-paste & Excel BOQ validation',
      'Quote comparison & split-line vendor selection',
    ],
  },
  {
    id: 'multi_studio',
    name: 'Multi-Client Studio',
    portal_mode: 'multi_client',
    price_monthly_inr: 8999,
    price_monthly_usd: 109,
    tagline: 'Built for interior studios managing parallel client projects.',
    recommended: true,
    limits: {
      max_active_projects: 25,
      max_team_seats: 20,
      max_ai_boq_per_month: 100,
      multi_client_portal: true,
      whatsapp_auto_dispatch: true,
      white_label_portal: true,
    },
    features: [
      'Both Multi-Client Agency & Single-Client Portal links',
      'Up to 25 concurrent client projects',
      'AI BOQ extraction from PDFs, briefs & CSVs',
      'One-click Email & WhatsApp RFQ Excel dispatch + auto-capture',
      'Cross-project item-wise Price History memory',
    ],
  },
  {
    id: 'enterprise_whitelabel',
    name: 'Enterprise Turnkey',
    portal_mode: 'multi_client',
    price_monthly_inr: 24999,
    price_monthly_usd: 299,
    tagline: 'Custom domain client portals, ERP webhooks & unlimited scale.',
    limits: {
      max_active_projects: 999,
      max_team_seats: 200,
      max_ai_boq_per_month: 9999,
      multi_client_portal: true,
      whatsapp_auto_dispatch: true,
      white_label_portal: true,
    },
    features: [
      'Unlimited projects, seats & AI BOQ extractions',
      'Custom domain white-label client portals',
      'PO software webhook & Tally/Zoho/SAP JSON export',
      'Dedicated onboarding & SLA support',
    ],
  },
];

interface StoredRfq {
  id: string;
  org_id: string;
  project_id: string;
  rfq_code: string;
  title: string;
  package_ids: string[];
  vendor_ids: string[];
  due_date: string;
  status: 'open' | 'closed' | 'awarded';
  notes: string;
  created_at: string;
}

interface LocalDbState {
  organizations: Organization[];
  client_portals: ClientPortal[];
  audit_logs: AuditLog[];
  payments: PaymentRecord[];
  users: User[];
  passwords: Record<string, string>;
  reset_codes: Record<string, { code: string; expires_at: number }>;
  projects: Project[];
  packages: Package[];
  boq_items: BoqItem[];
  rfqs: StoredRfq[];
  quotes: Quote[];
  selections: Selection[];
  purchase_orders: PurchaseOrder[];
  notifications: AppNotification[];
  price_history: PriceHistoryEntry[];
}

function nowIso(): string {
  return new Date().toISOString().replace(/\.\d{3}Z$/, 'Z');
}

function futureIso(days = 30): string {
  return new Date(Date.now() + days * 86400_000).toISOString().replace(/\.\d{3}Z$/, 'Z');
}

function todayDate(): string {
  return new Date().toISOString().slice(0, 10);
}

function uid(prefix: string): string {
  return `${prefix}-${Math.random().toString(36).slice(2, 10)}`;
}

function normalizeKey(text: string): string {
  return text
    .toLowerCase()
    .replace(/\([^)]*\)/g, '')
    .replace(/[^a-z0-9\s-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function getPlanSpec(planId: string): PlanSpec {
  return PLANS.find((p) => p.id === planId) || PLANS[1];
}

function addAudit(state: LocalDbState, orgId: string, actor: string, action: string, details: string): void {
  state.audit_logs.unshift({
    id: uid('aud'),
    org_id: orgId,
    actor_name: actor,
    action,
    details,
    created_at: nowIso(),
  });
}

function requireActiveAccess(state: LocalDbState, orgId: string): void {
  const org = state.organizations.find((o) => o.id === orgId);
  if (!org) throw new Error('Organization not found.');
  if (org.access_granted !== 1) {
    throw new Error(
      'Workspace access is locked pending subscription payment or verification. Complete checkout to continue.',
    );
  }
}

function seedState(): LocalDbState {
  const organizations: Organization[] = [
    {
      id: 'org-meridian',
      name: 'Atelier Meridian Studio',
      slug: 'atelier-meridian',
      portal_mode: 'multi_client',
      brand_color: '#ff385c',
      custom_domain: 'portal.ateliermeridian.in',
      plan_id: 'multi_studio',
      subscription_status: 'active',
      access_granted: 1,
      current_period_end: '2027-01-15T00:00:00Z',
      last_payment_ref: 'pay_meridian_2026_init',
      ai_boq_used: 3,
      billing_provider: 'stripe_test',
      created_at: '2026-11-10T08:00:00Z',
    },
    {
      id: 'org-kora',
      name: 'Kora Hospitality (Single-Client)',
      slug: 'kora-hospitality',
      portal_mode: 'single_client',
      brand_color: '#0066cc',
      custom_domain: '',
      plan_id: 'single_starter',
      subscription_status: 'active',
      access_granted: 1,
      current_period_end: '2027-01-15T00:00:00Z',
      last_payment_ref: 'rzp_kora_2026_init',
      ai_boq_used: 0,
      billing_provider: 'razorpay_test',
      created_at: '2026-12-01T09:00:00Z',
    },
  ];

  const users: User[] = [
    { id: 'u-admin-1', org_id: 'org-meridian', name: 'Meera Nair', email: 'meera@ateliermeridian.in', role: 'Admin', specialty: 'Principal Director', company: 'Atelier Meridian', phone: '+919845011223', avatar_initials: 'MN', created_at: '2026-11-10T09:00:00Z' },
    { id: 'u-design-1', org_id: 'org-meridian', name: 'Aarav Kulkarni', email: 'aarav@ateliermeridian.in', role: 'Design & Techno-Commercial', specialty: 'Lead Estimation Architect', company: 'Atelier Meridian', phone: '+919845022334', avatar_initials: 'AK', created_at: '2026-11-10T09:15:00Z' },
    { id: 'u-design-2', org_id: 'org-meridian', name: 'Diya Menon', email: 'diya@ateliermeridian.in', role: 'Design & Techno-Commercial', specialty: 'Senior QS & BOQ Specialist', company: 'Atelier Meridian', phone: '+919845033445', avatar_initials: 'DM', created_at: '2026-11-11T10:00:00Z' },
    { id: 'u-purch-1', org_id: 'org-meridian', name: 'Vikramaditya Rao', email: 'vikram@ateliermeridian.in', role: 'Purchase', specialty: 'Head of Procurement', company: 'Atelier Meridian', phone: '+919845044556', avatar_initials: 'VR', created_at: '2026-11-11T10:30:00Z' },
    { id: 'u-purch-2', org_id: 'org-meridian', name: 'Sana Sheikh', email: 'sana@ateliermeridian.in', role: 'Purchase', specialty: 'Senior Category Buyer', company: 'Atelier Meridian', phone: '+919845055667', avatar_initials: 'SS', created_at: '2026-11-12T11:00:00Z' },
    { id: 'u-client-1', org_id: 'org-meridian', name: 'Rohan Kapoor (Client)', email: 'rohan@meridianhospitality.in', role: 'Client', specialty: 'Project Owner · Meridian Group', company: 'Meridian Hospitality Group', phone: '+919820011122', avatar_initials: 'RK', created_at: '2026-11-28T10:00:00Z' },
    { id: 'v-kalawood', org_id: 'org-meridian', name: 'KalaWood Architectural Joinery', email: 'bids@kalawood.in', role: 'Vendor', specialty: 'Carpentry & Custom Millwork', company: 'KalaWood Studio Pvt Ltd', phone: '+919811122334', avatar_initials: 'KW', created_at: '2026-11-12T12:00:00Z' },
    { id: 'v-apex', org_id: 'org-meridian', name: 'Apex Modular & Joinery', email: 'quotes@apexmodular.in', role: 'Vendor', specialty: 'Turnkey Millwork & Partitions', company: 'Apex Modular Systems', phone: '+919822233445', avatar_initials: 'AM', created_at: '2026-11-12T12:15:00Z' },
    { id: 'v-brassform', org_id: 'org-meridian', name: 'Brass & Form Bespoke', email: 'sales@brassandform.in', role: 'Vendor', specialty: 'Bespoke Joinery & Metalwork', company: 'Brass & Form Craft', phone: '+919833344556', avatar_initials: 'BF', created_at: '2026-11-12T12:30:00Z' },
    { id: 'v-lumencraft', org_id: 'org-meridian', name: 'LumenCraft Architectural', email: 'rfq@lumencraft.in', role: 'Vendor', specialty: 'Architectural Lighting & Controls', company: 'LumenCraft India', phone: '+919844455667', avatar_initials: 'LC', created_at: '2026-11-13T09:00:00Z' },
    { id: 'v-stoneterra', org_id: 'org-meridian', name: 'Stone & Terra Surfaces', email: 'estimates@stoneterra.in', role: 'Vendor', specialty: 'Natural Stone & Terrazzo', company: 'Stone & Terra Co.', phone: '+919855566778', avatar_initials: 'ST', created_at: '2026-11-13T09:30:00Z' },
    { id: 'u-kora-admin', org_id: 'org-kora', name: 'Ananya Deshmukh', email: 'ananya@korahospitality.in', role: 'Admin', specialty: 'Head of Projects', company: 'Kora Hospitality', phone: '+919820199887', avatar_initials: 'AD', created_at: '2026-12-01T09:05:00Z' },
    { id: 'v-kora-stone', org_id: 'org-kora', name: 'Stone & Terra Surfaces', email: 'estimates@stoneterra.in', role: 'Vendor', specialty: 'Natural Stone & Terrazzo', company: 'Stone & Terra Co.', phone: '+919855566778', avatar_initials: 'ST', created_at: '2026-12-01T09:10:00Z' },
  ];

  const projects: Project[] = [
    { id: 'proj-meridian', org_id: 'org-meridian', name: 'Meridian Flagship Studio — Indiranagar', client: 'Meridian Hospitality Group', location: 'Bengaluru, KA', area_sqft: 6800, boq_route: 'excel', status: 'Comparison Ready', created_by: 'u-admin-1', created_at: '2026-11-28T09:00:00Z' },
    { id: 'proj-aurelia', org_id: 'org-meridian', name: 'Aurelia Penthouse — Worli Sea Face', client: 'Aurelia Residences', location: 'Mumbai, MH', area_sqft: 4250, boq_route: 'ai_upload', status: 'BOQ Intake', created_by: 'u-admin-1', created_at: '2026-12-08T14:20:00Z' },
    { id: 'proj-kora-1', org_id: 'org-kora', name: 'Kora Boutique Spa — Goa', client: 'Kora Hospitality', location: 'Assagao, GA', area_sqft: 5400, boq_route: 'excel', status: 'Packages Ready', created_by: 'u-kora-admin', created_at: '2026-12-02T10:00:00Z' },
  ];

  const client_portals: ClientPortal[] = [
    { id: 'cp-meridian', org_id: 'org-meridian', project_id: 'proj-meridian', project_name: 'Meridian Flagship Studio — Indiranagar', client_name: 'Meridian Hospitality Group', portal_slug: 'meridian-indiranagar', access_token: 'cp_tok_meridian_2026', show_vendor_names: 1, show_unit_rates: 1, allow_client_approval: 1, client_approved_at: '', client_approval_note: '', created_at: '2026-12-01T12:00:00Z' },
    { id: 'cp-aurelia', org_id: 'org-meridian', project_id: 'proj-aurelia', project_name: 'Aurelia Penthouse — Worli Sea Face', client_name: 'Aurelia Residences', portal_slug: 'aurelia-worli', access_token: 'cp_tok_aurelia_2026', show_vendor_names: 0, show_unit_rates: 1, allow_client_approval: 1, client_approved_at: '', client_approval_note: '', created_at: '2026-12-09T12:00:00Z' },
  ];

  const packages: Package[] = [
    { id: 'pkg-joinery', org_id: 'org-meridian', project_id: 'proj-meridian', name: 'Architectural Joinery & Millwork', source_route: 'excel', status: 'rfq_issued', created_at: '2026-11-30T10:30:00Z' },
    { id: 'pkg-lighting', org_id: 'org-meridian', project_id: 'proj-meridian', name: 'Architectural Lighting & Automation', source_route: 'excel', status: 'rfq_issued', created_at: '2026-11-30T10:30:00Z' },
    { id: 'pkg-stone', org_id: 'org-meridian', project_id: 'proj-meridian', name: 'Stone, Terrazzo & Wall Cladding', source_route: 'excel', status: 'ready', created_at: '2026-11-30T10:30:00Z' },
    { id: 'pkg-loungeseating', org_id: 'org-meridian', project_id: 'proj-aurelia', name: 'Quick Lounge Loose Furniture', source_route: 'copy_paste', status: 'ready', created_at: '2026-12-10T11:00:00Z' },
    { id: 'pkg-kora-stone', org_id: 'org-kora', project_id: 'proj-kora-1', name: 'Goa Laterite & Lime Plaster', source_route: 'excel', status: 'ready', created_at: '2026-12-02T11:00:00Z' },
  ];

  const boq_items: BoqItem[] = [
    { id: 'boq-101', org_id: 'org-meridian', project_id: 'proj-meridian', package_id: 'pkg-joinery', source_route: 'excel', item_code: 'JN-01', description: 'Fluted White Oak Veneer Wall Panelling', specification: '19mm BWR ply backing, 4mm quarter-cut oak veneer, matte PU polish', quantity: 640, unit: 'Sq.ft', package_name: 'Architectural Joinery & Millwork', validation_status: 'valid', validation_error: '', row_number: 2, created_at: '2026-11-30T10:00:00Z' },
    { id: 'boq-102', org_id: 'org-meridian', project_id: 'proj-meridian', package_id: 'pkg-joinery', source_route: 'excel', item_code: 'JN-02', description: 'Executive Boardroom Credenza (3600mm)', specification: 'Smoked walnut veneer, honed travertine top, soft-close Blum hardware', quantity: 2, unit: 'Nos', package_name: 'Architectural Joinery & Millwork', validation_status: 'valid', validation_error: '', row_number: 3, created_at: '2026-11-30T10:00:00Z' },
    { id: 'boq-103', org_id: 'org-meridian', project_id: 'proj-meridian', package_id: 'pkg-joinery', source_route: 'excel', item_code: 'JN-03', description: 'Acoustic Slatted Ceiling Baffles', specification: '50x100mm ash wood slats over 25mm black acoustic felt', quantity: 420, unit: 'R.ft', package_name: 'Architectural Joinery & Millwork', validation_status: 'valid', validation_error: '', row_number: 4, created_at: '2026-11-30T10:00:00Z' },
    { id: 'boq-104', org_id: 'org-meridian', project_id: 'proj-meridian', package_id: 'pkg-joinery', source_route: 'excel', item_code: 'JN-04', description: 'Full-Height Concealed Pivot Doors', specification: '2700mm x 1050mm, solid core with Dorma concealed pivot & brass inlay', quantity: 6, unit: 'Nos', package_name: 'Architectural Joinery & Millwork', validation_status: 'valid', validation_error: '', row_number: 5, created_at: '2026-11-30T10:00:00Z' },
    { id: 'boq-105', org_id: 'org-meridian', project_id: 'proj-meridian', package_id: 'pkg-lighting', source_route: 'excel', item_code: 'LT-01', description: 'Recessed Trimless Magnetic Track System', specification: '48V black anodized aluminum profile, DALI-2 dimmable driver', quantity: 185, unit: 'R.ft', package_name: 'Architectural Lighting & Automation', validation_status: 'valid', validation_error: '', row_number: 6, created_at: '2026-11-30T10:00:00Z' },
    { id: 'boq-106', org_id: 'org-meridian', project_id: 'proj-meridian', package_id: 'pkg-lighting', source_route: 'excel', item_code: 'LT-02', description: 'CRI 97+ Linear Wall Washer Modules', specification: '2700K warm architectural LED, UGR < 16 anti-glare optics', quantity: 44, unit: 'Nos', package_name: 'Architectural Lighting & Automation', validation_status: 'valid', validation_error: '', row_number: 7, created_at: '2026-11-30T10:00:00Z' },
    { id: 'boq-107', org_id: 'org-meridian', project_id: 'proj-meridian', package_id: 'pkg-lighting', source_route: 'excel', item_code: 'LT-03', description: 'Bespoke Brass Linear Pendant (2400mm)', specification: 'Brushed aged brass housing, opal diffuser, 3000K DALI dimming', quantity: 4, unit: 'Nos', package_name: 'Architectural Lighting & Automation', validation_status: 'valid', validation_error: '', row_number: 8, created_at: '2026-11-30T10:00:00Z' },
    { id: 'boq-108', org_id: 'org-meridian', project_id: 'proj-meridian', package_id: 'pkg-stone', source_route: 'excel', item_code: 'ST-01', description: 'Honed Italian Travertine Slab Flooring', specification: '20mm vein-cut silver travertine, epoxy grouting & diamond honing', quantity: 1450, unit: 'Sq.ft', package_name: 'Stone, Terrazzo & Wall Cladding', validation_status: 'valid', validation_error: '', row_number: 9, created_at: '2026-11-30T10:00:00Z' },
    { id: 'boq-109', org_id: 'org-meridian', project_id: 'proj-meridian', package_id: 'pkg-stone', source_route: 'excel', item_code: 'ST-02', description: 'In-Situ Micro-Terrazzo Feature Wall', specification: 'Warm ivory cementitious matrix with 6mm Sienna marble chips', quantity: 380, unit: 'Sq.ft', package_name: 'Stone, Terrazzo & Wall Cladding', validation_status: 'valid', validation_error: '', row_number: 10, created_at: '2026-11-30T10:00:00Z' },
    { id: 'boq-201', org_id: 'org-meridian', project_id: 'proj-aurelia', package_id: 'pkg-loungeseating', source_route: 'copy_paste', item_code: 'FF-01', description: 'Curved Boucle Modular Lounge Sofa', specification: '4.2m radius custom kiln-dried beech frame, Belgian oatmeal boucle', quantity: 1, unit: 'Set', package_name: 'Quick Lounge Loose Furniture', validation_status: 'bypassed', validation_error: '', row_number: 1, created_at: '2026-12-10T11:00:00Z' },
    { id: 'boq-202', org_id: 'org-meridian', project_id: 'proj-aurelia', package_id: 'pkg-loungeseating', source_route: 'copy_paste', item_code: 'FF-02', description: 'Monolithic Travertine Coffee Table', specification: '1400mm diameter, honed Roman travertine drum base', quantity: 2, unit: 'Nos', package_name: 'Quick Lounge Loose Furniture', validation_status: 'bypassed', validation_error: '', row_number: 2, created_at: '2026-12-10T11:00:00Z' },
    { id: 'boq-301', org_id: 'org-kora', project_id: 'proj-kora-1', package_id: 'pkg-kora-stone', source_route: 'excel', item_code: 'KR-01', description: 'Hand-Dressed Goan Laterite Wall Cladding', specification: '50mm thick sealed natural laterite blocks', quantity: 1200, unit: 'Sq.ft', package_name: 'Goa Laterite & Lime Plaster', validation_status: 'valid', validation_error: '', row_number: 2, created_at: '2026-12-02T11:00:00Z' },
  ];

  const rfqs: StoredRfq[] = [
    { id: 'rfq-104', org_id: 'org-meridian', project_id: 'proj-meridian', rfq_code: 'RFQ-2026-104', title: 'Meridian Studio — Joinery & Millwork Package', package_ids: ['pkg-joinery'], vendor_ids: ['v-kalawood', 'v-apex', 'v-brassform'], due_date: '2026-12-22', status: 'open', notes: 'Include sample board delivery within 7 days of award. Rates inclusive of installation & PU finish.', created_at: '2026-12-01T11:00:00Z' },
    { id: 'rfq-105', org_id: 'org-meridian', project_id: 'proj-meridian', rfq_code: 'RFQ-2026-105', title: 'Meridian Studio — Architectural Lighting Package', package_ids: ['pkg-lighting'], vendor_ids: ['v-lumencraft', 'v-apex'], due_date: '2026-12-24', status: 'open', notes: 'Provide DALI-2 driver warranty certificates (5 yrs) with quote.', created_at: '2026-12-03T15:00:00Z' },
  ];

  const quotes: Quote[] = [
    {
      id: 'q-kw-1', org_id: 'org-meridian', rfq_id: 'rfq-104', rfq_code: 'RFQ-2026-104', vendor_id: 'v-kalawood', vendor_name: 'KalaWood Architectural Joinery', vendor_initials: 'KW', vendor_specialty: 'Carpentry & Custom Millwork',
      version: 1, channel: 'Portal', submitted_at: '2026-12-05T14:10:00Z', notes: 'Initial BOQ pricing per architectural drawings.', gst_percent: 18, freight_amount: 0, total_amount: 1172800, is_latest: 0,
      items: [
        { id: 'qi-1', quote_id: 'q-kw-1', boq_item_id: 'boq-101', unit_rate: 860, amount: 550400, lead_time_days: 18, remarks: 'A-grade European oak veneer' },
        { id: 'qi-2', quote_id: 'q-kw-1', boq_item_id: 'boq-102', unit_rate: 142000, amount: 284000, lead_time_days: 24, remarks: 'Includes travertine slab' },
        { id: 'qi-3', quote_id: 'q-kw-1', boq_item_id: 'boq-103', unit_rate: 520, amount: 218400, lead_time_days: 16, remarks: 'Ash timber + acoustic backing' },
        { id: 'qi-4', quote_id: 'q-kw-1', boq_item_id: 'boq-104', unit_rate: 20000, amount: 120000, lead_time_days: 20, remarks: 'Dorma BTS hardware included' },
      ],
    },
    {
      id: 'q-kw-2', org_id: 'org-meridian', rfq_id: 'rfq-104', rfq_code: 'RFQ-2026-104', vendor_id: 'v-kalawood', vendor_name: 'KalaWood Architectural Joinery', vendor_initials: 'KW', vendor_specialty: 'Carpentry & Custom Millwork',
      version: 2, channel: 'WhatsApp', submitted_at: '2026-12-09T17:45:00Z', notes: 'Revised fluted oak & baffle rates after value-engineering call.', gst_percent: 18, freight_amount: 0, total_amount: 1094600, is_latest: 1,
      items: [
        { id: 'qi-5', quote_id: 'q-kw-2', boq_item_id: 'boq-101', unit_rate: 795, amount: 508800, lead_time_days: 18, remarks: 'Revised bulk veneer lot discount' },
        { id: 'qi-6', quote_id: 'q-kw-2', boq_item_id: 'boq-102', unit_rate: 136000, amount: 272000, lead_time_days: 22, remarks: 'Travertine sourced directly' },
        { id: 'qi-7', quote_id: 'q-kw-2', boq_item_id: 'boq-103', unit_rate: 460, amount: 193200, lead_time_days: 16, remarks: 'Optimized baffle wastage' },
        { id: 'qi-8', quote_id: 'q-kw-2', boq_item_id: 'boq-104', unit_rate: 20100, amount: 120600, lead_time_days: 20, remarks: 'Dorma BTS hardware included' },
      ],
    },
    {
      id: 'q-ap-1', org_id: 'org-meridian', rfq_id: 'rfq-104', rfq_code: 'RFQ-2026-104', vendor_id: 'v-apex', vendor_name: 'Apex Modular & Joinery', vendor_initials: 'AM', vendor_specialty: 'Turnkey Millwork & Partitions',
      version: 1, channel: 'Portal', submitted_at: '2026-12-07T11:20:00Z', notes: 'Factory-finished CNC joinery, 21-day dispatch.', gst_percent: 18, freight_amount: 0, total_amount: 1118400, is_latest: 1,
      items: [
        { id: 'qi-9', quote_id: 'q-ap-1', boq_item_id: 'boq-101', unit_rate: 840, amount: 537600, lead_time_days: 15, remarks: 'CNC pre-finished panels' },
        { id: 'qi-10', quote_id: 'q-ap-1', boq_item_id: 'boq-102', unit_rate: 128000, amount: 256000, lead_time_days: 18, remarks: 'Best price on credenza' },
        { id: 'qi-11', quote_id: 'q-ap-1', boq_item_id: 'boq-103', unit_rate: 490, amount: 205800, lead_time_days: 14, remarks: 'Modular clip system' },
        { id: 'qi-12', quote_id: 'q-ap-1', boq_item_id: 'boq-104', unit_rate: 19800, amount: 118800, lead_time_days: 18, remarks: 'Standard concealed pivot' },
      ],
    },
    {
      id: 'q-bf-1', org_id: 'org-meridian', rfq_id: 'rfq-104', rfq_code: 'RFQ-2026-104', vendor_id: 'v-brassform', vendor_name: 'Brass & Form Bespoke', vendor_initials: 'BF', vendor_specialty: 'Bespoke Joinery & Metalwork',
      version: 1, channel: 'Email', submitted_at: '2026-12-08T16:05:00Z', notes: 'Bespoke hand-rubbed oil finish on credenzas & brass pivot doors.', gst_percent: 18, freight_amount: 0, total_amount: 1142000, is_latest: 1,
      items: [
        { id: 'qi-13', quote_id: 'q-bf-1', boq_item_id: 'boq-101', unit_rate: 880, amount: 563200, lead_time_days: 21, remarks: 'Hand-finished matte lacquer' },
        { id: 'qi-14', quote_id: 'q-bf-1', boq_item_id: 'boq-102', unit_rate: 139000, amount: 278000, lead_time_days: 25, remarks: 'Custom brass edge trim' },
        { id: 'qi-15', quote_id: 'q-bf-1', boq_item_id: 'boq-103', unit_rate: 470, amount: 197400, lead_time_days: 20, remarks: 'Natural ash oil' },
        { id: 'qi-16', quote_id: 'q-bf-1', boq_item_id: 'boq-104', unit_rate: 17200, amount: 103200, lead_time_days: 18, remarks: 'In-house brass inlay fabrication' },
      ],
    },
    {
      id: 'q-lc-1', org_id: 'org-meridian', rfq_id: 'rfq-105', rfq_code: 'RFQ-2026-105', vendor_id: 'v-lumencraft', vendor_name: 'LumenCraft Architectural', vendor_initials: 'LC', vendor_specialty: 'Architectural Lighting & Controls',
      version: 1, channel: 'Portal', submitted_at: '2026-12-10T10:30:00Z', notes: 'Includes MeanWell DALI-2 drivers & commissioning.', gst_percent: 18, freight_amount: 0, total_amount: 541100, is_latest: 1,
      items: [
        { id: 'qi-17', quote_id: 'q-lc-1', boq_item_id: 'boq-105', unit_rate: 1120, amount: 207200, lead_time_days: 12, remarks: '48V DALI-2 profile' },
        { id: 'qi-18', quote_id: 'q-lc-1', boq_item_id: 'boq-106', unit_rate: 4450, amount: 195800, lead_time_days: 12, remarks: 'CRI 97+ optical louvers' },
        { id: 'qi-19', quote_id: 'q-lc-1', boq_item_id: 'boq-107', unit_rate: 34525, amount: 138100, lead_time_days: 21, remarks: 'Custom aged brass' },
      ],
    },
  ];

  const price_history: PriceHistoryEntry[] = [
    { id: 'ph-1', org_id: 'org-meridian', item_name: 'Fluted White Oak Veneer Wall Panelling', normalized_key: 'fluted white oak veneer wall panelling', unit: 'Sq.ft', rate: 825, vendor_name: 'KalaWood Architectural Joinery', project_name: 'Solstice Bistro — Indiranagar', rfq_code: 'RFQ-2026-078', package_name: 'Architectural Joinery & Millwork', recorded_at: '2026-09-14' },
    { id: 'ph-2', org_id: 'org-meridian', item_name: 'Fluted White Oak Veneer Wall Panelling', normalized_key: 'fluted white oak veneer wall panelling', unit: 'Sq.ft', rate: 850, vendor_name: 'Apex Modular & Joinery', project_name: 'Kora Wellness Club', rfq_code: 'RFQ-2026-091', package_name: 'Architectural Joinery & Millwork', recorded_at: '2026-10-22' },
    { id: 'ph-3', org_id: 'org-meridian', item_name: 'Executive Boardroom Credenza (3600mm)', normalized_key: 'executive boardroom credenza', unit: 'Nos', rate: 138500, vendor_name: 'KalaWood Architectural Joinery', project_name: 'Verve Capital Office', rfq_code: 'RFQ-2026-082', package_name: 'Architectural Joinery & Millwork', recorded_at: '2026-09-29' },
    { id: 'ph-4', org_id: 'org-meridian', item_name: 'Acoustic Slatted Ceiling Baffles', normalized_key: 'acoustic slatted ceiling baffles', unit: 'R.ft', rate: 485, vendor_name: 'Apex Modular & Joinery', project_name: 'Verve Capital Office', rfq_code: 'RFQ-2026-082', package_name: 'Architectural Joinery & Millwork', recorded_at: '2026-09-29' },
    { id: 'ph-5', org_id: 'org-meridian', item_name: 'Full-Height Concealed Pivot Doors', normalized_key: 'full-height concealed pivot doors', unit: 'Nos', rate: 18900, vendor_name: 'Brass & Form Bespoke', project_name: 'Aurelia Penthouse — Phase 1', rfq_code: 'RFQ-2026-096', package_name: 'Architectural Joinery & Millwork', recorded_at: '2026-11-04' },
    { id: 'ph-6', org_id: 'org-meridian', item_name: 'Recessed Trimless Magnetic Track System', normalized_key: 'recessed trimless magnetic track system', unit: 'R.ft', rate: 1180, vendor_name: 'LumenCraft Architectural', project_name: 'Kora Wellness Club', rfq_code: 'RFQ-2026-092', package_name: 'Architectural Lighting & Automation', recorded_at: '2026-10-25' },
    { id: 'ph-7', org_id: 'org-meridian', item_name: 'CRI 97+ Linear Wall Washer Modules', normalized_key: 'cri 97 linear wall washer modules', unit: 'Nos', rate: 4600, vendor_name: 'LumenCraft Architectural', project_name: 'Solstice Bistro — Indiranagar', rfq_code: 'RFQ-2026-079', package_name: 'Architectural Lighting & Automation', recorded_at: '2026-09-18' },
    { id: 'ph-8', org_id: 'org-meridian', item_name: 'Honed Italian Travertine Slab Flooring', normalized_key: 'honed italian travertine slab flooring', unit: 'Sq.ft', rate: 680, vendor_name: 'Stone & Terra Surfaces', project_name: 'Aurelia Penthouse — Phase 1', rfq_code: 'RFQ-2026-097', package_name: 'Stone, Terrazzo & Wall Cladding', recorded_at: '2026-11-08' },
    { id: 'ph-9', org_id: 'org-meridian', item_name: 'In-Situ Micro-Terrazzo Feature Wall', normalized_key: 'in-situ micro-terrazzo feature wall', unit: 'Sq.ft', rate: 410, vendor_name: 'Stone & Terra Surfaces', project_name: 'Solstice Bistro — Indiranagar', rfq_code: 'RFQ-2026-080', package_name: 'Stone, Terrazzo & Wall Cladding', recorded_at: '2026-09-20' },
    { id: 'ph-10', org_id: 'org-meridian', item_name: 'Curved Boucle Modular Lounge Sofa', normalized_key: 'curved boucle modular lounge sofa', unit: 'Set', rate: 245000, vendor_name: 'Brass & Form Bespoke', project_name: 'Noor Boutique Hotel', rfq_code: 'RFQ-2026-064', package_name: 'Quick Lounge Loose Furniture', recorded_at: '2026-08-19' },
    { id: 'ph-11', org_id: 'org-meridian', item_name: 'Monolithic Travertine Coffee Table', normalized_key: 'monolithic travertine coffee table', unit: 'Nos', rate: 68000, vendor_name: 'Stone & Terra Surfaces', project_name: 'Noor Boutique Hotel', rfq_code: 'RFQ-2026-064', package_name: 'Quick Lounge Loose Furniture', recorded_at: '2026-08-19' },
  ];

  const audit_logs: AuditLog[] = [
    { id: 'aud-1', org_id: 'org-meridian', actor_name: 'Meera Nair', action: 'org_created', details: 'Initialized Multi-Client Studio subscription and Client Portals.', created_at: '2026-11-10T09:00:00Z' },
  ];

  const payments: PaymentRecord[] = [
    {
      id: 'pay-meridian-1',
      org_id: 'org-meridian',
      plan_id: 'multi_studio',
      amount_inr: 8999,
      amount_usd: 109,
      currency: 'INR',
      provider: 'stripe',
      status: 'paid',
      payment_reference: 'pay_meridian_2026_init',
      checkout_url: '',
      notes: 'Annual studio cycle — Multi-Client Studio',
      paid_at: '2026-11-10T08:05:00Z',
      created_at: '2026-11-10T08:00:00Z',
    },
    {
      id: 'pay-kora-1',
      org_id: 'org-kora',
      plan_id: 'single_starter',
      amount_inr: 2999,
      amount_usd: 39,
      currency: 'INR',
      provider: 'razorpay',
      status: 'paid',
      payment_reference: 'rzp_kora_2026_init',
      checkout_url: '',
      notes: 'Single-Client Starter initial activation',
      paid_at: '2026-12-01T09:02:00Z',
      created_at: '2026-12-01T09:00:00Z',
    },
  ];

  const passwords: Record<string, string> = {};
  users.forEach((u) => {
    u.permissions = defaultPermissionsForRole(u.role);
    passwords[u.email.toLowerCase()] = 'atelier2026';
  });

  return {
    organizations,
    client_portals,
    audit_logs,
    payments,
    users,
    passwords,
    reset_codes: {},
    projects,
    packages,
    boq_items,
    rfqs,
    quotes,
    selections: [],
    purchase_orders: [],
    notifications: [],
    price_history,
  };
}

function migrateParsedState(parsed: LocalDbState, seeded: LocalDbState): LocalDbState {
  if (!Array.isArray(parsed.payments) || parsed.payments.length === 0) {
    parsed.payments = seeded.payments;
  }
  if (!Array.isArray(parsed.purchase_orders)) parsed.purchase_orders = [];
  if (!Array.isArray(parsed.notifications)) parsed.notifications = [];
  if (!parsed.passwords) parsed.passwords = {};
  parsed.organizations.forEach((o) => {
    if (o.access_granted === undefined) {
      o.access_granted = o.subscription_status === 'active' || o.subscription_status === 'trialing' ? 1 : 0;
    }
    if (o.subscription_status === 'trialing') {
      o.subscription_status = 'active';
    }
    if (o.current_period_end === undefined) o.current_period_end = '2027-01-15T00:00:00Z';
    if (o.last_payment_ref === undefined) o.last_payment_ref = '';
  });
  parsed.users.forEach((u) => {
    if (!Array.isArray(u.permissions) || u.permissions.length === 0) {
      u.permissions = defaultPermissionsForRole(u.role);
    }
    const emailKey = u.email.toLowerCase();
    if (!parsed.passwords[emailKey]) {
      parsed.passwords[emailKey] = 'atelier2026';
    }
  });
  return parsed;
}

function loadState(): LocalDbState {
  try {
    const raw =
      localStorage.getItem(STORAGE_KEY) ||
      localStorage.getItem('atelier_rfq_gh_pages_v4') ||
      localStorage.getItem('atelier_rfq_gh_pages_v3') ||
      localStorage.getItem('atelier_rfq_gh_pages_v2');
    if (raw) {
      const parsed = migrateParsedState(JSON.parse(raw) as LocalDbState, seedState());
      saveState(parsed);
      return parsed;
    }
  } catch {
    // fallback
  }
  const seeded = seedState();
  saveState(seeded);
  return seeded;
}

function saveState(state: LocalDbState): void {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
}

export function resetLocalDemoData(): BootstrapPayload {
  const seeded = seedState();
  saveState(seeded);
  return localBootstrap();
}

function buildBundle(state: LocalDbState, projectId: string): ProjectBundle {
  const project = state.projects.find((p) => p.id === projectId);
  if (!project) throw new Error('Project not found');
  const packages = state.packages.filter((p) => p.project_id === projectId);
  const boq_items = state.boq_items.filter((b) => b.project_id === projectId);
  const rfqs: Rfq[] = state.rfqs
    .filter((r) => r.project_id === projectId)
    .slice()
    .reverse()
    .map((r) => ({
      ...r,
      quotes: state.quotes.filter((q) => q.rfq_id === r.id).slice().reverse(),
    }));
  const selections = state.selections.filter((s) => s.project_id === projectId);
  const error_report: ErrorReportItem[] = boq_items
    .filter((i) => i.validation_status === 'error')
    .map((i) => ({
      id: i.id,
      row_number: i.row_number,
      item_code: i.item_code,
      description: i.description || '(empty)',
      error: i.validation_error,
    }));

  const purchase_orders = (state.purchase_orders || [])
    .filter((po) => po.project_id === projectId)
    .map((po) => ({
      ...po,
      project_name: po.project_name || project.name,
      project_location: po.project_location || project.location,
    }))
    .slice()
    .reverse();

  return { project, packages, boq_items, error_report, rfqs, selections, purchase_orders };
}

export function localBootstrap(orgId?: string, projectId?: string): BootstrapPayload {
  const state = loadState();
  const activeOrg = state.organizations.find((o) => o.id === orgId) || state.organizations[0];
  const oid = activeOrg.id;
  const orgProjects = state.projects.filter((p) => p.org_id === oid);
  const activePid = orgProjects.some((p) => p.id === projectId) ? projectId : orgProjects[0]?.id;

  return {
    organizations: state.organizations,
    active_organization: activeOrg,
    active_plan: getPlanSpec(activeOrg.plan_id),
    plans: PLANS,
    client_portals: state.client_portals
      .filter((cp) => cp.org_id === oid)
      .map((cp) => ({
        ...cp,
        project_name: state.projects.find((p) => p.id === cp.project_id)?.name || '',
      })),
    audit_logs: state.audit_logs.filter((a) => a.org_id === oid).slice(0, 20),
    payments: state.payments.filter((p) => p.org_id === oid).slice().sort((a, b) => b.created_at.localeCompare(a.created_at)),
    users: state.users.filter((u) => u.org_id === oid),
    projects: orgProjects,
    active_project: activePid ? buildBundle(state, activePid) : null,
    price_history: state.price_history.filter((h) => h.org_id === oid),
  };
}

export function localSignup(payload: {
  org_name: string;
  admin_name: string;
  email: string;
  password?: string;
  plan_id: string;
  portal_mode: PortalMode;
}): { user: User; bootstrap: BootstrapPayload } {
  const state = loadState();
  const normalizedEmail = payload.email.trim().toLowerCase();
  if (state.users.some((u) => u.email.toLowerCase() === normalizedEmail)) {
    throw new Error('An account with this email already exists. Please sign in.');
  }
  const oid = uid('org');
  const plan = getPlanSpec(payload.plan_id);
  const effectiveMode: PortalMode = !plan.limits.multi_client_portal ? 'single_client' : payload.portal_mode;
  const created = nowIso();

  state.organizations.push({
    id: oid,
    name: payload.org_name.trim(),
    slug: payload.org_name.toLowerCase().replace(/[^a-z0-9]+/g, '-'),
    portal_mode: effectiveMode,
    brand_color: '#ff385c',
    custom_domain: '',
    plan_id: plan.id,
    subscription_status: 'pending_payment',
    access_granted: 0,
    current_period_end: '',
    last_payment_ref: '',
    ai_boq_used: 0,
    billing_provider: 'razorpay',
    created_at: created,
  });

  const adminId = uid('u');
  const initials = payload.admin_name.trim().split(/\s+/).map((p) => p[0]?.toUpperCase() || '').join('').slice(0, 2) || 'AD';
  const adminUser: User = {
    id: adminId,
    org_id: oid,
    name: payload.admin_name.trim(),
    email: normalizedEmail,
    role: 'Admin',
    specialty: 'Workspace Owner',
    company: payload.org_name.trim(),
    avatar_initials: initials,
    permissions: defaultPermissionsForRole('Admin'),
    created_at: created,
  };
  state.users.push(adminUser);
  if (!state.passwords) state.passwords = {};
  state.passwords[normalizedEmail] = payload.password || 'atelier2026';

  const pid = uid('proj');
  state.projects.push({
    id: pid,
    org_id: oid,
    name: `${payload.org_name.trim()} — Flagship Project`,
    client: payload.org_name.trim(),
    location: 'Bengaluru, KA',
    area_sqft: 3200,
    boq_route: 'excel',
    status: 'BOQ Intake',
    created_by: adminId,
    created_at: created,
  });

  addAudit(state, oid, payload.admin_name.trim(), 'workspace_signup', `Subscribed to ${plan.name} (${effectiveMode}).`);
  saveState(state);
  return { user: adminUser, bootstrap: localBootstrap(oid, pid) };
}

export function localLogin(email: string, password: string): { user: User; bootstrap: BootstrapPayload } {
  const state = loadState();
  const normalized = email.trim().toLowerCase();
  const found = state.users.find((u) => u.email.toLowerCase() === normalized);
  if (!found) {
    throw new Error(
      `No account found for '${normalized}' in this browser. If created on another browser/device, open the employee's Invite Link first.`,
    );
  }
  const storedPw = state.passwords?.[normalized] ?? 'atelier2026';
  if (password !== storedPw && !(storedPw === 'atelier2026' && password.trim() === 'atelier2026')) {
    throw new Error('Invalid email or password.');
  }
  if (!Array.isArray(found.permissions) || found.permissions.length === 0) {
    found.permissions = defaultPermissionsForRole(found.role);
  }
  return { user: found, bootstrap: localBootstrap(found.org_id) };
}

function encodeBase64Url(json: string): string {
  const bytes = new TextEncoder().encode(json);
  let bin = '';
  bytes.forEach((b) => {
    bin += String.fromCharCode(b);
  });
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function decodeBase64Url(token: string): string {
  const pad = token.replace(/-/g, '+').replace(/_/g, '/');
  const bin = atob(pad);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new TextDecoder().decode(bytes);
}

export function localCreateMemberInviteToken(email: string, password: string, orgId?: string): string {
  const state = loadState();
  const normalized = email.trim().toLowerCase();
  const user = state.users.find((u) => u.email.toLowerCase() === normalized);
  if (!user) return '';
  const oid = orgId || user.org_id || state.organizations[0].id;
  const org = state.organizations.find((o) => o.id === oid) || state.organizations[0];
  const proj = state.projects.find((p) => p.org_id === org.id) || null;
  return encodeBase64Url(
    JSON.stringify({
      org: {
        id: org.id,
        name: org.name,
        slug: org.slug,
        portal_mode: org.portal_mode,
        brand_color: org.brand_color,
        plan_id: org.plan_id,
      },
      proj: proj
        ? {
            id: proj.id,
            name: proj.name,
            client: proj.client,
            location: proj.location,
            area_sqft: proj.area_sqft,
            boq_route: proj.boq_route,
            status: proj.status,
          }
        : null,
      user,
      pw: password,
    }),
  );
}

export function localAcceptMemberInvite(token: string): {
  email: string;
  orgName: string;
  role: string;
} {
  const parsed = JSON.parse(decodeBase64Url(token)) as {
    org: Partial<Organization> & { id: string; name: string };
    proj: Partial<Project> & { id: string; name: string } | null;
    user: User;
    pw: string;
  };
  if (!parsed?.user?.email || !parsed?.org?.id) {
    throw new Error('Invalid team invite link.');
  }
  const state = loadState();
  const existingOrg = state.organizations.find((o) => o.id === parsed.org.id);
  if (!existingOrg) {
    state.organizations.push({
      id: parsed.org.id,
      name: parsed.org.name,
      slug: parsed.org.slug || 'studio',
      portal_mode: parsed.org.portal_mode || 'multi_client',
      brand_color: parsed.org.brand_color || '#ff385c',
      custom_domain: '',
      plan_id: parsed.org.plan_id || 'multi_studio',
      subscription_status: 'active',
      access_granted: 1,
      current_period_end: futureIso(30),
      last_payment_ref: 'INVITE-ACTIVE',
      ai_boq_used: 0,
      billing_provider: 'razorpay',
      created_at: nowIso(),
    });
  }
  if (parsed.proj && !state.projects.some((p) => p.id === parsed.proj!.id)) {
    state.projects.push({
      id: parsed.proj.id,
      org_id: parsed.org.id,
      name: parsed.proj.name,
      client: parsed.proj.client || parsed.org.name,
      location: parsed.proj.location || 'Bengaluru, KA',
      area_sqft: parsed.proj.area_sqft || 3000,
      boq_route: (parsed.proj.boq_route as BoqRoute) || 'excel',
      status: parsed.proj.status || 'BOQ Intake',
      created_by: parsed.user.id,
      created_at: nowIso(),
    });
  }
  const normalized = parsed.user.email.trim().toLowerCase();
  const existingUser = state.users.find((u) => u.email.toLowerCase() === normalized);
  if (!existingUser) {
    state.users.push({ ...parsed.user, email: normalized, org_id: parsed.org.id });
  } else {
    existingUser.role = parsed.user.role;
    existingUser.name = parsed.user.name;
    existingUser.org_id = parsed.org.id;
  }
  if (!state.passwords) state.passwords = {};
  if (parsed.pw) {
    state.passwords[normalized] = parsed.pw;
  }
  saveState(state);
  return { email: normalized, orgName: parsed.org.name, role: parsed.user.role };
}

export function localForgotPassword(email: string): { sent: boolean; mode: string; reset_token: string; preview_code: string } {
  const state = loadState();
  const normalized = email.trim().toLowerCase();
  const found = state.users.find((u) => u.email.toLowerCase() === normalized && u.role !== 'Vendor');
  if (!found) {
    throw new Error('No workspace account found with that email address.');
  }
  const code = String(Math.floor(100000 + Math.random() * 900000));
  if (!state.reset_codes) state.reset_codes = {};
  state.reset_codes[normalized] = { code, expires_at: Date.now() + 15 * 60 * 1000 };
  saveState(state);
  return {
    sent: true,
    mode: 'preview_code',
    reset_token: btoa(JSON.stringify({ email: normalized, code })),
    preview_code: code,
  };
}

export function localResetPassword(
  email: string,
  code: string,
  newPassword: string,
): { user: User; bootstrap: BootstrapPayload } {
  const state = loadState();
  const normalized = email.trim().toLowerCase();
  const entry = state.reset_codes?.[normalized];
  if (!entry || entry.expires_at < Date.now()) {
    throw new Error('Verification code expired or invalid. Request a new code.');
  }
  if (entry.code !== code.trim()) {
    throw new Error('Invalid 6-digit verification code.');
  }
  if (newPassword.length < 6) {
    throw new Error('Password must be at least 6 characters.');
  }
  const found = state.users.find((u) => u.email.toLowerCase() === normalized);
  if (!found) throw new Error('Account not found.');

  if (!state.passwords) state.passwords = {};
  state.passwords[normalized] = newPassword;
  delete state.reset_codes[normalized];
  addAudit(state, found.org_id || 'org-meridian', found.name, 'password_reset', 'Password updated via reset flow.');
  saveState(state);
  return { user: found, bootstrap: localBootstrap(found.org_id) };
}

export function localGoogleSignIn(payload: {
  email: string;
  name: string;
  org_name?: string;
  plan_id?: string;
  portal_mode?: PortalMode;
}): { user: User; bootstrap: BootstrapPayload } {
  const state = loadState();
  const normalized = payload.email.trim().toLowerCase();
  const existing = state.users.find((u) => u.email.toLowerCase() === normalized && u.role !== 'Vendor');
  if (existing) {
    return { user: existing, bootstrap: localBootstrap(existing.org_id) };
  }
  return localSignup({
    org_name: payload.org_name?.trim() || `${payload.name.split(' ')[0]}'s Interior Studio`,
    admin_name: payload.name.trim(),
    email: normalized,
    password: uid('gauth'),
    plan_id: payload.plan_id || 'multi_studio',
    portal_mode: payload.portal_mode || 'multi_client',
  });
}

export function localGetIsolatedClientPortal(slug: string, token: string): IsolatedClientPayload {
  const state = loadState();
  const cp = state.client_portals.find((c) => c.portal_slug === slug);
  if (!cp || !token || cp.access_token !== token) {
    throw new Error('Invalid or expired Client Portal link.');
  }
  const org = state.organizations.find((o) => o.id === cp.org_id)!;
  const bundle = buildBundle(state, cp.project_id);
  if (!cp.show_vendor_names) {
    bundle.rfqs.forEach((r) => {
      r.quotes.forEach((q, idx) => {
        q.vendor_name = `Shortlisted Bidder #${idx + 1}`;
      });
    });
    bundle.selections.forEach((s) => {
      s.vendor_name = 'Approved Trade Partner';
    });
  }
  return { portal: cp, organization: org, bundle };
}

export function localApproveIsolatedClientPortal(slug: string, token: string, note: string): IsolatedClientPayload {
  const state = loadState();
  const cp = state.client_portals.find((c) => c.portal_slug === slug);
  if (!cp || cp.access_token !== token) {
    throw new Error('Invalid Client Portal approval token.');
  }
  cp.client_approved_at = nowIso();
  cp.client_approval_note = note.trim();
  addAudit(state, cp.org_id, cp.client_name, 'client_approved', `Client signed off selection via Single-Client Portal (${slug}).`);
  saveState(state);
  return localGetIsolatedClientPortal(slug, token);
}

export function localCreateVendorToken(rfqId: string, vendorId: string): string {
  const raw = JSON.stringify({ rfq_id: rfqId, vendor_id: vendorId });
  return btoa(raw).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function localGetIsolatedVendorPortal(token: string): IsolatedVendorPayload {
  let rfqId = '';
  let vendorId = '';
  try {
    const pad = token.replace(/-/g, '+').replace(/_/g, '/');
    const parsed = JSON.parse(atob(pad)) as { rfq_id: string; vendor_id: string };
    rfqId = parsed.rfq_id;
    vendorId = parsed.vendor_id;
  } catch {
    throw new Error('Invalid or corrupted vendor invite link.');
  }
  const state = loadState();
  const rfq = state.rfqs.find((r) => r.id === rfqId);
  const vendor = state.users.find((u) => u.id === vendorId);
  if (!rfq || !vendor) {
    throw new Error('Vendor RFQ invitation not found.');
  }
  const org = state.organizations.find((o) => o.id === rfq.org_id)!;
  const bundle = buildBundle(state, rfq.project_id);
  bundle.rfqs = bundle.rfqs
    .filter((r) => r.id === rfq.id)
    .map((r) => ({
      ...r,
      quotes: r.quotes.filter((q) => q.vendor_id === vendor.id),
    }));
  bundle.selections = [];
  return {
    rfq_code: rfq.rfq_code,
    organization: { id: org.id, name: org.name, slug: org.slug, brand_color: org.brand_color },
    vendor,
    bundle,
  };
}

export function localUpdateSubscription(
  orgId: string,
  payload: { plan_id: string; portal_mode: PortalMode; brand_color: string; custom_domain: string },
): BootstrapPayload {
  const state = loadState();
  const org = state.organizations.find((o) => o.id === orgId);
  if (!org) throw new Error('Organization not found');
  const plan = getPlanSpec(payload.plan_id);
  org.plan_id = plan.id;
  org.portal_mode = !plan.limits.multi_client_portal ? 'single_client' : payload.portal_mode;
  org.brand_color = payload.brand_color;
  org.custom_domain = payload.custom_domain;
  addAudit(state, orgId, 'Admin', 'subscription_updated', `Updated workspace settings for ${plan.name} (${org.portal_mode}).`);
  saveState(state);
  return localBootstrap(orgId);
}

export function localBillingCheckout(payload: {
  org_id: string;
  plan_id: string;
  currency: 'INR' | 'USD';
  provider: 'razorpay' | 'stripe' | 'upi_manual';
  success_url?: string;
}): CheckoutSessionResult {
  const state = loadState();
  const org = state.organizations.find((o) => o.id === payload.org_id);
  if (!org) throw new Error('Organization not found.');
  const plan = getPlanSpec(payload.plan_id);
  const payId = uid('pay');
  const created = nowIso();
  const upiId = 'atelier.rfq@okaxis';
  const amount = payload.currency === 'INR' ? plan.price_monthly_inr : plan.price_monthly_usd;
  const upiUri =
    payload.provider === 'upi_manual' || payload.provider === 'razorpay'
      ? `upi://pay?pa=${encodeURIComponent(upiId)}&pn=${encodeURIComponent('Atelier Procurement SaaS')}&am=${amount}&cu=INR&tn=${encodeURIComponent(`Atelier ${plan.name} (${payId})`)}`
      : '';
  const payment: PaymentRecord = {
    id: payId,
    org_id: payload.org_id,
    plan_id: plan.id,
    amount_inr: plan.price_monthly_inr,
    amount_usd: plan.price_monthly_usd,
    currency: payload.currency,
    provider: payload.provider,
    status: 'pending',
    payment_reference: `GW-${payId.toUpperCase()}`,
    checkout_url: '',
    notes: `Checkout initiated for ${plan.name}`,
    paid_at: '',
    created_at: created,
  };
  state.payments.unshift(payment);
  saveState(state);
  return {
    payment,
    checkout_url: '',
    upi_id: upiId,
    upi_uri: upiUri,
    mode: 'gateway_test_or_upi',
  };
}

export function localVerifyPayment(payload: {
  payment_id: string;
  transaction_ref?: string;
  mode: 'instant_gateway' | 'utr_review';
}): { payment: PaymentRecord; bootstrap: BootstrapPayload } {
  const state = loadState();
  const payment = state.payments.find((p) => p.id === payload.payment_id);
  if (!payment) throw new Error('Payment record not found.');
  const org = state.organizations.find((o) => o.id === payment.org_id);
  if (!org) throw new Error('Organization not found.');
  const plan = getPlanSpec(payment.plan_id);
  const effectiveMode: PortalMode = !plan.limits.multi_client_portal ? 'single_client' : 'multi_client';
  const ref = (payload.transaction_ref || '').trim() || payment.payment_reference || `TXN-${uid('').slice(1).toUpperCase()}`;

  if (payload.mode === 'utr_review') {
    if (!(payload.transaction_ref || '').trim()) {
      throw new Error('Enter your UPI UTR or bank transaction reference number.');
    }
    payment.status = 'pending_approval';
    payment.payment_reference = ref;
    payment.notes = 'UPI/Bank reference submitted for verification';
    addAudit(state, org.id, 'Billing', 'utr_submitted', `Submitted payment reference ${ref} for ${plan.name}.`);
    saveState(state);
    return { payment: { ...payment }, bootstrap: localBootstrap(org.id) };
  }

  const paidAt = nowIso();
  payment.status = 'paid';
  payment.payment_reference = ref;
  payment.paid_at = paidAt;
  payment.notes = `Payment verified (${payment.provider})`;
  org.plan_id = plan.id;
  org.portal_mode = effectiveMode;
  org.subscription_status = 'active';
  org.access_granted = 1;
  org.current_period_end = futureIso(30);
  org.last_payment_ref = ref;
  org.billing_provider = payment.provider;
  addAudit(state, org.id, 'Billing', 'payment_verified', `Activated ${plan.name} via ${payment.provider} (Ref: ${ref}).`);
  saveState(state);
  return { payment: { ...payment }, bootstrap: localBootstrap(org.id) };
}

export function localFounderOverview(): FounderOverviewPayload {
  const state = loadState();
  const orgs: FounderOrgSummary[] = state.organizations
    .slice()
    .sort((a, b) => b.created_at.localeCompare(a.created_at))
    .map((o) => {
      const admin = state.users.find((u) => u.org_id === o.id && u.role === 'Admin');
      return {
        ...o,
        project_count: state.projects.filter((p) => p.org_id === o.id).length,
        user_count: state.users.filter((u) => u.org_id === o.id && u.role !== 'Vendor').length,
        admin_email: admin?.email || '',
        admin_name: admin?.name || '',
      };
    });
  const payments: PaymentRecord[] = state.payments
    .slice()
    .sort((a, b) => b.created_at.localeCompare(a.created_at))
    .map((p) => ({
      ...p,
      org_name: state.organizations.find((o) => o.id === p.org_id)?.name || p.org_id,
    }));
  return { organizations: orgs, payments };
}

export function localFounderUpdateOrgAccess(
  orgId: string,
  payload: { grant: boolean; plan_id?: string; payment_reference?: string; note?: string },
): FounderOverviewPayload {
  const state = loadState();
  const org = state.organizations.find((o) => o.id === orgId);
  if (!org) throw new Error('Organization not found.');
  const plan = getPlanSpec(payload.plan_id || org.plan_id);
  const effectiveMode: PortalMode = !plan.limits.multi_client_portal ? 'single_client' : org.portal_mode;

  if (payload.grant) {
    const ref = (payload.payment_reference || '').trim() || `FOUNDER-${Math.random().toString(36).slice(2, 8).toUpperCase()}`;
    const paidAt = nowIso();
    const pendingPay = state.payments.find(
      (p) => p.org_id === orgId && (p.status === 'pending' || p.status === 'pending_approval'),
    );
    if (pendingPay) {
      pendingPay.status = 'paid';
      pendingPay.payment_reference = ref;
      pendingPay.paid_at = paidAt;
      pendingPay.notes = (payload.note || '').trim() || 'Approved & activated by Founder';
    } else {
      state.payments.unshift({
        id: uid('pay'),
        org_id: orgId,
        plan_id: plan.id,
        amount_inr: plan.price_monthly_inr,
        amount_usd: plan.price_monthly_usd,
        currency: 'INR',
        provider: 'upi_manual',
        status: 'paid',
        payment_reference: ref,
        checkout_url: '',
        notes: (payload.note || '').trim() || 'Manual access granted upon payment',
        paid_at: paidAt,
        created_at: paidAt,
      });
    }
    org.plan_id = plan.id;
    org.portal_mode = effectiveMode;
    org.subscription_status = 'active';
    org.access_granted = 1;
    org.current_period_end = futureIso(30);
    org.last_payment_ref = ref;
    addAudit(state, orgId, 'Platform Owner', 'access_granted', `Granted paid access for ${plan.name} (Ref: ${ref}).`);
  } else {
    org.subscription_status = 'suspended';
    org.access_granted = 0;
    addAudit(state, orgId, 'Platform Owner', 'access_revoked', (payload.note || '').trim() || 'Workspace access suspended.');
  }
  saveState(state);
  return localFounderOverview();
}

export function localFounderProvisionClient(payload: {
  org_name: string;
  admin_name: string;
  email: string;
  password: string;
  plan_id: string;
  portal_mode: PortalMode;
  grant_immediately: boolean;
  payment_reference?: string;
}): FounderOverviewPayload {
  const res = localSignup({
    org_name: payload.org_name,
    admin_name: payload.admin_name,
    email: payload.email,
    password: payload.password,
    plan_id: payload.plan_id,
    portal_mode: payload.portal_mode,
  });
  if (payload.grant_immediately) {
    localFounderUpdateOrgAccess(res.bootstrap.active_organization.id, {
      grant: true,
      plan_id: payload.plan_id,
      payment_reference: payload.payment_reference || `INV-${Math.random().toString(36).slice(2, 8).toUpperCase()}`,
      note: 'Provisioned with active paid access by Founder',
    });
  }
  return localFounderOverview();
}

export function localCreateClientPortal(
  orgId: string,
  payload: {
    project_id: string;
    client_name: string;
    show_vendor_names: boolean;
    show_unit_rates: boolean;
    allow_client_approval: boolean;
  },
): BootstrapPayload {
  const state = loadState();
  requireActiveAccess(state, orgId);
  const slugBase = payload.client_name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'client';
  state.client_portals.unshift({
    id: uid('cp'),
    org_id: orgId,
    project_id: payload.project_id,
    project_name: state.projects.find((p) => p.id === payload.project_id)?.name || '',
    client_name: payload.client_name.trim(),
    portal_slug: `${slugBase}-${Math.random().toString(36).slice(2, 6)}`,
    access_token: `cp_tok_${Math.random().toString(36).slice(2, 10)}`,
    show_vendor_names: payload.show_vendor_names ? 1 : 0,
    show_unit_rates: payload.show_unit_rates ? 1 : 0,
    allow_client_approval: payload.allow_client_approval ? 1 : 0,
    client_approved_at: '',
    client_approval_note: '',
    created_at: nowIso(),
  });
  addAudit(state, orgId, 'Admin', 'client_portal_created', `Created Single-Client Portal for ${payload.client_name.trim()}.`);
  saveState(state);
  return localBootstrap(orgId, payload.project_id);
}

export function localApproveClientPortal(slug: string, note: string): BootstrapPayload {
  const state = loadState();
  const cp = state.client_portals.find((c) => c.portal_slug === slug);
  if (!cp) throw new Error('Client portal not found');
  cp.client_approved_at = nowIso();
  cp.client_approval_note = note.trim();
  addAudit(state, cp.org_id, cp.client_name, 'client_approved', `Client signed off selection via Single-Client Portal (${slug}).`);
  saveState(state);
  return localBootstrap(cp.org_id, cp.project_id);
}

export function localGetProject(projectId: string): ProjectBundle {
  return buildBundle(loadState(), projectId);
}

export function localCreateUser(payload: {
  name: string;
  email: string;
  role: string;
  specialty: string;
  company: string;
  phone?: string;
  password?: string;
  permissions?: PermissionKey[];
  org_id?: string;
}): User {
  const state = loadState();
  const oid = payload.org_id || state.organizations[0].id;
  requireActiveAccess(state, oid);
  const org = state.organizations.find((o) => o.id === oid)!;
  const plan = getPlanSpec(org.plan_id);
  const seatCount = state.users.filter((u) => u.org_id === oid && u.role !== 'Vendor').length;
  if (payload.role !== 'Vendor' && seatCount >= plan.limits.max_team_seats) {
    throw new Error(`${plan.name} limit reached (${plan.limits.max_team_seats} team seats). Upgrade to add more.`);
  }

  const normalizedEmail = payload.email.trim().toLowerCase();
  if (!payload.name.trim() || !normalizedEmail) {
    throw new Error('Name and email are required.');
  }
  const rawPassword = (payload.password || '').trim() || 'atelier2026';
  if (rawPassword.length < 6) {
    throw new Error('Member password must be at least 6 characters.');
  }
  const dup =
    payload.role !== 'Vendor'
      ? state.users.some((u) => u.email.toLowerCase() === normalizedEmail)
      : state.users.some((u) => u.org_id === oid && u.email.toLowerCase() === normalizedEmail);
  if (dup) {
    throw new Error(`A user with email '${normalizedEmail}' already exists.`);
  }

  const initials = payload.name.trim().split(/\s+/).map((p) => p[0]?.toUpperCase() || '').join('').slice(0, 2) || 'TM';
  const perms = payload.permissions?.length
    ? [...payload.permissions]
    : defaultPermissionsForRole(payload.role);
  const user: User = {
    id: uid('u'),
    org_id: oid,
    name: payload.name.trim(),
    email: normalizedEmail,
    role: payload.role as User['role'],
    specialty: payload.specialty.trim(),
    company: payload.company.trim(),
    phone: (payload.phone || '').trim(),
    avatar_initials: initials,
    permissions: perms,
    created_at: nowIso(),
  };
  state.users.push(user);
  if (!state.passwords) state.passwords = {};
  state.passwords[normalizedEmail] = rawPassword;
  addAudit(state, oid, 'Admin', 'user_onboarded', `Added ${user.name} (${user.role}).`);
  saveState(state);
  return user;
}

export function localUpdateUserPassword(userId: string, password: string): { ok: boolean } {
  const rawPw = password.trim();
  if (rawPw.length < 6) throw new Error('Password must be at least 6 characters.');
  const state = loadState();
  const user = state.users.find((u) => u.id === userId);
  if (!user) throw new Error('Team member not found.');
  requireActiveAccess(state, user.org_id || state.organizations[0].id);
  if (!state.passwords) state.passwords = {};
  state.passwords[user.email.toLowerCase()] = rawPw;
  addAudit(state, user.org_id || 'org-meridian', 'Admin', 'user_password_updated', `Updated login password for ${user.name} (${user.email}).`);
  saveState(state);
  return { ok: true };
}

export function localUpdateUserPermissions(
  userId: string,
  permissions: PermissionKey[],
): User {
  const state = loadState();
  const user = state.users.find((u) => u.id === userId);
  if (!user) throw new Error('Team member not found.');
  requireActiveAccess(state, user.org_id || state.organizations[0].id);
  user.permissions = Array.from(new Set(permissions));
  addAudit(
    state,
    user.org_id || 'org-meridian',
    'Admin',
    'user_permissions_updated',
    `Updated permissions for ${user.name} (${user.permissions.length} granted).`,
  );
  saveState(state);
  return { ...user };
}

export function localGetVendorAllRfqs(orgId = 'org-meridian'): VendorRfqOverview[] {
  const state = loadState();
  return state.rfqs
    .filter((r) => r.org_id === orgId)
    .slice()
    .reverse()
    .map((r) => {
      const proj = state.projects.find((p) => p.id === r.project_id);
      const boq_items = state.boq_items.filter(
        (b) => b.package_id && r.package_ids.includes(b.package_id),
      );
      const quotes = state.quotes.filter((q) => q.rfq_id === r.id).slice().reverse();
      const latestQuotes = quotes.filter((q) => q.is_latest === 1);
      const bestOverall =
        latestQuotes.length > 0
          ? latestQuotes.reduce((best, q) => (q.total_amount < best.total_amount ? q : best), latestQuotes[0])
          : null;
      const best_line_rates: Record<string, VendorBestLineRate> = {};
      boq_items.forEach((item) => {
        let bestCandidate: VendorBestLineRate | null = null;
        latestQuotes.forEach((q) => {
          const qi = q.items.find((x) => x.boq_item_id === item.id);
          if (qi && qi.unit_rate > 0) {
            if (!bestCandidate || qi.unit_rate < bestCandidate.rate) {
              bestCandidate = {
                rate: qi.unit_rate,
                vendor_id: q.vendor_id,
                vendor_name: q.vendor_name,
                lead_time_days: qi.lead_time_days,
              };
            }
          }
        });
        if (bestCandidate) {
          best_line_rates[item.id] = bestCandidate;
        }
      });

      return {
        ...r,
        project_name: proj?.name || 'Interior Project',
        client_name: proj?.client || '',
        boq_items,
        quotes,
        best_overall_quote_id: bestOverall?.id || null,
        best_overall_amount: bestOverall?.total_amount ?? null,
        best_overall_vendor_id: bestOverall?.vendor_id || null,
        best_overall_vendor_name: bestOverall?.vendor_name || null,
        best_line_rates,
      };
    });
}

export function localCreateProject(payload: {
  name: string;
  client: string;
  location: string;
  area_sqft: number;
  boq_route: string;
  created_by: string;
  org_id?: string;
}): ProjectBundle {
  const state = loadState();
  const oid = payload.org_id || state.organizations[0].id;
  requireActiveAccess(state, oid);
  const org = state.organizations.find((o) => o.id === oid)!;
  const plan = getPlanSpec(org.plan_id);
  const projCount = state.projects.filter((p) => p.org_id === oid).length;
  if (projCount >= plan.limits.max_active_projects) {
    throw new Error(
      `${plan.name} allows ${plan.limits.max_active_projects} active project(s). Upgrade to Multi-Client Studio in Billing & Portals.`,
    );
  }

  const proj: Project = {
    id: uid('proj'),
    org_id: oid,
    name: payload.name.trim(),
    client: payload.client.trim(),
    location: payload.location.trim(),
    area_sqft: payload.area_sqft,
    boq_route: payload.boq_route as BoqRoute,
    status: 'BOQ Intake',
    created_by: payload.created_by,
    created_at: nowIso(),
  };
  state.projects.push(proj);
  addAudit(state, oid, 'Admin', 'project_created', `Created project '${proj.name}'.`);
  saveState(state);
  return buildBundle(state, proj.id);
}

function validateBoqDraft(
  orgId: string,
  projectId: string,
  route: BoqRoute,
  rawRows: Array<{
    item_code?: string;
    description: string;
    specification?: string;
    quantity: unknown;
    unit: string;
    package_name: string;
    row_number?: number;
  }>,
): BoqItem[] {
  const VALID_UNITS = new Set([
    'sq.ft', 'sqft', 'sft', 'r.ft', 'rft', 'sq.m', 'sqm', 'nos', 'no',
    'set', 'sets', 'lot', 'kg', 'kgs', 'ltr', 'mtr', 'm', 'rmt', 'pair', 'unit', 'units',
  ]);
  const created = nowIso();
  return rawRows.map((r, idx) => {
    const errors: string[] = [];
    const desc = String(r.description || '').trim();
    if (!desc) errors.push('Missing item description');

    let qtyParsed: number | null = null;
    if (r.quantity === null || r.quantity === undefined || String(r.quantity).trim() === '') {
      errors.push('Quantity is required');
    } else {
      const n = Number(String(r.quantity).replace(/,/g, '').trim());
      if (Number.isNaN(n) || n <= 0) {
        errors.push(`Invalid numeric quantity '${String(r.quantity)}'`);
      } else {
        qtyParsed = n;
      }
    }

    const unit = String(r.unit || '').trim();
    if (!unit) {
      errors.push('Unit is missing (e.g. Sq.ft, Nos, R.ft, Set)');
    } else if (!VALID_UNITS.has(unit.toLowerCase()) && unit.length > 15) {
      errors.push(`Unrecognized unit '${unit}'`);
    }

    const pkg = String(r.package_name || '').trim();
    if (!pkg) errors.push('Package column is required for auto-packaging');

    return {
      id: uid('boq'),
      org_id: orgId,
      project_id: projectId,
      package_id: null,
      source_route: route,
      item_code: String(r.item_code || `BOQ-${idx + 1}`).trim(),
      description: desc,
      specification: String(r.specification || '').trim(),
      quantity: qtyParsed,
      unit,
      package_name: pkg,
      validation_status: errors.length > 0 ? 'error' : 'valid',
      validation_error: errors.join('; '),
      row_number: r.row_number || idx + 2,
      created_at: created,
    };
  });
}

export function localCopyPastePackage(
  projectId: string,
  payload: {
    package_name: string;
    lines: Array<{ item_code?: string; description: string; specification?: string; quantity: number; unit: string }>;
  },
): ProjectBundle {
  const state = loadState();
  const proj = state.projects.find((p) => p.id === projectId);
  if (!proj) throw new Error('Project not found.');
  requireActiveAccess(state, proj.org_id || state.organizations[0].id);
  if (!payload.package_name.trim() || !payload.lines.length) {
    throw new Error('Package name and at least one line item are required.');
  }
  payload.lines.forEach((line, i) => {
    if (!line.description.trim() || !line.unit.trim() || line.quantity <= 0) {
      throw new Error(`Line ${i + 1}: description, positive quantity, and unit are required.`);
    }
  });
  const oid = proj.org_id || state.organizations[0].id;
  const created = nowIso();
  const pkgId = uid('pkg');
  state.packages.push({
    id: pkgId,
    org_id: oid,
    project_id: projectId,
    name: payload.package_name.trim(),
    source_route: 'copy_paste',
    status: 'ready',
    created_at: created,
  });
  payload.lines.forEach((line, idx) => {
    state.boq_items.push({
      id: uid('boq'),
      org_id: oid,
      project_id: projectId,
      package_id: pkgId,
      source_route: 'copy_paste',
      item_code: (line.item_code || `CP-${idx + 1}`).trim(),
      description: line.description.trim(),
      specification: (line.specification || '').trim(),
      quantity: line.quantity,
      unit: line.unit.trim(),
      package_name: payload.package_name.trim(),
      validation_status: 'bypassed',
      validation_error: '',
      row_number: idx + 1,
      created_at: created,
    });
  });
  proj.boq_route = 'copy_paste';
  proj.status = 'Packages Ready';
  saveState(state);
  return buildBundle(state, projectId);
}

export async function localUploadExcelBoq(projectId: string, file: File): Promise<ProjectBundle> {
  const statePre = loadState();
  const projPre = statePre.projects.find((p) => p.id === projectId);
  if (!projPre) throw new Error('Project not found.');
  requireActiveAccess(statePre, projPre.org_id || statePre.organizations[0].id);

  const buf = await file.arrayBuffer();
  const wb = XLSX.read(buf, { type: 'array' });
  const ws = wb.Sheets[wb.SheetNames[0]];
  const rows = XLSX.utils.sheet_to_json<unknown[]>(ws, { header: 1 });
  if (!rows.length || rows.length < 2) {
    throw new Error('Uploaded Excel file contains no BOQ data rows.');
  }
  const headers = (rows[0] || []).map((c) => String(c || '').toLowerCase());

  const findCol = (matchers: string[], fallback: number) => {
    const idx = headers.findIndex((h) => matchers.some((m) => h.includes(m)));
    return idx >= 0 ? idx : fallback;
  };
  const cCode = findCol(['code'], 0);
  const cDesc = findCol(['desc', 'item'], 1);
  const cSpec = findCol(['spec', 'detail'], 2);
  const cQty = findCol(['qty', 'quantity'], 3);
  const cUnit = findCol(['unit', 'uom'], 4);
  const cPkg = findCol(['pack', 'category', 'trade'], 5);

  const rawRows = rows
    .slice(1)
    .map((r, i) => ({ r, rowNum: i + 2 }))
    .filter(({ r }) => Array.isArray(r) && r.some((v) => v !== null && v !== undefined && String(v).trim() !== ''))
    .map(({ r, rowNum }) => ({
      row_number: rowNum,
      item_code: String(r[cCode] ?? `XL-${rowNum - 1}`),
      description: String(r[cDesc] ?? ''),
      specification: String(r[cSpec] ?? ''),
      quantity: r[cQty],
      unit: String(r[cUnit] ?? ''),
      package_name: String(r[cPkg] ?? ''),
    }));

  if (!rawRows.length) {
    throw new Error('Uploaded Excel file contains no non-empty BOQ rows.');
  }

  const state = loadState();
  const proj = state.projects.find((p) => p.id === projectId);
  if (!proj) throw new Error('Project not found.');
  const oid = proj.org_id || state.organizations[0].id;
  state.boq_items = state.boq_items.filter((i) => !(i.project_id === projectId && !i.package_id));
  const validated = validateBoqDraft(oid, projectId, 'excel', rawRows);
  state.boq_items.push(...validated);

  proj.boq_route = 'excel';
  proj.status = validated.some((v) => v.validation_status === 'error')
    ? 'Validation Errors'
    : 'Validated — Ready to Package';
  saveState(state);
  return buildBundle(state, projectId);
}

function inferPackageFromText(text: string): string {
  const low = text.toLowerCase();
  if (/(veneer|walnut|oak|credenza|wardrobe|cabinet|joinery|door|baffle|panelling|ply)/.test(low))
    return 'Architectural Joinery & Millwork';
  if (/(light|led|track|pendant|lamp|dali|sconce|chandelier|luminaire)/.test(low))
    return 'Architectural Lighting & Automation';
  if (/(marble|travertine|terrazzo|stone|tile|granite|flooring|cladding)/.test(low))
    return 'Stone, Terrazzo & Wall Cladding';
  if (/(sofa|chair|table|lounger|rug|curtain|drapery|furniture|boucle)/.test(low))
    return 'Loose Furniture & Soft Furnishings';
  return '';
}

export async function localUploadAiBoq(
  projectId: string,
  opts: { file?: File; rawText?: string },
): Promise<ProjectBundle> {
  const statePre = loadState();
  const projPre = statePre.projects.find((p) => p.id === projectId)!;
  const oid = projPre.org_id || statePre.organizations[0].id;
  requireActiveAccess(statePre, oid);
  const orgPre = statePre.organizations.find((o) => o.id === oid)!;
  const plan = getPlanSpec(orgPre.plan_id);
  if (orgPre.ai_boq_used >= plan.limits.max_ai_boq_per_month) {
    throw new Error(`Monthly AI BOQ quota reached for ${plan.name}. Upgrade in Billing & Portals.`);
  }

  if (opts.file && opts.file.name.toLowerCase().endsWith('.xlsx')) {
    await localUploadExcelBoq(projectId, opts.file);
    const s = loadState();
    const o = s.organizations.find((x) => x.id === oid);
    const p = s.projects.find((x) => x.id === projectId);
    if (o) o.ai_boq_used += 1;
    if (p) p.boq_route = 'ai_upload';
    s.boq_items.forEach((b) => {
      if (b.project_id === projectId && !b.package_id) b.source_route = 'ai_upload';
    });
    saveState(s);
    return buildBundle(s, projectId);
  }
  const text = opts.file ? await opts.file.text() : opts.rawText || '';
  const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);

  const qtyUnitRe = /(\d+(?:[.,]\d+)?)\s*(sq\.?ft|sqft|sft|r\.?ft|rft|sq\.?m|sqm|nos|no|sets?|lots?|kgs?|mtrs?|rmt|pairs?|units?)\b/i;
  const unitMap: Record<string, string> = {
    sqft: 'Sq.ft', 'sq.ft': 'Sq.ft', sft: 'Sq.ft',
    rft: 'R.ft', 'r.ft': 'R.ft', rmt: 'R.ft',
    sqm: 'Sq.m', 'sq.m': 'Sq.m',
    nos: 'Nos', no: 'Nos', set: 'Set', sets: 'Set', lot: 'Lot', lots: 'Lot',
  };

  let currentPkg = '';
  const drafted: Array<{
    row_number: number;
    item_code: string;
    description: string;
    specification: string;
    quantity: string;
    unit: string;
    package_name: string;
  }> = [];

  lines.forEach((line, idx) => {
    const pkgMatch = line.match(/^(?:#{1,3}\s*|package\s*:\s*)(.+)$/i);
    if (pkgMatch && !qtyUnitRe.test(line)) {
      currentPkg = pkgMatch[1].replace(/^[:-\s]+|[:-\s]+$/g, '');
      return;
    }
    const clean = line.replace(/^[-*•\d.)]+\s*/, '').trim();
    if (clean.length < 4) return;
    const m = clean.match(qtyUnitRe);
    const qty = m ? m[1] : '';
    const rawUnit = m ? m[2] : '';
    const unit = unitMap[rawUnit.toLowerCase()] || rawUnit;
    let desc = clean.replace(qtyUnitRe, '').replace(/^[:\-—|,\s]+|[:\-—|,\s]+$/g, '');
    let spec = 'Drafted by AI BOQ reader from project file';
    if (desc.includes(' - ')) {
      const [d, s] = desc.split(' - ', 2);
      desc = d.trim();
      spec = s.trim();
    } else if (desc.includes(':') && desc.split(':', 1)[0].length < 60) {
      const [d, s] = desc.split(':', 2);
      desc = d.trim();
      spec = s.trim();
    }
    drafted.push({
      row_number: idx + 1,
      item_code: `AI-${String(drafted.length + 1).padStart(2, '0')}`,
      description: desc,
      specification: spec,
      quantity: qty,
      unit,
      package_name: currentPkg || inferPackageFromText(clean),
    });
  });

  if (!drafted.length) throw new Error('AI could not extract BOQ lines from the provided input.');

  const state = loadState();
  const proj = state.projects.find((p) => p.id === projectId)!;
  const org = state.organizations.find((o) => o.id === oid)!;
  state.boq_items = state.boq_items.filter((i) => !(i.project_id === projectId && !i.package_id));
  const validated = validateBoqDraft(oid, projectId, 'ai_upload', drafted);
  state.boq_items.push(...validated);

  org.ai_boq_used += 1;
  proj.boq_route = 'ai_upload';
  proj.status = validated.some((v) => v.validation_status === 'error')
    ? 'Validation Errors'
    : 'Validated — Ready to Package';
  saveState(state);
  return buildBundle(state, projectId);
}

export function localRevalidateBoq(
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
): ProjectBundle {
  const state = loadState();
  const proj = state.projects.find((p) => p.id === projectId)!;
  const oid = proj.org_id || state.organizations[0].id;
  requireActiveAccess(state, oid);
  const revalidated = validateBoqDraft(oid, projectId, 'excel', rows);
  rows.forEach((orig, idx) => {
    const target = state.boq_items.find((b) => b.id === orig.id && b.project_id === projectId);
    const v = revalidated[idx];
    if (target && v) {
      target.item_code = v.item_code;
      target.description = v.description;
      target.specification = v.specification;
      target.quantity = v.quantity;
      target.unit = v.unit;
      target.package_name = v.package_name;
      target.validation_status = v.validation_status;
      target.validation_error = v.validation_error;
    }
  });
  proj.status = state.boq_items.some((b) => b.project_id === projectId && !b.package_id && b.validation_status === 'error')
    ? 'Validation Errors'
    : 'Validated — Ready to Package';
  saveState(state);
  return buildBundle(state, projectId);
}

export function localCreatePackagesFromBoq(projectId: string): ProjectBundle {
  const state = loadState();
  const proj = state.projects.find((p) => p.id === projectId)!;
  const oid = proj.org_id || state.organizations[0].id;
  requireActiveAccess(state, oid);
  const unassigned = state.boq_items.filter((b) => b.project_id === projectId && !b.package_id);
  if (!unassigned.length) throw new Error('No unpackaged BOQ items to group.');
  if (unassigned.some((i) => i.validation_status === 'error')) {
    throw new Error('Resolve all BOQ row validation errors before creating packages.');
  }

  const created = nowIso();
  const pkgMap = new Map<string, string>();
  state.packages
    .filter((p) => p.project_id === projectId)
    .forEach((p) => pkgMap.set(p.name.toLowerCase(), p.id));

  for (const item of unassigned) {
    const key = item.package_name.trim().toLowerCase();
    let pid = pkgMap.get(key);
    if (!pid) {
      pid = uid('pkg');
      state.packages.push({
        id: pid,
        org_id: oid,
        project_id: projectId,
        name: item.package_name.trim(),
        source_route: item.source_route,
        status: 'ready',
        created_at: created,
      });
      pkgMap.set(key, pid);
    }
    item.package_id = pid;
  }

  proj.status = 'Packages Ready';
  saveState(state);
  return buildBundle(state, projectId);
}

export function localCreateRfq(
  projectId: string,
  payload: {
    title: string;
    package_ids: string[];
    vendor_ids: string[];
    due_date: string;
    notes: string;
  },
): ProjectBundle {
  const state = loadState();
  const proj = state.projects.find((p) => p.id === projectId)!;
  const oid = proj.org_id || state.organizations[0].id;
  requireActiveAccess(state, oid);
  let n = 104 + state.rfqs.length + 1;
  let rfqCode = `RFQ-2026-${n}`;
  while (state.rfqs.some((r) => r.rfq_code === rfqCode)) {
    n += 1;
    rfqCode = `RFQ-2026-${n}`;
  }
  state.rfqs.push({
    id: uid('rfq'),
    org_id: oid,
    project_id: projectId,
    rfq_code: rfqCode,
    title: payload.title.trim(),
    package_ids: payload.package_ids,
    vendor_ids: payload.vendor_ids,
    due_date: payload.due_date,
    status: 'open',
    notes: payload.notes.trim(),
    created_at: nowIso(),
  });
  state.packages.forEach((p) => {
    if (payload.package_ids.includes(p.id)) p.status = 'rfq_issued';
  });
  proj.status = 'RFQ Issued';
  addAudit(state, oid, 'Purchase', 'rfq_created', `Issued ${rfqCode} to ${payload.vendor_ids.length} vendor(s).`);
  saveState(state);
  return buildBundle(state, projectId);
}

export function localSubmitQuote(payload: {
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
}): ProjectBundle {
  const state = loadState();
  const rfq = state.rfqs.find((r) => r.rfq_code.toUpperCase() === payload.rfq_code.trim().toUpperCase());
  if (!rfq) throw new Error(`No RFQ matched code '${payload.rfq_code}'`);
  if (rfq.status === 'awarded') {
    throw new Error(`RFQ ${rfq.rfq_code} has already been awarded and is closed for revisions.`);
  }
  if (rfq.due_date < todayDate()) {
    throw new Error(`RFQ ${rfq.rfq_code} is past its due date (${rfq.due_date}). Revisions are closed.`);
  }
  if (!payload.items.length) {
    throw new Error('Provide at least one BOQ line rate.');
  }
  if (payload.items.some((i) => i.unit_rate < 0)) {
    throw new Error('Unit rates cannot be negative.');
  }
  const vendor = state.users.find((u) => u.id === payload.vendor_id);
  if (!vendor) throw new Error('Vendor not found.');
  const proj = state.projects.find((p) => p.id === rfq.project_id)!;
  const oid = rfq.org_id || proj.org_id || state.organizations[0].id;

  const prior = state.quotes.filter((q) => q.rfq_id === rfq.id && q.vendor_id === vendor.id);
  const nextVer = prior.reduce((m, q) => Math.max(m, q.version), 0) + 1;
  prior.forEach((q) => {
    q.is_latest = 0;
  });

  const qid = uid('q');
  let total = 0;
  const qItems = payload.items
    .map((qi) => {
      const boq = state.boq_items.find((b) => b.id === qi.boq_item_id);
      if (!boq) return null;
      const amt = Math.round((boq.quantity || 1) * qi.unit_rate * 100) / 100;
      total += amt;
      state.price_history.unshift({
        id: uid('ph'),
        org_id: oid,
        item_name: boq.description,
        normalized_key: normalizeKey(boq.description),
        unit: boq.unit || 'Nos',
        rate: qi.unit_rate,
        vendor_name: vendor.name,
        project_name: proj.name,
        rfq_code: rfq.rfq_code,
        package_name: boq.package_name,
        recorded_at: todayDate(),
      });
      return {
        id: uid('qi'),
        quote_id: qid,
        boq_item_id: qi.boq_item_id,
        unit_rate: qi.unit_rate,
        amount: amt,
        lead_time_days: qi.lead_time_days,
        remarks: qi.remarks,
      };
    })
    .filter((x): x is NonNullable<typeof x> => x !== null);

  state.quotes.push({
    id: qid,
    org_id: oid,
    rfq_id: rfq.id,
    rfq_code: rfq.rfq_code,
    vendor_id: vendor.id,
    vendor_name: vendor.name,
    vendor_initials: vendor.avatar_initials,
    vendor_specialty: vendor.specialty,
    version: nextVer,
    channel: payload.channel,
    submitted_at: nowIso(),
    notes: payload.notes.trim(),
    gst_percent: 18,
    freight_amount: 0,
    total_amount: Math.round(total * 100) / 100,
    is_latest: 1,
    items: qItems,
  });
  proj.status = 'Comparison Ready';
  addAudit(state, oid, vendor.name, 'quote_saved', `Saved ${rfq.rfq_code} v${nextVer} via ${payload.channel}.`);
  saveState(state);
  return buildBundle(state, rfq.project_id);
}

export function localSelectVendors(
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
): ProjectBundle {
  const state = loadState();
  if (!state.purchase_orders) state.purchase_orders = [];
  if (!state.notifications) state.notifications = [];
  const proj = state.projects.find((p) => p.id === projectId)!;
  const oid = proj.org_id || state.organizations[0].id;
  requireActiveAccess(state, oid);
  const ackedPo = state.purchase_orders.find(
    (po) => po.rfq_id === payload.rfq_id && po.status === 'acknowledged',
  );
  if (ackedPo) {
    throw new Error(
      `Vendor selection is locked because ${ackedPo.po_number} has already been acknowledged by the vendor.`,
    );
  }
  state.selections = state.selections.filter((s) => s.rfq_id !== payload.rfq_id);
  state.purchase_orders = state.purchase_orders.filter((po) => po.rfq_id !== payload.rfq_id);
  const selectedAt = nowIso();
  const rfq = state.rfqs.find((r) => r.id === payload.rfq_id);
  const rfqCode = rfq?.rfq_code || payload.rfq_id;

  const byVendor = new Map<string, typeof payload.awards>();
  for (const aw of payload.awards) {
    const vendor = state.users.find((u) => u.id === aw.vendor_id);
    const pkg = state.packages.find((p) => p.id === aw.package_id);
    state.selections.push({
      id: uid('sel'),
      org_id: oid,
      project_id: projectId,
      rfq_id: payload.rfq_id,
      mode: payload.mode,
      package_id: aw.package_id,
      boq_item_id: aw.boq_item_id,
      vendor_id: aw.vendor_id,
      vendor_name: vendor?.name || 'Selected Vendor',
      package_name: pkg?.name || '',
      quote_id: aw.quote_id,
      awarded_amount: aw.awarded_amount,
      selected_at: selectedAt,
      handoff_status: 'po_issued',
    });
    if (pkg) pkg.status = 'awarded';
    const arr = byVendor.get(aw.vendor_id) || [];
    arr.push(aw);
    byVendor.set(aw.vendor_id, arr);
  }

  for (const [vendorId, vendorAwards] of byVendor.entries()) {
    const vendor = state.users.find((u) => u.id === vendorId);
    const poId = uid('po');
    let poNumCount = 100 + state.purchase_orders.length + 1;
    let poNumber = `PO-2026-${poNumCount}`;
    while (state.purchase_orders.some((p) => p.po_number === poNumber)) {
      poNumCount += 1;
      poNumber = `PO-2026-${poNumCount}`;
    }

    const seenBoq = new Set<string>();
    const poItems: PurchaseOrderItem[] = [];
    let gstPercent = 18;
    for (const aw of vendorAwards) {
      const q = state.quotes.find((qt) => qt.id === aw.quote_id);
      if (q?.gst_percent != null) gstPercent = q.gst_percent;
      const targets =
        aw.boq_item_id
          ? state.boq_items.filter((b) => b.id === aw.boq_item_id)
          : state.boq_items.filter((b) => b.package_id === aw.package_id);
      for (const b of targets) {
        if (seenBoq.has(b.id)) continue;
        seenBoq.add(b.id);
        const qi = q?.items.find((x) => x.boq_item_id === b.id);
        const qty = b.quantity ?? 1;
        const unitRate = qi ? qi.unit_rate : Math.round((aw.awarded_amount / Math.max(qty, 1)) * 100) / 100;
        const lineTotal = Math.round(qty * unitRate * 100) / 100;
        poItems.push({
          id: uid('poi'),
          po_id: poId,
          package_id: b.package_id || aw.package_id,
          boq_item_id: b.id,
          item_code: b.item_code,
          description: b.description,
          specification: b.specification || '',
          quantity: qty,
          unit: b.unit || 'Nos',
          unit_rate: unitRate,
          line_total: lineTotal,
          lead_time_days: qi?.lead_time_days ?? 14,
        });
      }
    }

    const subtotal =
      poItems.length > 0
        ? Math.round(poItems.reduce((s, it) => s + it.line_total, 0) * 100) / 100
        : Math.round(vendorAwards.reduce((s, a) => s + a.awarded_amount, 0) * 100) / 100;
    const gstAmount = Math.round(subtotal * (gstPercent / 100) * 100) / 100;
    const totalAmount = Math.round((subtotal + gstAmount) * 100) / 100;

    state.purchase_orders.push({
      id: poId,
      org_id: oid,
      project_id: projectId,
      project_name: proj.name,
      project_location: proj.location,
      rfq_id: payload.rfq_id,
      rfq_code: rfqCode,
      po_number: poNumber,
      vendor_id: vendorId,
      vendor_name: vendor?.name || 'Selected Vendor',
      vendor_email: vendor?.email || '',
      vendor_company: vendor?.company || '',
      subtotal,
      gst_percent: gstPercent,
      gst_amount: gstAmount,
      total_amount: totalAmount,
      status: 'issued',
      notes: `Auto-issued from ${payload.mode} award on ${rfqCode}`,
      issued_at: selectedAt,
      acknowledged_at: '',
      vendor_note: '',
      items: poItems,
    });

    state.notifications.unshift({
      id: uid('ntf'),
      org_id: oid,
      recipient_user_id: vendorId,
      recipient_role: 'Vendor',
      category: 'po_issued',
      title: `Purchase Order ${poNumber} Issued`,
      message: `${proj.name} awarded ${poNumber} (Rs.${Math.round(totalAmount).toLocaleString('en-IN')} incl. GST) for ${rfqCode}. Open My Purchase Orders to download & acknowledge.`,
      target_tab: 'vendor_portal',
      link_ref: poId,
      is_read: false,
      created_at: selectedAt,
    });
  }

  if (rfq) rfq.status = 'awarded';
  proj.status = 'Purchase Order Issued';
  addAudit(state, oid, 'Purchase', 'vendor_selected', `Confirmed ${payload.mode} selection & issued ${byVendor.size} PO(s) for ${rfqCode}.`);
  saveState(state);
  return buildBundle(state, projectId);
}

export function localGetPurchaseOrders(
  orgId = 'org-meridian',
  vendorId?: string,
  projectId?: string,
): PurchaseOrder[] {
  const state = loadState();
  return (state.purchase_orders || [])
    .filter((po) => po.org_id === orgId && (!vendorId || po.vendor_id === vendorId) && (!projectId || po.project_id === projectId))
    .map((po) => {
      const proj = state.projects.find((p) => p.id === po.project_id);
      return {
        ...po,
        project_name: po.project_name || proj?.name || 'Interior Project',
        project_location: po.project_location || proj?.location || '',
      };
    })
    .slice()
    .reverse();
}

export function localDownloadPoExcel(poId: string): void {
  const state = loadState();
  const po = (state.purchase_orders || []).find((p) => p.id === poId);
  if (!po) throw new Error('Purchase Order not found.');
  const org = state.organizations.find((o) => o.id === po.org_id);
  const proj = state.projects.find((p) => p.id === po.project_id);
  const rows: unknown[][] = [
    [`OFFICIAL PURCHASE ORDER · ${po.po_number}`],
    ['Issued By', org?.name || 'Atelier Studio', '', 'PO Number', po.po_number],
    ['Project & Site', `${proj?.name || po.project_name || ''} · ${proj?.location || po.project_location || ''}`, '', 'RFQ Reference', po.rfq_code],
    ['Awarded Vendor', `${po.vendor_name} (${po.vendor_company || ''})`, '', 'Issued Date', po.issued_at.slice(0, 10)],
    ['Vendor Email', po.vendor_email || '', '', 'PO Status', po.status === 'acknowledged' ? 'Vendor Acknowledged' : 'Issued to Vendor'],
    [],
    ['#', 'Item Code', 'Item Description', 'Specification', 'Qty', 'Unit', 'Awarded Rate (INR)', 'Lead Time (Days)', 'Line Total (INR)'],
    ...po.items.map((it, idx) => [
      idx + 1,
      it.item_code,
      it.description,
      it.specification,
      it.quantity,
      it.unit,
      it.unit_rate,
      it.lead_time_days,
      it.line_total,
    ]),
    ['', '', '', '', '', '', '', 'Subtotal', po.subtotal],
    ['', '', '', '', '', '', '', `GST (${po.gst_percent}%)`, po.gst_amount],
    ['', '', '', '', '', '', '', 'GRAND TOTAL (INR)', po.total_amount],
  ];
  const wb = XLSX.utils.book_new();
  const ws = XLSX.utils.aoa_to_sheet(rows);
  ws['!cols'] = [{ wch: 6 }, { wch: 12 }, { wch: 34 }, { wch: 36 }, { wch: 10 }, { wch: 10 }, { wch: 18 }, { wch: 16 }, { wch: 20 }];
  XLSX.utils.book_append_sheet(wb, ws, 'Purchase_Order');
  const buf = XLSX.write(wb, { type: 'array', bookType: 'xlsx' });
  const blob = new Blob([buf], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  triggerBlobDownload(blob, `${po.po_number}.xlsx`);
}

export async function localDownloadPoPdf(poId: string): Promise<void> {
  const state = loadState();
  const po = (state.purchase_orders || []).find((p) => p.id === poId);
  if (!po) throw new Error('Purchase Order not found.');
  const org = state.organizations.find((o) => o.id === po.org_id);
  const proj = state.projects.find((p) => p.id === po.project_id);
  const { downloadPoPdfDocument } = await import('./pdfGenerator');
  downloadPoPdfDocument(
    po,
    org?.name || 'Atelier Studio',
    proj?.name || po.project_name || 'Interior Project',
    proj?.location || po.project_location || '',
  );
}

export async function localDownloadInvoicePdf(
  paymentId: string,
  orgId = 'org-meridian',
  planName?: string,
): Promise<void> {
  const state = loadState();
  const pay = (state.payments || []).find((p) => p.id === paymentId);
  if (!pay) throw new Error('Invoice / Payment not found.');
  const org = state.organizations.find((o) => o.id === (pay.org_id || orgId));
  const resolvedPlan = planName || getPlanSpec(pay.plan_id).name;
  const { downloadInvoicePdfDocument } = await import('./pdfGenerator');
  downloadInvoicePdfDocument(pay, org, resolvedPlan);
}

export function localAcknowledgePo(poId: string, vendorId: string, note = ''): PurchaseOrder {
  const state = loadState();
  const po = (state.purchase_orders || []).find((p) => p.id === poId);
  if (!po) throw new Error('Purchase Order not found.');
  if (vendorId && po.vendor_id !== vendorId) {
    throw new Error('Only the awarded vendor can acknowledge this PO.');
  }
  const ackAt = nowIso();
  const cleanNote = note.trim() || 'Order accepted & delivery schedule confirmed.';
  po.status = 'acknowledged';
  po.acknowledged_at = ackAt;
  po.vendor_note = cleanNote;
  if (!state.notifications) state.notifications = [];
  state.notifications.unshift({
    id: uid('ntf'),
    org_id: po.org_id,
    recipient_user_id: '',
    recipient_role: 'Purchase',
    category: 'po_acknowledged',
    title: `${po.po_number} Acknowledged by ${po.vendor_name}`,
    message: `${po.vendor_name} acknowledged ${po.po_number} (${po.rfq_code}): ${cleanNote}`,
    target_tab: 'rfqs',
    link_ref: po.id,
    is_read: false,
    created_at: ackAt,
  });
  addAudit(state, po.org_id, po.vendor_name, 'po_acknowledged', `Acknowledged ${po.po_number}: ${cleanNote}`);
  saveState(state);
  return { ...po };
}

export function localGetNotifications(orgId = 'org-meridian', userId = '', role = ''): AppNotification[] {
  const state = loadState();
  return (state.notifications || [])
    .filter((n) => {
      if (n.org_id !== orgId || n.category === 'po_dispatched') return false;
      if (role === 'Vendor') return n.recipient_user_id === userId;
      if (role === 'Admin') return n.recipient_user_id === userId || (n.recipient_user_id === '' && n.recipient_role !== 'Vendor');
      return n.recipient_user_id === userId || (n.recipient_user_id === '' && (n.recipient_role === '' || n.recipient_role === role));
    })
    .slice(0, 40);
}

export function localMarkNotificationRead(notifId: string): { ok: boolean } {
  const state = loadState();
  const found = (state.notifications || []).find((n) => n.id === notifId);
  if (found) {
    found.is_read = true;
    saveState(state);
  }
  return { ok: true };
}

export function localMarkAllNotificationsRead(orgId = 'org-meridian', userId = '', role = ''): { ok: boolean } {
  const state = loadState();
  (state.notifications || []).forEach((n) => {
    if (n.org_id !== orgId) return;
    const match =
      role === 'Vendor'
        ? n.recipient_user_id === userId
        : role === 'Admin'
          ? n.recipient_user_id === userId || (n.recipient_user_id === '' && n.recipient_role !== 'Vendor')
          : n.recipient_user_id === userId || (n.recipient_user_id === '' && (n.recipient_role === '' || n.recipient_role === role));
    if (match) n.is_read = true;
  });
  saveState(state);
  return { ok: true };
}

export function localFetchPriceHistory(orgId: string, q = ''): PriceHistoryEntry[] {
  const state = loadState();
  const scoped = state.price_history.filter((e) => e.org_id === orgId);
  if (!q.trim()) return scoped;
  const low = q.trim().toLowerCase();
  return scoped.filter(
    (e) =>
      e.item_name.toLowerCase().includes(low) ||
      e.package_name.toLowerCase().includes(low) ||
      e.vendor_name.toLowerCase().includes(low),
  );
}

// --- Client-side Excel Generators & Auto-Capture ---

export function triggerBlobDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function localDownloadBoqTemplate(withErrors: boolean): void {
  const rows = withErrors
    ? [
        ['Item Code', 'Item Description', 'Specification', 'Quantity', 'Unit', 'Package'],
        ['ST-101', 'Italian Statuario Honed Marble Flooring', '20mm slab, epoxy grout & mirror polish', 920, 'Sq.ft', 'Stone & Flooring'],
        ['ST-102', 'Brushed Brass Floor Transition Strips', '3mm x 12mm T-profile', 'TBD', 'R.ft', 'Stone & Flooring'],
        ['JN-101', 'Custom Fluted Walnut Reception Desk', '3200mm curved solid walnut + terrazzo top', 1, '', 'Reception Joinery'],
        ['LT-101', '2700K Recessed Magnetic Track', '48V black anodized, DALI dimmable', 140, 'R.ft', ''],
      ]
    : [
        ['Item Code', 'Item Description', 'Specification', 'Quantity', 'Unit', 'Package'],
        ['ST-101', 'Italian Statuario Honed Marble Flooring', '20mm slab, epoxy grout & mirror polish', 920, 'Sq.ft', 'Stone & Flooring'],
        ['ST-102', 'Brushed Brass Floor Transition Strips', '3mm x 12mm T-profile', 160, 'R.ft', 'Stone & Flooring'],
        ['JN-101', 'Custom Fluted Walnut Reception Desk', '3200mm curved solid walnut + terrazzo top', 1, 'Nos', 'Reception Joinery'],
        ['LT-101', '2700K Recessed Magnetic Track', '48V black anodized, DALI dimmable', 140, 'R.ft', 'Architectural Lighting'],
      ];
  const wb = XLSX.utils.book_new();
  const ws = XLSX.utils.aoa_to_sheet(rows);
  XLSX.utils.book_append_sheet(wb, ws, 'BOQ_Template');
  const out = XLSX.write(wb, { bookType: 'xlsx', type: 'array' });
  const blob = new Blob([out], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  triggerBlobDownload(
    blob,
    withErrors ? 'Atelier_BOQ_Sample_With_Errors.xlsx' : 'Atelier_BOQ_Template.xlsx',
  );
}

export function localDownloadRfqExcel(rfqId: string, prefill = false): void {
  const state = loadState();
  const rfq = state.rfqs.find((r) => r.id === rfqId);
  if (!rfq) throw new Error('RFQ not found');
  const proj = state.projects.find((p) => p.id === rfq.project_id)!;
  const pkgs = state.packages.filter((p) => rfq.package_ids.includes(p.id));
  const items = state.boq_items.filter((b) => b.package_id && rfq.package_ids.includes(b.package_id));

  const sheetRows: unknown[][] = [
    [`ATELIER RFQ · REQUEST FOR QUOTATION (${rfq.rfq_code})`],
    ['RFQ Code', rfq.rfq_code, '', '', '', 'Project', proj.name],
    ['Package(s)', pkgs.map((p) => p.name).join(', '), '', '', '', 'Due Date', rfq.due_date],
    ['Instructions', 'Fill Unit Rate (INR), Lead Time (Days), and Remarks, then reply on Email or WhatsApp.', '', '', '', 'RFQ Title', rfq.title],
    [],
    ['Ref ID', 'Item Code', 'Item Description', 'Specification', 'Quantity', 'Unit', 'Unit Rate (INR)', 'Line Total (INR)', 'Lead Time (Days)', 'Vendor Remarks'],
  ];

  items.forEach((it, idx) => {
    const r = 7 + idx;
    const rate = prefill ? 750 + idx * 125 : '';
    const qty = it.quantity || 1;
    sheetRows.push([
      it.id,
      it.item_code,
      it.description,
      it.specification,
      qty,
      it.unit,
      rate,
      prefill ? qty * Number(rate) : { f: `E${r}*G${r}` },
      prefill ? 14 : '',
      prefill ? 'Quoted as per BOQ spec' : '',
    ]);
  });

  const wb = XLSX.utils.book_new();
  const ws = XLSX.utils.aoa_to_sheet(sheetRows);
  ws['!cols'] = [
    { wch: 14 }, { wch: 12 }, { wch: 36 }, { wch: 38 }, { wch: 10 },
    { wch: 10 }, { wch: 16 }, { wch: 18 }, { wch: 15 }, { wch: 26 },
  ];
  XLSX.utils.book_append_sheet(wb, ws, 'RFQ_Quote_Sheet');

  const metaWs = XLSX.utils.aoa_to_sheet([
    ['rfq_code', rfq.rfq_code],
    ['rfq_id', rfq.id],
    ['project_id', proj.id],
  ]);
  XLSX.utils.book_append_sheet(wb, metaWs, '_RFQ_META');
  if (!wb.Workbook) wb.Workbook = {};
  if (!wb.Workbook.Sheets) wb.Workbook.Sheets = [];
  wb.Workbook.Sheets[0] = { Hidden: 0 };
  wb.Workbook.Sheets[1] = { Hidden: 1 };

  const out = XLSX.write(wb, { bookType: 'xlsx', type: 'array' });
  const blob = new Blob([out], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  triggerBlobDownload(blob, `${rfq.rfq_code}${prefill ? '_Filled_Sample' : ''}.xlsx`);
}

export async function localUploadQuoteExcel(
  file: File,
  vendorId: string,
  channel: QuoteChannel,
  notes = '',
): Promise<{
  captured_rfq_code: string;
  captured_items_count: number;
  bundle: ProjectBundle;
}> {
  const buf = await file.arrayBuffer();
  const wb = XLSX.read(buf, { type: 'array' });

  let rfqCode = '';
  if (wb.Sheets['_RFQ_META']) {
    const metaRows = XLSX.utils.sheet_to_json<unknown[]>(wb.Sheets['_RFQ_META'], { header: 1 });
    for (const r of metaRows) {
      if (String(r?.[0] || '').toLowerCase() === 'rfq_code' && r?.[1]) {
        rfqCode = String(r[1]).trim().toUpperCase();
        break;
      }
    }
  }

  const ws = wb.Sheets['RFQ_Quote_Sheet'] || wb.Sheets[wb.SheetNames[0]];
  const rows = XLSX.utils.sheet_to_json<unknown[]>(ws, { header: 1 });

  if (!rfqCode) {
    const pat = /\bRFQ-\d{4}-\d+\b/i;
    for (const r of rows.slice(0, 8)) {
      for (const cell of r || []) {
        const m = String(cell || '').match(pat);
        if (m) {
          rfqCode = m[0].toUpperCase();
          break;
        }
      }
      if (rfqCode) break;
    }
  }

  if (!rfqCode) {
    throw new Error('Could not auto-detect an RFQ Code (e.g., RFQ-2026-104) inside the uploaded Excel file.');
  }

  let headerIdx = 5;
  for (let i = 0; i < Math.min(rows.length, 15); i++) {
    const vals = (rows[i] || []).map((c) => String(c || '').trim().toLowerCase());
    const hasRate = vals.some((v) => v === 'rate' || (v.includes('unit rate') && v.length < 30));
    const hasItem = vals.some((v) => v.includes('ref id') || v.includes('item description') || v === 'quantity');
    if (hasRate && hasItem) {
      headerIdx = i;
      break;
    }
  }

  const headers = (rows[headerIdx] || []).map((c) => String(c || '').trim().toLowerCase());
  const col = (matchers: string[], fallback: number) => {
    const i = headers.findIndex((h) => matchers.some((m) => h.includes(m)));
    return i >= 0 ? i : fallback;
  };
  const cId = col(['ref id'], 0);
  const cCode = col(['item code'], 1);
  const cDesc = col(['description'], 2);
  const cRate = col(['unit rate', 'rate'], 6);
  const cLead = col(['lead'], 8);
  const cRem = col(['remark'], 9);

  const state = loadState();
  const rfq = state.rfqs.find((r) => r.rfq_code.toUpperCase() === rfqCode);
  if (!rfq) throw new Error(`Auto-detected '${rfqCode}' in Excel, but no matching RFQ exists.`);
  const rfqItems = state.boq_items.filter((b) => b.package_id && rfq.package_ids.includes(b.package_id));

  const quoteItems: Array<{ boq_item_id: string; unit_rate: number; lead_time_days: number; remarks: string }> = [];
  for (const r of rows.slice(headerIdx + 1)) {
    if (!Array.isArray(r) || r.every((v) => v === null || v === undefined || String(v).trim() === '')) continue;
    if (r.some((v) => String(v || '').toLowerCase().includes('grand total'))) break;
    const rawRate = r[cRate];
    if (rawRate === null || rawRate === undefined || String(rawRate).trim() === '') continue;
    const cleanedRate = String(rawRate).replace(/(?:inr|rs\.?|[₹$,\s])/gi, '').trim();
    const rate = Number(cleanedRate);
    if (Number.isNaN(rate) || rate < 0) continue;

    const refId = String(r[cId] || '').trim();
    const code = String(r[cCode] || '').trim().toLowerCase();
    const desc = String(r[cDesc] || '').trim().toLowerCase();
    const matched =
      rfqItems.find((b) => b.id === refId) ||
      rfqItems.find((b) => b.item_code.toLowerCase() === code) ||
      rfqItems.find((b) => b.description.toLowerCase() === desc);
    if (!matched) continue;

    const lead = Number(r[cLead]) || 14;
    quoteItems.push({
      boq_item_id: matched.id,
      unit_rate: rate,
      lead_time_days: lead,
      remarks: String(r[cRem] || '').trim(),
    });
  }

  if (!quoteItems.length) {
    throw new Error(`Detected ${rfqCode}, but no filled Unit Rate values matched the RFQ line items.`);
  }

  const bundle = localSubmitQuote({
    rfq_code: rfqCode,
    vendor_id: vendorId,
    channel,
    notes: notes || `Auto-captured from returned Excel (${file.name})`,
    items: quoteItems,
  });

  return {
    captured_rfq_code: rfqCode,
    captured_items_count: quoteItems.length,
    bundle,
  };
}
