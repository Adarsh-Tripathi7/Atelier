import { motion } from 'framer-motion';
import {
  ArrowRight,
  ArrowUpRight,
  CheckCircle2,
  ClipboardPaste,
  FileSpreadsheet,
  GitBranch,
  History,
  Layers,
  MessageSquare,
  Scale,
  Sparkles,
  Users,
} from 'lucide-react';
import type { PriceHistoryEntry, ProjectBundle, User, WorkspaceTab } from '../types';
import { formatCurrency } from '../api';

interface WorkflowOverviewProps {
  bundle: ProjectBundle | null;
  users: User[];
  priceHistory: PriceHistoryEntry[];
  onNavigate: (tab: WorkspaceTab) => void;
}

const fadeUp = {
  hidden: { opacity: 0, y: 14 },
  visible: (i: number) => ({
    opacity: 1,
    y: 0,
    transition: { duration: 0.42, delay: i * 0.05, ease: [0.22, 1, 0.36, 1] as const },
  }),
};

export function WorkflowOverview({
  bundle,
  users,
  priceHistory,
  onNavigate,
}: WorkflowOverviewProps) {
  const project = bundle?.project;
  const boqCount = bundle?.boq_items.length ?? 0;
  const errorCount = bundle?.error_report.length ?? 0;
  const pkgCount = bundle?.packages.length ?? 0;
  const rfqCount = bundle?.rfqs.length ?? 0;
  const quoteCount = bundle?.rfqs.reduce((acc, r) => acc + r.quotes.length, 0) ?? 0;
  const selectionCount = bundle?.selections.length ?? 0;

  const lanes = [
    {
      lane: '01 · ADMIN',
      actor: 'People',
      tab: 'admin' as WorkspaceTab,
      nodes: [
        { title: 'Onboard team members', sub: `${users.length} active users & vendors`, kind: 'people' },
        { title: 'Create project', sub: project ? project.name : 'Holds BOQ, RFQs, quotes, selection', kind: 'people' },
        { title: 'BOQ route?', sub: 'Select intake path', kind: 'decision' },
      ],
    },
    {
      lane: '02 · BOQ INPUT',
      actor: '3 Intake Routes',
      tab: 'boq' as WorkspaceTab,
      nodes: [
        { title: 'Copy-paste a package', sub: 'Fast-track straight to Create RFQ', kind: 'people' },
        { title: 'Upload Excel BOQ', sub: 'Excel template under project', kind: 'people' },
        { title: 'Create BOQ with AI upload', sub: 'AI reads file & drafts lines', kind: 'software' },
      ],
    },
    {
      lane: '03 · DESIGN & TECHNO-COMMERCIAL',
      actor: 'Validation Gate',
      tab: 'boq' as WorkspaceTab,
      nodes: [
        { title: 'Validate rows', sub: 'Checks quantity, unit, package', kind: 'software' },
        { title: 'Errors?', sub: errorCount > 0 ? `${errorCount} row errors flagged` : 'Error report -> fix & re-upload', kind: 'decision' },
        { title: 'Create packages', sub: `${pkgCount} packages grouped`, kind: 'software' },
      ],
    },
    {
      lane: '04 · PURCHASE TEAM',
      actor: 'RFQ & Selection',
      tab: 'purchase' as WorkspaceTab,
      nodes: [
        { title: 'Create RFQ', sub: `${rfqCount} issued · Unique RFQ codes`, kind: 'people' },
        { title: 'Compare quotes', sub: 'Rates, totals, best quote marked', kind: 'software' },
        { title: 'Select vendor', sub: selectionCount > 0 ? `${selectionCount} award(s) finalized` : 'Per package or split per line', kind: 'people' },
        { title: 'PO software', sub: 'Separate, outside this scope', kind: 'external' },
      ],
    },
    {
      lane: '05 · VENDORS',
      actor: 'Multi-Channel Quotes',
      tab: 'vendor' as WorkspaceTab,
      nodes: [
        { title: 'Vendor responds', sub: 'Portal, email, WhatsApp · Revisable until due', kind: 'people' },
        { title: 'Save quote', sub: `${quoteCount} quote version(s) matched by RFQ code`, kind: 'software' },
      ],
    },
    {
      lane: '06 · PRICE HISTORY',
      actor: 'System Memory',
      tab: 'history' as WorkspaceTab,
      nodes: [
        { title: 'Price history', sub: `${priceHistory.length} item-wise rates indexed for new packages`, kind: 'software' },
      ],
    },
  ];

  return (
    <div className="space-y-16 pb-16">
      {/* Anthropic-inspired Sans -> Serif Editorial Hero */}
      <section className="pt-6 md:pt-10">
        <div className="max-w-4xl">
          <div className="mb-5 flex flex-wrap items-center gap-3">
            <span className="inline-flex items-center gap-2 rounded-full border border-[#dedcd1] bg-[#f5f4ed] px-3.5 py-1 text-[13px] font-medium text-[#30302e]">
              <span className="h-1.5 w-1.5 rounded-full bg-[#ff385c]" />
              Interior Procurement · Scope v1.0
            </span>
            {project && (
              <span className="text-[13px] text-[#5e5d59]">
                Active project: <span className="font-medium text-[#141413]">{project.name}</span>
              </span>
            )}
          </div>

          <motion.h1
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
            className="text-[36px] leading-[1.15] tracking-[-0.025em] text-[#141413] md:text-[46px] md:leading-[1.14]"
          >
            <span className="font-sans-ui font-bold">
              RFQ orchestration for interior studios,{' '}
            </span>
            <span className="font-serif-editorial font-normal italic text-[#30302e]">
              built to carry every BOQ from rough brief to vendor award and item-wise price memory.
            </span>
          </motion.h1>

          <motion.p
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.45, delay: 0.08 }}
            className="mt-5 max-w-2xl text-[17px] leading-[1.5] text-[#5e5d59]"
          >
            Every stage below is wired to live Python data processing—real{' '}
            <code className="font-mono-index rounded bg-[#e8e6dc] px-1.5 py-0.5 text-[13px] text-[#30302e]">
              .xlsx
            </code>{' '}
            validation, AI-assisted line drafting, multi-channel quote versioning, and split-line vendor selection.
          </motion.p>

          <motion.div
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.45, delay: 0.14 }}
            className="mt-7 flex flex-wrap items-center gap-3"
          >
            <button
              onClick={() => onNavigate('boq')}
              className="pressable inline-flex h-11 items-center gap-2 rounded-full bg-[#ff385c] px-6 text-[15px] font-medium text-white hover:bg-[#e00b41]"
            >
              Open BOQ Intake Studio
              <ArrowRight className="h-4 w-4" />
            </button>
            <button
              onClick={() => onNavigate('purchase')}
              className="pressable inline-flex h-11 items-center gap-2 rounded-full border border-[#dedcd1] bg-[#f5f4ed] px-5 text-[15px] font-medium text-[#141413] hover:bg-[#e8e6dc]"
            >
              Compare Vendor Quotes
              <ArrowUpRight className="h-4 w-4 text-[#5e5d59]" />
            </button>
            <button
              onClick={() => onNavigate('vendor')}
              className="pressable inline-flex h-11 items-center gap-2 rounded-full px-4 text-[14px] font-medium text-[#0066cc] hover:underline"
            >
              Simulate Vendor Reply (Portal / Email / WhatsApp)
            </button>
          </motion.div>
        </div>

        {/* Hairline Ruled Live Telemetry Bar */}
        <div className="mt-12 grid grid-cols-2 border-y border-[#dedcd1] sm:grid-cols-3 lg:grid-cols-6">
          {[
            { label: 'Team & vendors', value: `${users.length}`, sub: 'Onboarded profiles', tab: 'admin' as WorkspaceTab },
            { label: 'BOQ line items', value: `${boqCount}`, sub: errorCount ? `${errorCount} errors flagged` : 'All validated / ready', tab: 'boq' as WorkspaceTab },
            { label: 'Packages', value: `${pkgCount}`, sub: 'Grouped by trade', tab: 'boq' as WorkspaceTab },
            { label: 'Active RFQs', value: `${rfqCount}`, sub: 'Unique RFQ codes', tab: 'purchase' as WorkspaceTab },
            { label: 'Saved quotes', value: `${quoteCount}`, sub: 'All versions kept', tab: 'vendor' as WorkspaceTab },
            { label: 'Price archive', value: `${priceHistory.length}`, sub: priceHistory[0] ? `Latest ${formatCurrency(priceHistory[0].rate)}` : 'Item-wise rates', tab: 'history' as WorkspaceTab },
          ].map((stat, idx) => (
            <button
              key={stat.label}
              onClick={() => onNavigate(stat.tab)}
              className={`pressable group border-[#dedcd1] p-5 text-left transition-colors hover:bg-[#f5f4ed] ${
                idx !== 0 ? 'lg:border-l' : ''
              } ${idx % 2 === 1 ? 'border-l sm:border-l' : ''} ${idx >= 2 ? 'border-t lg:border-t-0' : ''}`}
            >
              <div className="text-[13px] font-medium text-[#5e5d59]">
                {stat.label}
              </div>
              <div className="tabular-nums mt-2 text-[28px] font-semibold tracking-tight text-[#141413]">
                {stat.value}
              </div>
              <div className="mt-1 flex items-center justify-between text-[13px] text-[#5e5d59]">
                <span className="truncate">{stat.sub}</span>
                <ArrowUpRight className="h-3.5 w-3.5 shrink-0 opacity-0 transition-opacity group-hover:opacity-100" />
              </div>
            </button>
          ))}
        </div>
      </section>

      {/* Interactive 6-Lane Architecture Map */}
      <section>
        <div className="mb-6 flex flex-wrap items-end justify-between gap-4 border-b border-[#dedcd1] pb-4">
          <div>
            <div className="text-[13px] font-medium text-[#5e5d59]">
              Interactive process map
            </div>
            <h2 className="mt-0.5 text-[24px] font-semibold tracking-[-0.02em] text-[#141413]">
              Six swimlanes from onboarding to price history
            </h2>
          </div>

          <div className="flex flex-wrap items-center gap-4 text-[12px] text-[#5e5d59]">
            <span className="inline-flex items-center gap-1.5">
              <span className="h-3 w-3 rounded-[3px] border border-[#c2c0b6] bg-white" />
              Done by people
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-3 w-3 rounded-[3px] border border-[#0066cc]/35 bg-[#0066cc]/10" />
              Done by the software
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-3 w-3 rotate-45 rounded-[2px] border border-[#a15c07]/50 bg-[#fef3c7]" />
              Decision
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-3 w-3 rounded-[3px] border border-dashed border-[#87867f] bg-transparent" />
              Outside this scope
            </span>
          </div>
        </div>

        <div className="architectural-grid overflow-hidden rounded-2xl border border-[#dedcd1] bg-[#faf9f5]">
          {lanes.map((lane, laneIdx) => (
            <motion.div
              key={lane.lane}
              custom={laneIdx}
              initial="hidden"
              animate="visible"
              variants={fadeUp}
              className={`grid grid-cols-1 gap-4 p-5 md:grid-cols-12 md:items-center ${
                laneIdx !== lanes.length - 1 ? 'border-b border-[#dedcd1]' : ''
              }`}
            >
              <div className="md:col-span-3">
                <div className="text-[13px] font-semibold text-[#141413]">
                  {lane.lane}
                </div>
                <div className="mt-0.5 text-[13px] text-[#5e5d59]">
                  {lane.actor}
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-3 md:col-span-9">
                {lane.nodes.map((node, nIdx) => {
                  const styleMap: Record<string, string> = {
                    people: 'border-[#c2c0b6] bg-white text-[#141413] hover:border-[#141413]',
                    software: 'border-[#0066cc]/30 bg-[#f0f6fc] text-[#141413] hover:border-[#0066cc]',
                    decision: 'border-[#d97706]/45 bg-[#fef9ec] text-[#7c4606] hover:border-[#a15c07]',
                    external: 'border-dashed border-[#87867f] bg-[#f5f4ed]/70 text-[#5e5d59]',
                  };
                  return (
                    <div key={node.title} className="flex items-center gap-3">
                      <button
                        onClick={() => onNavigate(lane.tab)}
                        className={`pressable rounded-xl border px-4 py-2.5 text-left transition-colors ${styleMap[node.kind]}`}
                      >
                        <div className="flex items-center gap-2 text-[14px] font-semibold">
                          <span>{node.title}</span>
                          {node.kind === 'software' && (
                            <span className="rounded-full bg-[#0066cc]/12 px-2 py-0.5 text-[11px] font-medium text-[#0066cc]">
                              Software
                            </span>
                          )}
                        </div>
                        <div className="mt-0.5 text-[12px] text-[#5e5d59]">{node.sub}</div>
                      </button>
                      {nIdx < lane.nodes.length - 1 && (
                        <ArrowRight className="hidden h-3.5 w-3.5 text-[#b0aea5] sm:block" />
                      )}
                    </div>
                  );
                })}
              </div>
            </motion.div>
          ))}
        </div>
      </section>

      {/* Dark Contrast Band (Anthropic / Apple alternating surface rhythm) */}
      <section className="-mx-4 rounded-2xl bg-[#141413] px-6 py-12 text-[#faf9f5] sm:mx-0 sm:px-10">
        <div className="mb-8 flex flex-wrap items-end justify-between gap-4 border-b border-[#3d3d3a] pb-6">
          <div>
            <div className="text-[13px] font-medium text-[#b0aea5]">
              Three BOQ routes, one procurement spine
            </div>
            <h2 className="mt-1 text-[28px] font-semibold tracking-[-0.025em] text-white">
              Engineered around real interior site workflows
            </h2>
          </div>
          <button
            onClick={() => onNavigate('boq')}
            className="pressable inline-flex items-center gap-2 rounded-full bg-[#faf9f5] px-5 py-2 text-[14px] font-medium text-[#141413] hover:bg-[#e8e6dc]"
          >
            Try All 3 BOQ Routes
            <ArrowRight className="h-4 w-4" />
          </button>
        </div>

        <div className="grid grid-cols-1 gap-8 md:grid-cols-3">
          {[
            {
              icon: ClipboardPaste,
              tag: 'ROUTE 01 · FAST TRACK',
              title: 'Copy-paste a package',
              desc: 'Need quick joinery or furniture rates? Paste lines directly and jump straight to Create RFQ—skipping Excel formatting and validation.',
              action: () => onNavigate('boq'),
            },
            {
              icon: FileSpreadsheet,
              tag: 'ROUTE 02 · STRUCTURED',
              title: 'Upload Excel BOQ + Validation Loop',
              desc: 'Real Python openpyxl validation checks quantity, unit, and package. Errors trigger an exact row report for fixing and re-uploading before package split.',
              action: () => onNavigate('boq'),
            },
            {
              icon: Sparkles,
              tag: 'ROUTE 03 · AI DRAFTING',
              title: 'Create BOQ with AI upload',
              desc: 'Upload unstructured briefs, room schedules, or CSVs. The parser drafts structured BOQ lines and routes them through the validation gate.',
              action: () => onNavigate('boq'),
            },
            {
              icon: MessageSquare,
              tag: 'MULTI-CHANNEL INTAKE',
              title: 'Portal, Email & WhatsApp quotes',
              desc: 'Vendors submit through any channel using their unique RFQ code. Every revision up to the due date is versioned without overwriting history.',
              action: () => onNavigate('vendor'),
            },
            {
              icon: Scale,
              tag: 'GRANULAR AWARDING',
              title: 'Package or split-line selection',
              desc: 'Compare rates side-by-side with the best quote highlighted, then award an entire package or cherry-pick the best vendor per line item.',
              action: () => onNavigate('purchase'),
            },
            {
              icon: History,
              tag: 'INSTITUTIONAL MEMORY',
              title: 'Live item-wise price history',
              desc: 'Every saved quote feeds a searchable rate archive that surfaces historical benchmarks whenever you price a new package.',
              action: () => onNavigate('history'),
            },
          ].map((card) => {
            const Icon = card.icon;
            return (
              <button
                key={card.title}
                onClick={card.action}
                className="pressable group border-t border-[#3d3d3a] pt-5 text-left"
              >
                <div className="flex items-center justify-between">
                  <span className="text-[12px] font-medium text-[#87867f]">
                    {card.tag}
                  </span>
                  <Icon className="h-4 w-4 text-[#87867f] transition-colors group-hover:text-white" />
                </div>
                <h3 className="mt-3 text-[18px] font-semibold text-white group-hover:text-[#2997ff]">
                  {card.title}
                </h3>
                <p className="mt-2 text-[14px] leading-[1.55] text-[#b0aea5]">
                  {card.desc}
                </p>
              </button>
            );
          })}
        </div>
      </section>

      {/* Subtle Footer Verification Callout */}
      <div className="flex flex-wrap items-center justify-between gap-4 border-t border-[#dedcd1] pt-6 text-[13px] text-[#5e5d59]">
        <div className="flex items-center gap-2">
          <Users className="h-4 w-4 text-[#87867f]" />
          <span>Switch projects or onboard team members in Admin</span>
        </div>
        <div className="flex items-center gap-5">
          <span className="inline-flex items-center gap-1.5">
            <Layers className="h-3.5 w-3.5" /> Auto-packaging
          </span>
          <span className="inline-flex items-center gap-1.5">
            <GitBranch className="h-3.5 w-3.5" /> Quote versioning
          </span>
          <span className="inline-flex items-center gap-1.5">
            <CheckCircle2 className="h-3.5 w-3.5 text-[#1b6b46]" /> Split-line award
          </span>
        </div>
      </div>
    </div>
  );
}
