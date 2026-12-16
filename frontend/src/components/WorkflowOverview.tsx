import { useState } from 'react';
import { motion } from 'framer-motion';
import {
  AlertTriangle,
  ArrowRight,
  ArrowUpRight,
  CheckCircle2,
  ChevronDown,
  ClipboardPaste,
  FileSpreadsheet,
  GitBranch,
  History,
  Layers,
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
  hidden: { opacity: 0, y: 12 },
  visible: (i: number) => ({
    opacity: 1,
    y: 0,
    transition: { duration: 0.35, delay: i * 0.04, ease: [0.22, 1, 0.36, 1] as const },
  }),
};

export function WorkflowOverview({
  bundle,
  users,
  priceHistory,
  onNavigate,
}: WorkflowOverviewProps) {
  const [showBlueprint, setShowBlueprint] = useState(false);

  const project = bundle?.project;
  const boqCount = bundle?.boq_items.length ?? 0;
  const errorCount = bundle?.error_report.length ?? 0;
  const pkgCount = bundle?.packages.length ?? 0;
  const rfqCount = bundle?.rfqs.length ?? 0;
  const quoteCount = bundle?.rfqs.reduce((acc, r) => acc + r.quotes.length, 0) ?? 0;
  const selectionCount = bundle?.selections.length ?? 0;
  const vendorCount = users.filter((u) => u.role === 'Vendor').length;

  // Determine clear executive next step based on live project state
  const nextStep = (() => {
    if (!project) {
      return {
        badge: 'Step 1 of 4 · Setup',
        title: 'Create your first interior project',
        desc: 'Set up a project container and onboard your estimators, buyers, and vendors.',
        cta: 'Go to Projects & Team',
        tab: 'admin' as WorkspaceTab,
        tone: 'neutral' as const,
      };
    }
    if (errorCount > 0) {
      return {
        badge: 'Action Required · BOQ Validation',
        title: `${errorCount} BOQ row${errorCount > 1 ? 's' : ''} require clarification`,
        desc: 'Fix missing quantities, units, or package categories so trade packages can be generated.',
        cta: 'Review & Fix BOQ',
        tab: 'boq' as WorkspaceTab,
        tone: 'warn' as const,
      };
    }
    if (boqCount === 0 || pkgCount === 0) {
      return {
        badge: 'Step 2 of 4 · BOQ Intake',
        title: boqCount === 0 ? 'Add line items to your BOQ' : 'Group validated items into packages',
        desc:
          boqCount === 0
            ? 'Paste a quick list, upload an Excel template, or draft structured lines from project notes.'
            : 'All BOQ rows are validated. Group them by trade package to prepare vendor RFQs.',
        cta: boqCount === 0 ? 'Open BOQ Intake' : 'Create Trade Packages',
        tab: 'boq' as WorkspaceTab,
        tone: 'neutral' as const,
      };
    }
    if (rfqCount === 0) {
      return {
        badge: 'Step 3 of 4 · Tender',
        title: `${pkgCount} trade package${pkgCount > 1 ? 's' : ''} ready for vendor quotes`,
        desc: 'Create an RFQ, generate its tracking code, and send Excel quote sheets in one click.',
        cta: 'Create RFQ',
        tab: 'purchase' as WorkspaceTab,
        tone: 'neutral' as const,
      };
    }
    if (selectionCount === 0) {
      return {
        badge: 'Step 4 of 4 · Comparison & Award',
        title:
          quoteCount > 0
            ? `${quoteCount} vendor quote${quoteCount > 1 ? 's' : ''} recorded — ready to compare`
            : 'Awaiting vendor responses',
        desc:
          quoteCount > 0
            ? 'Review side-by-side vendor rates, inspect lowest-cost lines, and confirm your final selection.'
            : 'Dispatch the RFQ Excel via Email or WhatsApp, or upload returned vendor sheets.',
        cta: quoteCount > 0 ? 'Compare & Award' : 'Manage RFQ Dispatch',
        tab: 'purchase' as WorkspaceTab,
        tone: 'neutral' as const,
      };
    }
    return {
      badge: 'Completed · Ready for External PO',
      title: 'Vendor selection confirmed',
      desc: 'Export the finalized award summary for your Purchase Order software, or start a new package RFQ.',
      cta: 'View Award Summary',
      tab: 'purchase' as WorkspaceTab,
      tone: 'done' as const,
    };
  })();

  const stages = [
    {
      num: '01',
      label: 'Project & Vendors',
      sub: project ? `${vendorCount} vendors linked` : 'Create project',
      done: Boolean(project && vendorCount > 0),
      active: !project,
      tab: 'admin' as WorkspaceTab,
    },
    {
      num: '02',
      label: 'BOQ & Packaging',
      sub: errorCount > 0 ? `${errorCount} rows need review` : `${pkgCount} package(s) ready`,
      done: pkgCount > 0 && errorCount === 0,
      active: Boolean(project) && (pkgCount === 0 || errorCount > 0),
      tab: 'boq' as WorkspaceTab,
    },
    {
      num: '03',
      label: 'RFQs & Quotes',
      sub: `${rfqCount} RFQ(s) · ${quoteCount} quote(s)`,
      done: rfqCount > 0 && quoteCount > 0,
      active: pkgCount > 0 && (rfqCount === 0 || quoteCount === 0),
      tab: 'purchase' as WorkspaceTab,
    },
    {
      num: '04',
      label: 'Vendor Selection',
      sub: selectionCount > 0 ? `${selectionCount} award(s) confirmed` : 'Pending award',
      done: selectionCount > 0,
      active: rfqCount > 0 && quoteCount > 0 && selectionCount === 0,
      tab: 'purchase' as WorkspaceTab,
    },
  ];

  const lanes = [
    {
      lane: '01 · ADMIN',
      actor: 'Setup',
      tab: 'admin' as WorkspaceTab,
      nodes: [
        { title: 'Onboard team & vendors', sub: `${users.length} active profiles`, kind: 'people' },
        { title: 'Create project', sub: project ? project.name : 'Project container', kind: 'people' },
        { title: 'Choose BOQ route', sub: 'Copy-paste, Excel, or AI brief', kind: 'decision' },
      ],
    },
    {
      lane: '02 · BOQ INPUT',
      actor: '3 Intake Routes',
      tab: 'boq' as WorkspaceTab,
      nodes: [
        { title: 'Copy-paste a package', sub: 'Fast-track straight to RFQ', kind: 'people' },
        { title: 'Upload Excel BOQ', sub: 'Structured .xlsx upload', kind: 'people' },
        { title: 'AI brief extraction', sub: 'Drafts lines from notes or CSV', kind: 'software' },
      ],
    },
    {
      lane: '03 · VALIDATION',
      actor: 'Design & Commercial',
      tab: 'boq' as WorkspaceTab,
      nodes: [
        { title: 'Validate rows', sub: 'Checks quantity, unit, package', kind: 'software' },
        { title: 'Errors?', sub: errorCount > 0 ? `${errorCount} flagged` : 'Error report & inline fix', kind: 'decision' },
        { title: 'Create packages', sub: `${pkgCount} packages grouped`, kind: 'software' },
      ],
    },
    {
      lane: '04 · PURCHASE',
      actor: 'Tendering & Award',
      tab: 'purchase' as WorkspaceTab,
      nodes: [
        { title: 'Create RFQ', sub: `${rfqCount} issued · Unique RFQ codes`, kind: 'people' },
        { title: 'Compare quotes', sub: 'Rates, totals, best quote marked', kind: 'software' },
        { title: 'Select vendor', sub: selectionCount > 0 ? `${selectionCount} finalized` : 'Per package or split per line', kind: 'people' },
        { title: 'PO software', sub: 'Handled externally', kind: 'external' },
      ],
    },
    {
      lane: '05 · VENDORS',
      actor: 'Multi-Channel Quotes',
      tab: 'purchase' as WorkspaceTab,
      nodes: [
        { title: 'Submit or revise', sub: 'Portal, Email, WhatsApp until due', kind: 'people' },
        { title: 'Auto-capture & version', sub: `${quoteCount} saved quote version(s)`, kind: 'software' },
      ],
    },
    {
      lane: '06 · PRICE HISTORY',
      actor: 'Rate Memory',
      tab: 'history' as WorkspaceTab,
      nodes: [
        { title: 'Item-wise rate archive', sub: `${priceHistory.length} recorded benchmarks`, kind: 'software' },
      ],
    },
  ];

  return (
    <div className="space-y-12 pb-16">
      {/* Executive Hero + Guided Next Action */}
      <section className="pt-4 md:pt-8">
        <div className="grid grid-cols-1 gap-8 lg:grid-cols-12 lg:items-end">
          <div className="lg:col-span-7">
            {project && (
              <div className="mb-3 inline-flex items-center gap-2 rounded-full border border-[#e5e5e5] bg-white px-3.5 py-1 text-[12.5px] text-[#5e5d59]">
                <span className="h-1.5 w-1.5 rounded-full bg-[#ff385c]" />
                <span>Active project:</span>
                <span className="font-semibold text-[#1d1d1f]">{project.name}</span>
              </div>
            )}

            <motion.h1
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.4, ease: [0.22, 1, 0.36, 1] }}
              className="text-[34px] leading-[1.15] tracking-[-0.025em] text-[#141413] md:text-[42px]"
            >
              <span className="font-sans-ui font-bold">Studio procurement, </span>
              <span className="font-serif-editorial font-normal italic text-[#30302e]">
                structured from BOQ to vendor award.
              </span>
            </motion.h1>

            <p className="mt-3 max-w-xl text-[15.5px] leading-relaxed text-[#5e5d59]">
              Validate Bill of Quantities sheets, dispatch Excel RFQs via Email or WhatsApp, compare versioned quotes, and maintain item-wise rate benchmarks.
            </p>
          </div>

          {/* Highlighted Recommended Next Step Card */}
          <div className="lg:col-span-5">
            <div
              className={`rounded-2xl border p-6 surface-float ${
                nextStep.tone === 'warn'
                  ? 'border-[#c13515]/35 bg-[#fef2f2]'
                  : nextStep.tone === 'done'
                    ? 'border-[#1b6b46]/35 bg-[#eef7f2]'
                    : 'border-[#e5e5e5] bg-white'
              }`}
            >
              <div className="flex items-center gap-2 text-[12px] font-semibold text-[#5e5d59]">
                {nextStep.tone === 'warn' ? (
                  <AlertTriangle className="h-3.5 w-3.5 text-[#c13515]" />
                ) : nextStep.tone === 'done' ? (
                  <CheckCircle2 className="h-3.5 w-3.5 text-[#1b6b46]" />
                ) : (
                  <Sparkles className="h-3.5 w-3.5 text-[#ff385c]" />
                )}
                <span className={nextStep.tone === 'warn' ? 'text-[#c13515]' : nextStep.tone === 'done' ? 'text-[#1b6b46]' : ''}>
                  {nextStep.badge}
                </span>
              </div>
              <h2 className="mt-2 text-[20px] font-semibold leading-snug text-[#141413]">
                {nextStep.title}
              </h2>
              <p className="mt-1.5 text-[13.5px] leading-relaxed text-[#5e5d59]">
                {nextStep.desc}
              </p>
              <button
                type="button"
                onClick={() => onNavigate(nextStep.tab)}
                className="pressable mt-4 inline-flex h-10 items-center gap-2 rounded-full bg-[#ff385c] px-5 text-[13.5px] font-medium text-white hover:bg-[#e00b41]"
              >
                {nextStep.cta}
                <ArrowRight className="h-4 w-4" />
              </button>
            </div>
          </div>
        </div>

        {/* 4-Stage Project Progress Stepper */}
        <div className="mt-10 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {stages.map((st) => (
            <button
              key={st.num}
              type="button"
              onClick={() => onNavigate(st.tab)}
              className={`pressable group flex items-start justify-between rounded-2xl border p-4 text-left transition-all ${
                st.active
                  ? 'border-[#141413] bg-white surface-float'
                  : 'border-[#e5e5e5] bg-[#f7f7f7] hover:bg-white'
              }`}
            >
              <div>
                <div className="flex items-center gap-2">
                  <span className="font-mono-index text-[11px] font-semibold text-[#87867f]">
                    {st.num}
                  </span>
                  {st.done ? (
                    <span className="inline-flex items-center gap-1 rounded-full bg-[#eef7f2] px-2 py-0.5 text-[10.5px] font-semibold text-[#1b6b46]">
                      <CheckCircle2 className="h-3 w-3" /> Complete
                    </span>
                  ) : st.active ? (
                    <span className="rounded-full bg-[#ff385c]/12 px-2 py-0.5 text-[10.5px] font-semibold text-[#ff385c]">
                      Current Step
                    </span>
                  ) : (
                    <span className="text-[10.5px] font-medium text-[#87867f]">Upcoming</span>
                  )}
                </div>
                <div className="mt-2 text-[15px] font-semibold text-[#141413]">{st.label}</div>
                <div className="mt-0.5 text-[12.5px] text-[#5e5d59]">{st.sub}</div>
              </div>
              <ArrowUpRight className="h-4 w-4 shrink-0 text-[#87867f] opacity-0 transition-opacity group-hover:opacity-100" />
            </button>
          ))}
        </div>
      </section>

      {/* Clean 4-Column Executive Metrics */}
      <section className="grid grid-cols-2 border-y border-[#e5e5e5] lg:grid-cols-4">
        {[
          { label: 'Team & Vendors', value: `${users.length}`, sub: `${vendorCount} active vendors`, tab: 'admin' as WorkspaceTab },
          { label: 'BOQ Items', value: `${boqCount}`, sub: errorCount ? `${errorCount} need review` : `${pkgCount} trade package(s)`, tab: 'boq' as WorkspaceTab },
          { label: 'RFQs & Quotes', value: `${rfqCount}`, sub: `${quoteCount} saved quote version(s)`, tab: 'purchase' as WorkspaceTab },
          { label: 'Rate Benchmarks', value: `${priceHistory.length}`, sub: priceHistory[0] ? `Latest ${formatCurrency(priceHistory[0].rate)}` : 'Item price archive', tab: 'history' as WorkspaceTab },
        ].map((stat, idx) => (
          <button
            key={stat.label}
            type="button"
            onClick={() => onNavigate(stat.tab)}
            className={`pressable group border-[#e5e5e5] p-6 text-left transition-colors hover:bg-[#f7f7f7] ${
              idx !== 0 ? 'lg:border-l' : ''
            } ${idx % 2 === 1 ? 'border-l sm:border-l' : ''} ${idx >= 2 ? 'border-t lg:border-t-0' : ''}`}
          >
            <div className="text-[13px] font-medium text-[#5e5d59]">{stat.label}</div>
            <div className="tabular-nums mt-2 text-[30px] font-semibold tracking-tight text-[#141413]">
              {stat.value}
            </div>
            <div className="mt-1 flex items-center justify-between text-[13px] text-[#5e5d59]">
              <span className="truncate">{stat.sub}</span>
              <ArrowUpRight className="h-3.5 w-3.5 shrink-0 opacity-0 transition-opacity group-hover:opacity-100" />
            </div>
          </button>
        ))}
      </section>

      {/* Dark Contrast Band: Core Studio Capabilities */}
      <section className="dark-band -mx-4 rounded-2xl bg-[#141413] px-6 py-10 text-[#ffffff] sm:mx-0 sm:px-10">
        <div className="mb-7 flex flex-wrap items-end justify-between gap-4 border-b border-[#3d3d3a] pb-5">
          <div>
            <div className="text-[12.5px] font-medium text-[#b0aea5]">
              Core Workspace Actions
            </div>
            <h2 className="mt-1 text-[24px] font-semibold tracking-[-0.02em] text-white">
              Jump directly to any stage
            </h2>
          </div>
          <button
            type="button"
            onClick={() => setShowBlueprint((v) => !v)}
            className="pressable inline-flex items-center gap-2 rounded-full border border-[#3d3d3a] px-4 py-1.5 text-[12.5px] font-medium text-[#d1d1d6] hover:border-white hover:text-white"
          >
            <GitBranch className="h-3.5 w-3.5" />
            {showBlueprint ? 'Hide Process Diagram' : 'View Full Process Diagram'}
            <ChevronDown className={`h-3.5 w-3.5 transition-transform ${showBlueprint ? 'rotate-180' : ''}`} />
          </button>
        </div>

        <div className="grid grid-cols-1 gap-6 md:grid-cols-3">
          {[
            {
              icon: FileSpreadsheet,
              tag: 'BOQ & PACKAGING',
              title: 'Prepare & validate BOQ',
              desc: 'Paste quick packages, validate Excel uploads on quantity/unit/package, or extract items from briefs.',
              action: () => onNavigate('boq'),
            },
            {
              icon: Scale,
              tag: 'RFQS & QUOTES',
              title: 'Dispatch & compare quotes',
              desc: 'Send .xlsx RFQ sheets in one click via Email or WhatsApp, auto-capture replies, and award per package or item.',
              action: () => onNavigate('purchase'),
            },
            {
              icon: History,
              tag: 'PRICE HISTORY',
              title: 'Reference historical rates',
              desc: 'Search past item-wise vendor quotes across projects whenever estimating a new package.',
              action: () => onNavigate('history'),
            },
          ].map((card) => {
            const Icon = card.icon;
            return (
              <button
                key={card.title}
                type="button"
                onClick={card.action}
                className="pressable group border-t border-[#3d3d3a] pt-5 text-left"
              >
                <div className="flex items-center justify-between">
                  <span className="text-[11.5px] font-medium text-[#87867f]">{card.tag}</span>
                  <Icon className="h-4 w-4 text-[#87867f] transition-colors group-hover:text-white" />
                </div>
                <h3 className="mt-2.5 text-[18px] font-semibold text-white group-hover:text-[#2997ff]">
                  {card.title}
                </h3>
                <p className="mt-1.5 text-[13.5px] leading-[1.55] text-[#b0aea5]">
                  {card.desc}
                </p>
              </button>
            );
          })}
        </div>
      </section>

      {/* Collapsible Detailed 6-Lane Process Map */}
      {showBlueprint && (
        <section className="rounded-2xl border border-[#e5e5e5] bg-white p-6 md:p-8">
          <div className="mb-6 flex flex-wrap items-end justify-between gap-4 border-b border-[#e5e5e5] pb-4">
            <div>
              <div className="text-[12.5px] font-medium text-[#5e5d59]">
                Reference Architecture
              </div>
              <h2 className="mt-0.5 text-[22px] font-semibold tracking-[-0.02em] text-[#141413]">
                End-to-End Procurement Workflow
              </h2>
            </div>

            <div className="flex flex-wrap items-center gap-4 text-[12px] text-[#5e5d59]">
              <span className="inline-flex items-center gap-1.5">
                <span className="h-3 w-3 rounded-[3px] border border-[#c2c0b6] bg-white" />
                Team / Vendor
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-3 w-3 rounded-[3px] border border-[#0066cc]/35 bg-[#0066cc]/10" />
                Automated
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-3 w-3 rotate-45 rounded-[2px] border border-[#a15c07]/50 bg-[#fef3c7]" />
                Decision
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-3 w-3 rounded-[3px] border border-dashed border-[#87867f] bg-transparent" />
                External System
              </span>
            </div>
          </div>

          <div className="divide-y divide-[#ede6e3]">
            {lanes.map((lane, laneIdx) => (
              <motion.div
                key={lane.lane}
                custom={laneIdx}
                initial="hidden"
                animate="visible"
                variants={fadeUp}
                className="grid grid-cols-1 gap-4 py-4 md:grid-cols-12 md:items-center"
              >
                <div className="md:col-span-3">
                  <div className="text-[12.5px] font-semibold text-[#141413]">{lane.lane}</div>
                  <div className="mt-0.5 text-[12.5px] text-[#5e5d59]">{lane.actor}</div>
                </div>

                <div className="flex flex-wrap items-center gap-3 md:col-span-9">
                  {lane.nodes.map((node, nIdx) => {
                    const styleMap: Record<string, string> = {
                      people: 'border-[#c2c0b6] bg-white text-[#141413] hover:border-[#141413]',
                      software: 'border-[#0066cc]/30 bg-[#f0f6fc] text-[#141413] hover:border-[#0066cc]',
                      decision: 'border-[#d97706]/45 bg-[#fef9ec] text-[#7c4606] hover:border-[#a15c07]',
                      external: 'border-dashed border-[#87867f] bg-[#f7f7f7]/70 text-[#5e5d59]',
                    };
                    return (
                      <div key={node.title} className="flex items-center gap-3">
                        <button
                          type="button"
                          onClick={() => onNavigate(lane.tab)}
                          className={`pressable rounded-xl border px-3.5 py-2 text-left transition-colors ${styleMap[node.kind]}`}
                        >
                          <div className="flex items-center gap-2 text-[13.5px] font-semibold">
                            <span>{node.title}</span>
                            {node.kind === 'software' && (
                              <span className="rounded-full bg-[#0066cc]/12 px-2 py-0.5 text-[10.5px] font-medium text-[#0066cc]">
                                Auto
                              </span>
                            )}
                          </div>
                          <div className="mt-0.5 text-[11.5px] text-[#5e5d59]">{node.sub}</div>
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
      )}

      {/* Subtle Footer Summary */}
      <div className="flex flex-wrap items-center justify-between gap-4 border-t border-[#e5e5e5] pt-6 text-[13px] text-[#5e5d59]">
        <div className="flex items-center gap-2">
          <Users className="h-4 w-4 text-[#87867f]" />
          <span>Manage projects, team roles, and client links in Studio & Settings</span>
        </div>
        <div className="flex items-center gap-5">
          <span className="inline-flex items-center gap-1.5">
            <ClipboardPaste className="h-3.5 w-3.5" /> 3 BOQ routes
          </span>
          <span className="inline-flex items-center gap-1.5">
            <Layers className="h-3.5 w-3.5" /> Auto-packaging
          </span>
          <span className="inline-flex items-center gap-1.5">
            <CheckCircle2 className="h-3.5 w-3.5 text-[#1b6b46]" /> Split-line award
          </span>
        </div>
      </div>
    </div>
  );
}
