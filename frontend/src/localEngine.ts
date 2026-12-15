import * as XLSX from 'xlsx';
import type {
  BoqItem,
  BoqRoute,
  BootstrapPayload,
  ErrorReportItem,
  Package,
  PriceHistoryEntry,
  Project,
  ProjectBundle,
  Quote,
  QuoteChannel,
  Rfq,
  Selection,
  User,
} from './types';

const STORAGE_KEY = 'atelier_rfq_gh_pages_v1';

interface StoredRfq {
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
}

interface LocalDbState {
  users: User[];
  projects: Project[];
  packages: Package[];
  boq_items: BoqItem[];
  rfqs: StoredRfq[];
  quotes: Quote[];
  selections: Selection[];
  price_history: PriceHistoryEntry[];
}

function nowIso(): string {
  return new Date().toISOString().replace(/\.\d{3}Z$/, 'Z');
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

function seedState(): LocalDbState {
  const users: User[] = [
    { id: 'u-admin-1', name: 'Meera Nair', email: 'meera@ateliermeridian.in', role: 'Admin', specialty: 'Principal Director', company: 'Atelier Meridian', avatar_initials: 'MN', created_at: '2026-11-10T09:00:00Z' },
    { id: 'u-design-1', name: 'Aarav Kulkarni', email: 'aarav@ateliermeridian.in', role: 'Design & Techno-Commercial', specialty: 'Lead Estimation Architect', company: 'Atelier Meridian', avatar_initials: 'AK', created_at: '2026-11-10T09:15:00Z' },
    { id: 'u-design-2', name: 'Diya Menon', email: 'diya@ateliermeridian.in', role: 'Design & Techno-Commercial', specialty: 'Senior QS & BOQ Specialist', company: 'Atelier Meridian', avatar_initials: 'DM', created_at: '2026-11-11T10:00:00Z' },
    { id: 'u-purch-1', name: 'Vikramaditya Rao', email: 'vikram@ateliermeridian.in', role: 'Purchase', specialty: 'Head of Procurement', company: 'Atelier Meridian', avatar_initials: 'VR', created_at: '2026-11-11T10:30:00Z' },
    { id: 'u-purch-2', name: 'Sana Sheikh', email: 'sana@ateliermeridian.in', role: 'Purchase', specialty: 'Senior Category Buyer', company: 'Atelier Meridian', avatar_initials: 'SS', created_at: '2026-11-12T11:00:00Z' },
    { id: 'v-kalawood', name: 'KalaWood Architectural Joinery', email: 'bids@kalawood.in', role: 'Vendor', specialty: 'Carpentry & Custom Millwork', company: 'KalaWood Studio Pvt Ltd', avatar_initials: 'KW', created_at: '2026-11-12T12:00:00Z' },
    { id: 'v-apex', name: 'Apex Modular & Joinery', email: 'quotes@apexmodular.in', role: 'Vendor', specialty: 'Turnkey Millwork & Partitions', company: 'Apex Modular Systems', avatar_initials: 'AM', created_at: '2026-11-12T12:15:00Z' },
    { id: 'v-brassform', name: 'Brass & Form Bespoke', email: 'sales@brassandform.in', role: 'Vendor', specialty: 'Bespoke Joinery & Metalwork', company: 'Brass & Form Craft', avatar_initials: 'BF', created_at: '2026-11-12T12:30:00Z' },
    { id: 'v-lumencraft', name: 'LumenCraft Architectural', email: 'rfq@lumencraft.in', role: 'Vendor', specialty: 'Architectural Lighting & Controls', company: 'LumenCraft India', avatar_initials: 'LC', created_at: '2026-11-13T09:00:00Z' },
    { id: 'v-stoneterra', name: 'Stone & Terra Surfaces', email: 'estimates@stoneterra.in', role: 'Vendor', specialty: 'Natural Stone & Terrazzo', company: 'Stone & Terra Co.', avatar_initials: 'ST', created_at: '2026-11-13T09:30:00Z' },
  ];

  const projects: Project[] = [
    { id: 'proj-meridian', name: 'Meridian Flagship Studio — Indiranagar', client: 'Meridian Hospitality Group', location: 'Bengaluru, KA', area_sqft: 6800, boq_route: 'excel', status: 'Comparison Ready', created_by: 'u-admin-1', created_at: '2026-11-28T09:00:00Z' },
    { id: 'proj-aurelia', name: 'Aurelia Penthouse — Worli Sea Face', client: 'Aurelia Residences', location: 'Mumbai, MH', area_sqft: 4250, boq_route: 'ai_upload', status: 'BOQ Intake', created_by: 'u-admin-1', created_at: '2026-12-08T14:20:00Z' },
  ];

  const packages: Package[] = [
    { id: 'pkg-joinery', project_id: 'proj-meridian', name: 'Architectural Joinery & Millwork', source_route: 'excel', status: 'rfq_issued', created_at: '2026-11-30T10:30:00Z' },
    { id: 'pkg-lighting', project_id: 'proj-meridian', name: 'Architectural Lighting & Automation', source_route: 'excel', status: 'rfq_issued', created_at: '2026-11-30T10:30:00Z' },
    { id: 'pkg-stone', project_id: 'proj-meridian', name: 'Stone, Terrazzo & Wall Cladding', source_route: 'excel', status: 'ready', created_at: '2026-11-30T10:30:00Z' },
    { id: 'pkg-loungeseating', project_id: 'proj-aurelia', name: 'Quick Lounge Loose Furniture', source_route: 'copy_paste', status: 'ready', created_at: '2026-12-10T11:00:00Z' },
  ];

  const boq_items: BoqItem[] = [
    { id: 'boq-101', project_id: 'proj-meridian', package_id: 'pkg-joinery', source_route: 'excel', item_code: 'JN-01', description: 'Fluted White Oak Veneer Wall Panelling', specification: '19mm BWR ply backing, 4mm quarter-cut oak veneer, matte PU polish', quantity: 640, unit: 'Sq.ft', package_name: 'Architectural Joinery & Millwork', validation_status: 'valid', validation_error: '', row_number: 2, created_at: '2026-11-30T10:00:00Z' },
    { id: 'boq-102', project_id: 'proj-meridian', package_id: 'pkg-joinery', source_route: 'excel', item_code: 'JN-02', description: 'Executive Boardroom Credenza (3600mm)', specification: 'Smoked walnut veneer, honed travertine top, soft-close Blum hardware', quantity: 2, unit: 'Nos', package_name: 'Architectural Joinery & Millwork', validation_status: 'valid', validation_error: '', row_number: 3, created_at: '2026-11-30T10:00:00Z' },
    { id: 'boq-103', project_id: 'proj-meridian', package_id: 'pkg-joinery', source_route: 'excel', item_code: 'JN-03', description: 'Acoustic Slatted Ceiling Baffles', specification: '50x100mm ash wood slats over 25mm black acoustic felt', quantity: 420, unit: 'R.ft', package_name: 'Architectural Joinery & Millwork', validation_status: 'valid', validation_error: '', row_number: 4, created_at: '2026-11-30T10:00:00Z' },
    { id: 'boq-104', project_id: 'proj-meridian', package_id: 'pkg-joinery', source_route: 'excel', item_code: 'JN-04', description: 'Full-Height Concealed Pivot Doors', specification: '2700mm x 1050mm, solid core with Dorma concealed pivot & brass inlay', quantity: 6, unit: 'Nos', package_name: 'Architectural Joinery & Millwork', validation_status: 'valid', validation_error: '', row_number: 5, created_at: '2026-11-30T10:00:00Z' },
    { id: 'boq-105', project_id: 'proj-meridian', package_id: 'pkg-lighting', source_route: 'excel', item_code: 'LT-01', description: 'Recessed Trimless Magnetic Track System', specification: '48V black anodized aluminum profile, DALI-2 dimmable driver', quantity: 185, unit: 'R.ft', package_name: 'Architectural Lighting & Automation', validation_status: 'valid', validation_error: '', row_number: 6, created_at: '2026-11-30T10:00:00Z' },
    { id: 'boq-106', project_id: 'proj-meridian', package_id: 'pkg-lighting', source_route: 'excel', item_code: 'LT-02', description: 'CRI 97+ Linear Wall Washer Modules', specification: '2700K warm architectural LED, UGR < 16 anti-glare optics', quantity: 44, unit: 'Nos', package_name: 'Architectural Lighting & Automation', validation_status: 'valid', validation_error: '', row_number: 7, created_at: '2026-11-30T10:00:00Z' },
    { id: 'boq-107', project_id: 'proj-meridian', package_id: 'pkg-lighting', source_route: 'excel', item_code: 'LT-03', description: 'Bespoke Brass Linear Pendant (2400mm)', specification: 'Brushed aged brass housing, opal diffuser, 3000K DALI dimming', quantity: 4, unit: 'Nos', package_name: 'Architectural Lighting & Automation', validation_status: 'valid', validation_error: '', row_number: 8, created_at: '2026-11-30T10:00:00Z' },
    { id: 'boq-108', project_id: 'proj-meridian', package_id: 'pkg-stone', source_route: 'excel', item_code: 'ST-01', description: 'Honed Italian Travertine Slab Flooring', specification: '20mm vein-cut silver travertine, epoxy grouting & diamond honing', quantity: 1450, unit: 'Sq.ft', package_name: 'Stone, Terrazzo & Wall Cladding', validation_status: 'valid', validation_error: '', row_number: 9, created_at: '2026-11-30T10:00:00Z' },
    { id: 'boq-109', project_id: 'proj-meridian', package_id: 'pkg-stone', source_route: 'excel', item_code: 'ST-02', description: 'In-Situ Micro-Terrazzo Feature Wall', specification: 'Warm ivory cementitious matrix with 6mm Sienna marble chips', quantity: 380, unit: 'Sq.ft', package_name: 'Stone, Terrazzo & Wall Cladding', validation_status: 'valid', validation_error: '', row_number: 10, created_at: '2026-11-30T10:00:00Z' },
    { id: 'boq-201', project_id: 'proj-aurelia', package_id: 'pkg-loungeseating', source_route: 'copy_paste', item_code: 'FF-01', description: 'Curved Boucle Modular Lounge Sofa', specification: '4.2m radius custom kiln-dried beech frame, Belgian oatmeal boucle', quantity: 1, unit: 'Set', package_name: 'Quick Lounge Loose Furniture', validation_status: 'bypassed', validation_error: '', row_number: 1, created_at: '2026-12-10T11:00:00Z' },
    { id: 'boq-202', project_id: 'proj-aurelia', package_id: 'pkg-loungeseating', source_route: 'copy_paste', item_code: 'FF-02', description: 'Monolithic Travertine Coffee Table', specification: '1400mm diameter, honed Roman travertine drum base', quantity: 2, unit: 'Nos', package_name: 'Quick Lounge Loose Furniture', validation_status: 'bypassed', validation_error: '', row_number: 2, created_at: '2026-12-10T11:00:00Z' },
  ];

  const rfqs: StoredRfq[] = [
    {
      id: 'rfq-104',
      project_id: 'proj-meridian',
      rfq_code: 'RFQ-2026-104',
      title: 'Meridian Studio — Joinery & Millwork Package',
      package_ids: ['pkg-joinery'],
      vendor_ids: ['v-kalawood', 'v-apex', 'v-brassform'],
      due_date: '2026-12-22',
      status: 'open',
      notes: 'Include sample board delivery within 7 days of award. Rates inclusive of installation & PU finish.',
      created_at: '2026-12-01T11:00:00Z',
    },
    {
      id: 'rfq-105',
      project_id: 'proj-meridian',
      rfq_code: 'RFQ-2026-105',
      title: 'Meridian Studio — Architectural Lighting Package',
      package_ids: ['pkg-lighting'],
      vendor_ids: ['v-lumencraft', 'v-apex'],
      due_date: '2026-12-24',
      status: 'open',
      notes: 'Provide DALI-2 driver warranty certificates (5 yrs) with quote.',
      created_at: '2026-12-03T15:00:00Z',
    },
  ];

  const quotes: Quote[] = [
    {
      id: 'q-kw-1', rfq_id: 'rfq-104', rfq_code: 'RFQ-2026-104', vendor_id: 'v-kalawood', vendor_name: 'KalaWood Architectural Joinery', vendor_initials: 'KW', vendor_specialty: 'Carpentry & Custom Millwork',
      version: 1, channel: 'Portal', submitted_at: '2026-12-05T14:10:00Z', notes: 'Initial BOQ pricing per architectural drawings.', total_amount: 1172800, is_latest: 0,
      items: [
        { id: 'qi-1', quote_id: 'q-kw-1', boq_item_id: 'boq-101', unit_rate: 860, amount: 550400, lead_time_days: 18, remarks: 'A-grade European oak veneer' },
        { id: 'qi-2', quote_id: 'q-kw-1', boq_item_id: 'boq-102', unit_rate: 142000, amount: 284000, lead_time_days: 24, remarks: 'Includes travertine slab' },
        { id: 'qi-3', quote_id: 'q-kw-1', boq_item_id: 'boq-103', unit_rate: 520, amount: 218400, lead_time_days: 16, remarks: 'Ash timber + acoustic backing' },
        { id: 'qi-4', quote_id: 'q-kw-1', boq_item_id: 'boq-104', unit_rate: 20000, amount: 120000, lead_time_days: 20, remarks: 'Dorma BTS hardware included' },
      ],
    },
    {
      id: 'q-kw-2', rfq_id: 'rfq-104', rfq_code: 'RFQ-2026-104', vendor_id: 'v-kalawood', vendor_name: 'KalaWood Architectural Joinery', vendor_initials: 'KW', vendor_specialty: 'Carpentry & Custom Millwork',
      version: 2, channel: 'WhatsApp', submitted_at: '2026-12-09T17:45:00Z', notes: 'Revised fluted oak & baffle rates after value-engineering call.', total_amount: 1094600, is_latest: 1,
      items: [
        { id: 'qi-5', quote_id: 'q-kw-2', boq_item_id: 'boq-101', unit_rate: 795, amount: 508800, lead_time_days: 18, remarks: 'Revised bulk veneer lot discount' },
        { id: 'qi-6', quote_id: 'q-kw-2', boq_item_id: 'boq-102', unit_rate: 136000, amount: 272000, lead_time_days: 22, remarks: 'Travertine sourced directly' },
        { id: 'qi-7', quote_id: 'q-kw-2', boq_item_id: 'boq-103', unit_rate: 460, amount: 193200, lead_time_days: 16, remarks: 'Optimized baffle wastage' },
        { id: 'qi-8', quote_id: 'q-kw-2', boq_item_id: 'boq-104', unit_rate: 20100, amount: 120600, lead_time_days: 20, remarks: 'Dorma BTS hardware included' },
      ],
    },
    {
      id: 'q-ap-1', rfq_id: 'rfq-104', rfq_code: 'RFQ-2026-104', vendor_id: 'v-apex', vendor_name: 'Apex Modular & Joinery', vendor_initials: 'AM', vendor_specialty: 'Turnkey Millwork & Partitions',
      version: 1, channel: 'Portal', submitted_at: '2026-12-07T11:20:00Z', notes: 'Factory-finished CNC joinery, 21-day dispatch.', total_amount: 1118400, is_latest: 1,
      items: [
        { id: 'qi-9', quote_id: 'q-ap-1', boq_item_id: 'boq-101', unit_rate: 840, amount: 537600, lead_time_days: 15, remarks: 'CNC pre-finished panels' },
        { id: 'qi-10', quote_id: 'q-ap-1', boq_item_id: 'boq-102', unit_rate: 128000, amount: 256000, lead_time_days: 18, remarks: 'Best price on credenza' },
        { id: 'qi-11', quote_id: 'q-ap-1', boq_item_id: 'boq-103', unit_rate: 490, amount: 205800, lead_time_days: 14, remarks: 'Modular clip system' },
        { id: 'qi-12', quote_id: 'q-ap-1', boq_item_id: 'boq-104', unit_rate: 19800, amount: 118800, lead_time_days: 18, remarks: 'Standard concealed pivot' },
      ],
    },
    {
      id: 'q-bf-1', rfq_id: 'rfq-104', rfq_code: 'RFQ-2026-104', vendor_id: 'v-brassform', vendor_name: 'Brass & Form Bespoke', vendor_initials: 'BF', vendor_specialty: 'Bespoke Joinery & Metalwork',
      version: 1, channel: 'Email', submitted_at: '2026-12-08T16:05:00Z', notes: 'Bespoke hand-rubbed oil finish on credenzas & brass pivot doors.', total_amount: 1142000, is_latest: 1,
      items: [
        { id: 'qi-13', quote_id: 'q-bf-1', boq_item_id: 'boq-101', unit_rate: 880, amount: 563200, lead_time_days: 21, remarks: 'Hand-finished matte lacquer' },
        { id: 'qi-14', quote_id: 'q-bf-1', boq_item_id: 'boq-102', unit_rate: 139000, amount: 278000, lead_time_days: 25, remarks: 'Custom brass edge trim' },
        { id: 'qi-15', quote_id: 'q-bf-1', boq_item_id: 'boq-103', unit_rate: 470, amount: 197400, lead_time_days: 20, remarks: 'Natural ash oil' },
        { id: 'qi-16', quote_id: 'q-bf-1', boq_item_id: 'boq-104', unit_rate: 17200, amount: 103200, lead_time_days: 18, remarks: 'In-house brass inlay fabrication' },
      ],
    },
    {
      id: 'q-lc-1', rfq_id: 'rfq-105', rfq_code: 'RFQ-2026-105', vendor_id: 'v-lumencraft', vendor_name: 'LumenCraft Architectural', vendor_initials: 'LC', vendor_specialty: 'Architectural Lighting & Controls',
      version: 1, channel: 'Portal', submitted_at: '2026-12-10T10:30:00Z', notes: 'Includes MeanWell DALI-2 drivers & commissioning.', total_amount: 541100, is_latest: 1,
      items: [
        { id: 'qi-17', quote_id: 'q-lc-1', boq_item_id: 'boq-105', unit_rate: 1120, amount: 207200, lead_time_days: 12, remarks: '48V DALI-2 profile' },
        { id: 'qi-18', quote_id: 'q-lc-1', boq_item_id: 'boq-106', unit_rate: 4450, amount: 195800, lead_time_days: 12, remarks: 'CRI 97+ optical louvers' },
        { id: 'qi-19', quote_id: 'q-lc-1', boq_item_id: 'boq-107', unit_rate: 34525, amount: 138100, lead_time_days: 21, remarks: 'Custom aged brass' },
      ],
    },
  ];

  const price_history: PriceHistoryEntry[] = [
    { id: 'ph-1', item_name: 'Fluted White Oak Veneer Wall Panelling', normalized_key: 'fluted white oak veneer wall panelling', unit: 'Sq.ft', rate: 825, vendor_name: 'KalaWood Architectural Joinery', project_name: 'Solstice Bistro — Indiranagar', rfq_code: 'RFQ-2026-078', package_name: 'Architectural Joinery & Millwork', recorded_at: '2026-09-14' },
    { id: 'ph-2', item_name: 'Fluted White Oak Veneer Wall Panelling', normalized_key: 'fluted white oak veneer wall panelling', unit: 'Sq.ft', rate: 850, vendor_name: 'Apex Modular & Joinery', project_name: 'Kora Wellness Club', rfq_code: 'RFQ-2026-091', package_name: 'Architectural Joinery & Millwork', recorded_at: '2026-10-22' },
    { id: 'ph-3', item_name: 'Executive Boardroom Credenza (3600mm)', normalized_key: 'executive boardroom credenza', unit: 'Nos', rate: 138500, vendor_name: 'KalaWood Architectural Joinery', project_name: 'Verve Capital Office', rfq_code: 'RFQ-2026-082', package_name: 'Architectural Joinery & Millwork', recorded_at: '2026-09-29' },
    { id: 'ph-4', item_name: 'Acoustic Slatted Ceiling Baffles', normalized_key: 'acoustic slatted ceiling baffles', unit: 'R.ft', rate: 485, vendor_name: 'Apex Modular & Joinery', project_name: 'Verve Capital Office', rfq_code: 'RFQ-2026-082', package_name: 'Architectural Joinery & Millwork', recorded_at: '2026-09-29' },
    { id: 'ph-5', item_name: 'Full-Height Concealed Pivot Doors', normalized_key: 'full-height concealed pivot doors', unit: 'Nos', rate: 18900, vendor_name: 'Brass & Form Bespoke', project_name: 'Aurelia Penthouse — Phase 1', rfq_code: 'RFQ-2026-096', package_name: 'Architectural Joinery & Millwork', recorded_at: '2026-11-04' },
    { id: 'ph-6', item_name: 'Recessed Trimless Magnetic Track System', normalized_key: 'recessed trimless magnetic track system', unit: 'R.ft', rate: 1180, vendor_name: 'LumenCraft Architectural', project_name: 'Kora Wellness Club', rfq_code: 'RFQ-2026-092', package_name: 'Architectural Lighting & Automation', recorded_at: '2026-10-25' },
    { id: 'ph-7', item_name: 'CRI 97+ Linear Wall Washer Modules', normalized_key: 'cri 97 linear wall washer modules', unit: 'Nos', rate: 4600, vendor_name: 'LumenCraft Architectural', project_name: 'Solstice Bistro — Indiranagar', rfq_code: 'RFQ-2026-079', package_name: 'Architectural Lighting & Automation', recorded_at: '2026-09-18' },
    { id: 'ph-8', item_name: 'Honed Italian Travertine Slab Flooring', normalized_key: 'honed italian travertine slab flooring', unit: 'Sq.ft', rate: 680, vendor_name: 'Stone & Terra Surfaces', project_name: 'Aurelia Penthouse — Phase 1', rfq_code: 'RFQ-2026-097', package_name: 'Stone, Terrazzo & Wall Cladding', recorded_at: '2026-11-08' },
    { id: 'ph-9', item_name: 'In-Situ Micro-Terrazzo Feature Wall', normalized_key: 'in-situ micro-terrazzo feature wall', unit: 'Sq.ft', rate: 410, vendor_name: 'Stone & Terra Surfaces', project_name: 'Solstice Bistro — Indiranagar', rfq_code: 'RFQ-2026-080', package_name: 'Stone, Terrazzo & Wall Cladding', recorded_at: '2026-09-20' },
    { id: 'ph-10', item_name: 'Curved Boucle Modular Lounge Sofa', normalized_key: 'curved boucle modular lounge sofa', unit: 'Set', rate: 245000, vendor_name: 'Brass & Form Bespoke', project_name: 'Noor Boutique Hotel', rfq_code: 'RFQ-2026-064', package_name: 'Quick Lounge Loose Furniture', recorded_at: '2026-08-19' },
    { id: 'ph-11', item_name: 'Monolithic Travertine Coffee Table', normalized_key: 'monolithic travertine coffee table', unit: 'Nos', rate: 68000, vendor_name: 'Stone & Terra Surfaces', project_name: 'Noor Boutique Hotel', rfq_code: 'RFQ-2026-064', package_name: 'Quick Lounge Loose Furniture', recorded_at: '2026-08-19' },
  ];

  return {
    users,
    projects,
    packages,
    boq_items,
    rfqs,
    quotes,
    selections: [],
    price_history,
  };
}

function loadState(): LocalDbState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) return JSON.parse(raw) as LocalDbState;
  } catch {
    // ignore corrupted storage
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
      quotes: state.quotes
        .filter((q) => q.rfq_id === r.id)
        .slice()
        .reverse(),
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

  return { project, packages, boq_items, error_report, rfqs, selections };
}

export function localBootstrap(projectId?: string): BootstrapPayload {
  const state = loadState();
  const activeId = projectId || state.projects[0]?.id;
  return {
    users: state.users,
    projects: state.projects,
    active_project: activeId ? buildBundle(state, activeId) : null,
    price_history: state.price_history,
  };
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
}): User {
  const state = loadState();
  const initials =
    payload.name
      .trim()
      .split(/\s+/)
      .map((p) => p[0]?.toUpperCase() || '')
      .join('')
      .slice(0, 2) || 'TM';
  const user: User = {
    id: uid('u'),
    name: payload.name.trim(),
    email: payload.email.trim(),
    role: payload.role as User['role'],
    specialty: payload.specialty.trim(),
    company: payload.company.trim(),
    avatar_initials: initials,
    created_at: nowIso(),
  };
  state.users.push(user);
  saveState(state);
  return user;
}

export function localCreateProject(payload: {
  name: string;
  client: string;
  location: string;
  area_sqft: number;
  boq_route: string;
  created_by: string;
}): ProjectBundle {
  const state = loadState();
  const proj: Project = {
    id: uid('proj'),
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
  saveState(state);
  return buildBundle(state, proj.id);
}

function validateBoqDraft(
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
    lines: Array<{
      item_code?: string;
      description: string;
      specification?: string;
      quantity: number;
      unit: string;
    }>;
  },
): ProjectBundle {
  const state = loadState();
  const created = nowIso();
  const pkgId = uid('pkg');
  state.packages.push({
    id: pkgId,
    project_id: projectId,
    name: payload.package_name.trim(),
    source_route: 'copy_paste',
    status: 'ready',
    created_at: created,
  });
  payload.lines.forEach((line, idx) => {
    state.boq_items.push({
      id: uid('boq'),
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
  const proj = state.projects.find((p) => p.id === projectId);
  if (proj) {
    proj.boq_route = 'copy_paste';
    proj.status = 'Packages Ready';
  }
  saveState(state);
  return buildBundle(state, projectId);
}

export async function localUploadExcelBoq(projectId: string, file: File): Promise<ProjectBundle> {
  const buf = await file.arrayBuffer();
  const wb = XLSX.read(buf, { type: 'array' });
  const ws = wb.Sheets[wb.SheetNames[0]];
  const rows = XLSX.utils.sheet_to_json<unknown[]>(ws, { header: 1 });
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

  const state = loadState();
  state.boq_items = state.boq_items.filter((i) => !(i.project_id === projectId && !i.package_id));
  const validated = validateBoqDraft(projectId, 'excel', rawRows);
  state.boq_items.push(...validated);

  const proj = state.projects.find((p) => p.id === projectId);
  if (proj) {
    proj.boq_route = 'excel';
    proj.status = validated.some((v) => v.validation_status === 'error')
      ? 'Validation Errors'
      : 'Validated — Ready to Package';
  }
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
  if (opts.file && opts.file.name.toLowerCase().endsWith('.xlsx')) {
    return localUploadExcelBoq(projectId, opts.file);
  }
  const text = opts.file ? await opts.file.text() : opts.rawText || '';
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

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
  state.boq_items = state.boq_items.filter((i) => !(i.project_id === projectId && !i.package_id));
  const validated = validateBoqDraft(projectId, 'ai_upload', drafted);
  state.boq_items.push(...validated);

  const proj = state.projects.find((p) => p.id === projectId);
  if (proj) {
    proj.boq_route = 'ai_upload';
    proj.status = validated.some((v) => v.validation_status === 'error')
      ? 'Validation Errors'
      : 'Validated — Ready to Package';
  }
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
  const revalidated = validateBoqDraft(projectId, 'excel', rows);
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
  const proj = state.projects.find((p) => p.id === projectId);
  if (proj) {
    proj.status = state.boq_items.some((b) => b.project_id === projectId && !b.package_id && b.validation_status === 'error')
      ? 'Validation Errors'
      : 'Validated — Ready to Package';
  }
  saveState(state);
  return buildBundle(state, projectId);
}

export function localCreatePackagesFromBoq(projectId: string): ProjectBundle {
  const state = loadState();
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

  const proj = state.projects.find((p) => p.id === projectId);
  if (proj) proj.status = 'Packages Ready';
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
  let n = 104 + state.rfqs.length + 1;
  let rfqCode = `RFQ-2026-${n}`;
  while (state.rfqs.some((r) => r.rfq_code === rfqCode)) {
    n += 1;
    rfqCode = `RFQ-2026-${n}`;
  }
  state.rfqs.push({
    id: uid('rfq'),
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
  const proj = state.projects.find((p) => p.id === projectId);
  if (proj) proj.status = 'RFQ Issued';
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
  const vendor = state.users.find((u) => u.id === payload.vendor_id);
  if (!vendor) throw new Error('Vendor not found.');
  const proj = state.projects.find((p) => p.id === rfq.project_id)!;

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
    total_amount: Math.round(total * 100) / 100,
    is_latest: 1,
    items: qItems,
  });
  proj.status = 'Comparison Ready';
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
  state.selections = state.selections.filter((s) => s.rfq_id !== payload.rfq_id);
  const selectedAt = nowIso();
  for (const aw of payload.awards) {
    const vendor = state.users.find((u) => u.id === aw.vendor_id);
    const pkg = state.packages.find((p) => p.id === aw.package_id);
    state.selections.push({
      id: uid('sel'),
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
      handoff_status: 'ready_for_external_po',
    });
    if (pkg) pkg.status = 'awarded';
  }
  const rfq = state.rfqs.find((r) => r.id === payload.rfq_id);
  if (rfq) rfq.status = 'awarded';
  const proj = state.projects.find((p) => p.id === projectId);
  if (proj) proj.status = 'Vendor Selected (PO Outside Scope)';
  saveState(state);
  return buildBundle(state, projectId);
}

export function localFetchPriceHistory(q = ''): PriceHistoryEntry[] {
  const state = loadState();
  if (!q.trim()) return state.price_history;
  const low = q.trim().toLowerCase();
  return state.price_history.filter(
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
    const rate = Number(String(rawRate).replace(/,/g, '').trim());
    if (Number.isNaN(rate)) continue;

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
