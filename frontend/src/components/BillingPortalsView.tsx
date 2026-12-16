import { useEffect, useState } from 'react';
import {
  Activity,
  Building,
  Check,
  Copy,
  CreditCard,
  Download,
  ExternalLink,
  Globe,
  Layers,
  Lock,
  Plus,
  ShieldCheck,
  UserCheck,
} from 'lucide-react';
import type {
  AuditLog,
  ClientPortal,
  Organization,
  PaymentRecord,
  PlanSpec,
  PortalMode,
  Project,
  User,
} from '../types';
import { createClientPortal, downloadInvoicePdf, formatCurrency, formatShortDate, updateSubscription } from '../api';

interface BillingPortalsViewProps {
  org: Organization;
  activePlan: PlanSpec;
  plans: PlanSpec[];
  projects: Project[];
  users: User[];
  clientPortals: ClientPortal[];
  payments: PaymentRecord[];
  auditLogs: AuditLog[];
  onBootstrapUpdate: (data: any) => void;
  onPreviewClientPortal: (portal: ClientPortal) => void;
  onOpenSignup: () => void;
}

export function BillingPortalsView({
  org,
  activePlan,
  plans,
  projects,
  users,
  clientPortals,
  payments,
  auditLogs,
  onBootstrapUpdate,
  onPreviewClientPortal,
  onOpenSignup,
}: BillingPortalsViewProps) {
  const [currency, setCurrency] = useState<'INR' | 'USD'>('INR');
  const [customDomain, setCustomDomain] = useState(org.custom_domain || '');
  const [savingPlan, setSavingPlan] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  // Client portal creator state
  const [portalProjectId, setPortalProjectId] = useState(projects[0]?.id || '');
  const [clientName, setClientName] = useState(projects[0]?.client || '');
  const [showVendorNames, setShowVendorNames] = useState(true);
  const [showUnitRates, setShowUnitRates] = useState(true);
  const [allowApproval, setAllowApproval] = useState(true);
  const [creatingPortal, setCreatingPortal] = useState(false);

  useEffect(() => {
    setCustomDomain(org.custom_domain || '');
  }, [org.id, org.custom_domain]);

  useEffect(() => {
    if (projects.length && (!portalProjectId || !projects.some((p) => p.id === portalProjectId))) {
      setPortalProjectId(projects[0].id);
      setClientName(projects[0].client);
    }
  }, [projects, portalProjectId]);

  const notify = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 3500);
  };

  const handlePlanOrModeChange = async (planId: string, mode: PortalMode) => {
    setSavingPlan(planId);
    try {
      const updated = await updateSubscription(org.id, {
        plan_id: planId,
        portal_mode: mode,
        brand_color: org.brand_color || '#ff385c',
        custom_domain: customDomain,
      });
      onBootstrapUpdate(updated);
      notify(`Workspace updated to ${plans.find((p) => p.id === planId)?.name} (${mode === 'multi_client' ? 'Multi-Client' : 'Single-Client'}).`);
    } catch (err) {
      notify((err as Error).message);
    } finally {
      setSavingPlan(null);
    }
  };

  const handleCreatePortal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!portalProjectId || !clientName.trim()) return;
    setCreatingPortal(true);
    try {
      const updated = await createClientPortal(org.id, {
        project_id: portalProjectId,
        client_name: clientName,
        show_vendor_names: showVendorNames,
        show_unit_rates: showUnitRates,
        allow_client_approval: allowApproval,
      });
      onBootstrapUpdate(updated);
      notify(`Created Single-Client Portal for ${clientName}.`);
    } catch (err) {
      notify((err as Error).message);
    } finally {
      setCreatingPortal(false);
    }
  };

  const teamSeatCount = users.filter((u) => u.role !== 'Vendor').length;

  return (
    <div className="space-y-12 pb-16">
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-[#e5e5e5] pb-5">
        <div>
          <div className="text-[13px] font-medium text-[#5e5d59]">
            Subscription, Multi-Tenant Billing & Portals
          </div>
          <h1 className="mt-0.5 text-[30px] font-semibold tracking-[-0.025em] text-[#141413]">
            Plans, Quotas & Client Portals
          </h1>
          <p className="mt-1 text-[15px] text-[#5e5d59]">
            Operate in <strong>Multi-Client Agency</strong> mode across many projects, or spin up scoped <strong>Single-Client Portals</strong> with granular rate visibility & client approval.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {toast && (
            <span className="inline-flex items-center gap-1.5 rounded-full bg-[#141413] px-4 py-1.5 text-[12px] font-medium text-white">
              <Check className="h-3.5 w-3.5 text-[#34d399]" />
              {toast}
            </span>
          )}
          <button
            type="button"
            onClick={onOpenSignup}
            className="pressable inline-flex items-center gap-1.5 rounded-full border border-[#e5e5e5] bg-[#f7f7f7] px-4 py-2 text-[13px] font-medium text-[#141413] hover:bg-[#f0f0f0]"
          >
            <Plus className="h-3.5 w-3.5" />
            New Subscriber Workspace
          </button>
        </div>
      </div>

      {/* Active Workspace Status & Mode Toggle */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="rounded-2xl border border-[#e5e5e5] bg-white p-6 lg:col-span-7">
          <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[#e5e5e5] pb-4">
            <div>
              <span
                className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-semibold capitalize ${
                  org.access_granted === 1
                    ? 'bg-[#eef7f2] text-[#1b6b46]'
                    : org.subscription_status === 'suspended'
                      ? 'bg-[#fef2f2] text-[#c13515]'
                      : 'bg-[#fef9ec] text-[#7c4606]'
                }`}
              >
                <CreditCard className="h-3 w-3" />
                {activePlan.name} ·{' '}
                {org.access_granted === 1 ? 'Active Paid' : org.subscription_status.replace('_', ' ')}
              </span>
              <h2 className="mt-2 text-[22px] font-semibold text-[#141413]">{org.name}</h2>
              <p className="text-[13px] text-[#5e5d59]">
                Portal mode:{' '}
                <strong className="text-[#141413]">
                  {org.portal_mode === 'multi_client' ? 'Multi-Client Agency Workspace' : 'Single-Client Dedicated Workspace'}
                </strong>
                {org.current_period_end && (
                  <span className="ml-2 text-[#87867f]">
                    · Renews {formatShortDate(org.current_period_end)}
                  </span>
                )}
              </p>
            </div>

            <div className="inline-flex rounded-full border border-[#e5e5e5] bg-[#f7f7f7] p-1">
              <button
                type="button"
                disabled={!activePlan.limits.multi_client_portal}
                onClick={() => void handlePlanOrModeChange(org.plan_id, 'multi_client')}
                className={`pressable flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-[12px] font-medium ${
                  org.portal_mode === 'multi_client'
                    ? 'bg-[#141413] text-white'
                    : 'text-[#5e5d59] disabled:opacity-40'
                }`}
              >
                <Layers className="h-3.5 w-3.5" />
                Multi-Client
              </button>
              <button
                type="button"
                onClick={() => void handlePlanOrModeChange(org.plan_id, 'single_client')}
                className={`pressable flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-[12px] font-medium ${
                  org.portal_mode === 'single_client'
                    ? 'bg-[#141413] text-white'
                    : 'text-[#5e5d59]'
                }`}
              >
                <Building className="h-3.5 w-3.5" />
                Single-Client
              </button>
            </div>
          </div>

          {/* Live Usage Meters */}
          <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-3">
            {[
              {
                label: 'Active projects',
                used: projects.length,
                max: activePlan.limits.max_active_projects,
              },
              {
                label: 'Team seats',
                used: teamSeatCount,
                max: activePlan.limits.max_team_seats,
              },
              {
                label: 'AI BOQ extractions',
                used: org.ai_boq_used,
                max: activePlan.limits.max_ai_boq_per_month,
              },
            ].map((m) => {
              const pct = Math.min(100, Math.round((m.used / Math.max(m.max, 1)) * 100));
              return (
                <div key={m.label} className="rounded-xl border border-[#e5e5e5] bg-[#ffffff] p-4">
                  <div className="text-[12px] text-[#5e5d59]">{m.label}</div>
                  <div className="tabular-nums mt-1 text-[20px] font-semibold text-[#141413]">
                    {m.used}{' '}
                    <span className="text-[13px] font-normal text-[#87867f]">
                      / {m.max >= 900 ? '∞' : m.max}
                    </span>
                  </div>
                  <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-[#f0f0f0]">
                    <div
                      className="h-full rounded-full bg-[#141413]"
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* White-label Custom Domain */}
        <div className="rounded-2xl border border-[#e5e5e5] bg-[#f7f7f7] p-6 lg:col-span-5">
          <div className="flex items-center gap-2 text-[16px] font-semibold text-[#141413]">
            <Globe className="h-4 w-4 text-[#0066cc]" />
            Portal Branding & Domain
          </div>
          <p className="mt-1 text-[13px] text-[#5e5d59]">
            Configure your white-label portal URL for clients and vendors.
          </p>

          <div className="mt-4 space-y-3">
            <div>
              <label className="block text-[12px] font-medium text-[#5e5d59]">Custom Domain</label>
              <input
                value={customDomain}
                onChange={(e) => setCustomDomain(e.target.value)}
                placeholder="portal.yourstudio.com"
                className="mt-1 h-10 w-full rounded-lg border border-[#e5e5e5] bg-white px-3 text-[13px] outline-none focus:border-[#141413]"
              />
            </div>
            <div className="flex items-center justify-between pt-2">
              <span className="text-[12px] text-[#5e5d59]">
                Billing provider: <strong className="text-[#141413]">{org.billing_provider}</strong>
              </span>
              <button
                type="button"
                onClick={() => void handlePlanOrModeChange(org.plan_id, org.portal_mode)}
                className="pressable rounded-full bg-[#141413] px-4 py-1.5 text-[12px] font-medium text-white"
              >
                Save Portal Settings
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Subscription Pricing Plans */}
      <section className="space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-[22px] font-semibold text-[#141413]">Subscription Plans</h2>
            <p className="text-[13px] text-[#5e5d59]">
              Switch plans anytime—quotas and portal capabilities update instantaneously.
            </p>
          </div>
          <div className="inline-flex rounded-full border border-[#e5e5e5] bg-[#f7f7f7] p-1">
            {(['INR', 'USD'] as const).map((c) => (
              <button
                key={c}
                onClick={() => setCurrency(c)}
                className={`rounded-full px-3.5 py-1 text-[12px] font-medium ${
                  currency === c ? 'bg-[#141413] text-white' : 'text-[#5e5d59]'
                }`}
              >
                {c}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-1 gap-5 md:grid-cols-3">
          {plans.map((p) => {
            const isCurrent = p.id === org.plan_id;
            return (
              <div
                key={p.id}
                className={`flex flex-col justify-between rounded-2xl border p-6 transition-all ${
                  isCurrent
                    ? 'border-[#141413] bg-white surface-float'
                    : 'border-[#e5e5e5] bg-[#f7f7f7]'
                }`}
              >
                <div>
                  <div className="flex items-center justify-between">
                    <span className="text-[13px] font-semibold text-[#141413]">{p.name}</span>
                    {p.recommended && (
                      <span className="rounded-full bg-[#ff385c]/12 px-2.5 py-0.5 text-[11px] font-semibold text-[#ff385c]">
                        Recommended
                      </span>
                    )}
                  </div>
                  <div className="tabular-nums mt-3 text-[30px] font-semibold text-[#141413]">
                    {currency === 'INR'
                      ? formatCurrency(p.price_monthly_inr)
                      : `$${p.price_monthly_usd}`}
                    <span className="text-[13px] font-normal text-[#87867f]"> / month</span>
                  </div>
                  <p className="mt-2 text-[13px] text-[#5e5d59]">{p.tagline}</p>

                  <ul className="mt-5 space-y-2 border-t border-[#e5e5e5] pt-4 text-[13px] text-[#30302e]">
                    {p.features.map((f) => (
                      <li key={f} className="flex items-start gap-2">
                        <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#1b6b46]" />
                        <span>{f}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <button
                  type="button"
                  disabled={isCurrent || savingPlan === p.id}
                  onClick={() => void handlePlanOrModeChange(p.id, p.portal_mode)}
                  className={`pressable mt-6 h-10 w-full rounded-full text-[13px] font-medium ${
                    isCurrent
                      ? 'border border-[#e5e5e5] bg-[#ffffff] text-[#5e5d59]'
                      : 'bg-[#141413] text-white hover:bg-[#30302e]'
                  }`}
                >
                  {isCurrent
                    ? 'Current Plan'
                    : savingPlan === p.id
                      ? 'Updating...'
                      : `Switch to ${p.name}`}
                </button>
              </div>
            );
          })}
        </div>
      </section>

      {/* Dedicated Single-Client Portal Links Builder */}
      <section className="grid grid-cols-1 gap-8 border-t border-[#e5e5e5] pt-10 lg:grid-cols-12">
        <div className="space-y-4 lg:col-span-7">
          <div>
            <h2 className="text-[21px] font-semibold text-[#141413]">
              Active Single-Client Portals ({clientPortals.length})
            </h2>
            <p className="text-[13px] text-[#5e5d59]">
              Each link gives one client a dedicated, isolated portal for their project—showing only approved visibility (quotes, rates, vendor selection & sign-off).
            </p>
          </div>

          <div className="space-y-3">
            {clientPortals.map((cp) => (
              <div
                key={cp.id}
                className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-[#e5e5e5] bg-white p-5"
              >
                <div>
                  <div className="flex items-center gap-2">
                    <span className="text-[15px] font-semibold text-[#141413]">{cp.client_name}</span>
                    {cp.client_approved_at ? (
                      <span className="inline-flex items-center gap-1 rounded-full bg-[#eef7f2] px-2.5 py-0.5 text-[11px] font-semibold text-[#1b6b46]">
                        <UserCheck className="h-3 w-3" /> Approved
                      </span>
                    ) : (
                      <span className="rounded-full bg-[#f7f7f7] px-2.5 py-0.5 text-[11px] text-[#5e5d59]">
                        Pending review
                      </span>
                    )}
                  </div>
                  <div className="mt-1 text-[12px] text-[#5e5d59]">
                    Project: {cp.project_name || cp.project_id} · Slug:{' '}
                    <span className="font-mono-index text-[#141413]">/{cp.portal_slug}</span>
                  </div>
                  <div className="mt-1.5 flex flex-wrap gap-2 text-[11px] text-[#87867f]">
                    <span>{cp.show_vendor_names ? 'Vendors visible' : 'Vendors anonymized'}</span>
                    <span>·</span>
                    <span>{cp.show_unit_rates ? 'Unit rates visible' : 'Totals only'}</span>
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      const url = `${window.location.origin}${window.location.pathname}?portal=${cp.portal_slug}&token=${cp.access_token}`;
                      void navigator.clipboard?.writeText(url);
                      notify(`Copied Single-Client Portal link for ${cp.client_name}`);
                    }}
                    className="pressable inline-flex items-center gap-1.5 rounded-full border border-[#e5e5e5] bg-[#ffffff] px-3 py-1.5 text-[12px] font-medium text-[#141413]"
                  >
                    <Copy className="h-3.5 w-3.5" />
                    Copy Link
                  </button>
                  <button
                    type="button"
                    onClick={() => onPreviewClientPortal(cp)}
                    className="pressable inline-flex items-center gap-1.5 rounded-full bg-[#ff385c] px-4 py-1.5 text-[12px] font-medium text-white hover:bg-[#e00b41]"
                  >
                    <ExternalLink className="h-3.5 w-3.5" />
                    Open Client Portal
                  </button>
                </div>
              </div>
            ))}
            {clientPortals.length === 0 && (
              <div className="rounded-2xl border border-dashed border-[#c2c0b6] p-8 text-center text-[13px] text-[#87867f]">
                No Single-Client Portal links created yet for this organization.
              </div>
            )}
          </div>
        </div>

        {/* Create Client Portal Form */}
        <form
          onSubmit={handleCreatePortal}
          className="h-fit rounded-2xl border border-[#e5e5e5] bg-[#f7f7f7] p-6 lg:col-span-5"
        >
          <div className="flex items-center gap-2 text-[16px] font-semibold text-[#141413]">
            <ShieldCheck className="h-4 w-4 text-[#1b6b46]" />
            Generate Single-Client Portal
          </div>
          <p className="mt-1 text-[13px] text-[#5e5d59]">
            Share a private client-facing link scoped strictly to one project.
          </p>

          <div className="mt-4 space-y-3.5">
            <div>
              <label className="block text-[12px] font-medium text-[#5e5d59]">Project</label>
              <select
                value={portalProjectId}
                onChange={(e) => {
                  setPortalProjectId(e.target.value);
                  const found = projects.find((p) => p.id === e.target.value);
                  if (found) setClientName(found.client);
                }}
                className="mt-1 h-10 w-full rounded-lg border border-[#e5e5e5] bg-white px-3 text-[13px] outline-none"
              >
                {projects.map((p) => (
                  <option key={p.id} value={p.id}>{p.name}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-[12px] font-medium text-[#5e5d59]">Client Name</label>
              <input
                required
                value={clientName}
                onChange={(e) => setClientName(e.target.value)}
                className="mt-1 h-10 w-full rounded-lg border border-[#e5e5e5] bg-white px-3 text-[13px] outline-none"
              />
            </div>
            <div className="space-y-2 pt-1 text-[13px] text-[#30302e]">
              <label className="flex items-center gap-2">
                <input type="checkbox" checked={showVendorNames} onChange={(e) => setShowVendorNames(e.target.checked)} />
                Show vendor company names (uncheck to anonymize)
              </label>
              <label className="flex items-center gap-2">
                <input type="checkbox" checked={showUnitRates} onChange={(e) => setShowUnitRates(e.target.checked)} />
                Show item-wise unit rates
              </label>
              <label className="flex items-center gap-2">
                <input type="checkbox" checked={allowApproval} onChange={(e) => setAllowApproval(e.target.checked)} />
                Allow client approval sign-off
              </label>
            </div>

            <button
              type="submit"
              disabled={creatingPortal || !portalProjectId}
              className="pressable h-10 w-full rounded-full bg-[#141413] text-[13px] font-medium text-white hover:bg-[#30302e]"
            >
              {creatingPortal ? 'Creating Portal...' : 'Create Single-Client Portal'}
            </button>
          </div>
        </form>
      </section>

      {/* Invoices & Payment History */}
      <section className="border-t border-[#e5e5e5] pt-8">
        <div className="mb-4 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-[15px] font-semibold text-[#141413]">
            <CreditCard className="h-4 w-4 text-[#5e5d59]" />
            Invoices & Payment History
          </div>
          {org.last_payment_ref && (
            <span className="font-mono text-[12px] text-[#5e5d59]">
              Latest Ref: {org.last_payment_ref}
            </span>
          )}
        </div>
        <div className="divide-y divide-[#e5e5e5] rounded-2xl border border-[#e5e5e5] bg-white">
          {payments.map((p) => {
            const amount =
              p.currency === 'USD'
                ? `$${p.amount_usd}`
                : formatCurrency(p.amount_inr);
            return (
              <div key={p.id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5 text-[13px]">
                <div>
                  <span className="font-medium text-[#141413]">
                    {plans.find((pl) => pl.id === p.plan_id)?.name || p.plan_id}
                  </span>
                  <span className="mx-2 text-[#87867f]">·</span>
                  <span className="uppercase text-[#5e5d59]">{p.provider}</span>
                  {p.payment_reference && (
                    <span className="ml-2 font-mono text-[11.5px] text-[#87867f]">
                      ({p.payment_reference})
                    </span>
                  )}
                </div>
                <div className="flex items-center gap-3">
                  <span className="num font-semibold text-[#141413]">{amount}</span>
                  <span
                    className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                      p.status === 'paid'
                        ? 'bg-[#eef7f2] text-[#1b6b46]'
                        : p.status === 'pending_approval'
                          ? 'bg-[#fef9ec] text-[#7c4606]'
                          : 'bg-[#f7f7f7] text-[#5e5d59]'
                    }`}
                  >
                    {p.status === 'pending_approval' ? 'Awaiting Verification' : p.status}
                  </span>
                  <span className="text-[11.5px] text-[#87867f]">
                    {formatShortDate(p.paid_at || p.created_at)}
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      void downloadInvoicePdf(
                        p.id,
                        org.id,
                        plans.find((pl) => pl.id === p.plan_id)?.name || p.plan_id,
                      )
                    }
                    className="pressable inline-flex items-center gap-1 rounded-full border border-[#c2c0b6] bg-white px-2.5 py-1 text-[11px] font-medium text-[#141413] hover:border-[#141413]"
                  >
                    <Download className="h-3 w-3" />
                    Invoice (.pdf)
                  </button>
                </div>
              </div>
            );
          })}
          {payments.length === 0 && (
            <div className="px-5 py-6 text-center text-[13px] text-[#87867f]">
              No payment invoices recorded for this workspace yet.
            </div>
          )}
        </div>
      </section>

      {/* Audit Log */}
      <section className="border-t border-[#e5e5e5] pt-8">
        <div className="mb-4 flex items-center gap-2 text-[15px] font-semibold text-[#141413]">
          <Activity className="h-4 w-4 text-[#5e5d59]" />
          Workspace Audit Trail
        </div>
        <div className="divide-y divide-[#e5e5e5] rounded-2xl border border-[#e5e5e5] bg-white">
          {auditLogs.slice(0, 6).map((a) => (
            <div key={a.id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-3 text-[13px]">
              <div>
                <span className="font-medium text-[#141413]">{a.actor_name}</span>
                <span className="mx-2 text-[#87867f]">·</span>
                <span className="text-[#5e5d59]">{a.details}</span>
              </div>
              <span className="font-mono-index text-[11px] text-[#87867f]">
                {formatShortDate(a.created_at)}
              </span>
            </div>
          ))}
          {auditLogs.length === 0 && (
            <div className="px-5 py-6 text-center text-[13px] text-[#87867f]">
              <Lock className="mx-auto mb-1 h-4 w-4" /> Activity events appear here.
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
