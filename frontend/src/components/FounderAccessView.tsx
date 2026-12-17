import { useEffect, useMemo, useState } from 'react';
import {
  Check,
  CheckCircle2,
  CreditCard,
  Lock,
  Plus,
  RefreshCw,
  Search,
  ShieldCheck,
  Unlock,
  X,
} from 'lucide-react';
import type {
  FounderOrgSummary,
  FounderOverviewPayload,
  PlanSpec,
  PortalMode,
} from '../types';
import {
  fetchFounderOverview,
  formatShortDate,
  founderProvisionClient,
  founderUpdateOrgAccess,
} from '../api';
import { ConfirmDialog } from './ConfirmDialog';

interface FounderAccessViewProps {
  plans: PlanSpec[];
  onSwitchToOrg: (orgId: string) => void;
  onOverviewSynced?: () => void;
}

export function FounderAccessView({
  plans,
  onSwitchToOrg,
  onOverviewSynced,
}: FounderAccessViewProps) {
  const [overview, setOverview] = useState<FounderOverviewPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'pending' | 'suspended'>('all');
  const [planOverrides, setPlanOverrides] = useState<Record<string, string>>({});
  const [refInput, setRefInput] = useState<Record<string, string>>({});
  const [toast, setToast] = useState<string | null>(null);

  // Provision client modal state
  const [showProvision, setShowProvision] = useState(false);
  const [orgName, setOrgName] = useState('');
  const [adminName, setAdminName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('atelier2026');
  const [planId, setPlanId] = useState('multi_studio');
  const [portalMode, setPortalMode] = useState<PortalMode>('multi_client');
  const [grantImmediately, setGrantImmediately] = useState(true);
  const [paymentRef, setPaymentRef] = useState('');
  const [provisioning, setProvisioning] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [confirmSuspendOrg, setConfirmSuspendOrg] = useState<FounderOrgSummary | null>(null);

  const notify = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 3500);
  };

  const load = async () => {
    setLoading(true);
    try {
      const res = await fetchFounderOverview();
      setOverview(res);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, []);

  const planMap = useMemo(() => {
    const map: Record<string, PlanSpec> = {};
    plans.forEach((p) => {
      map[p.id] = p;
    });
    return map;
  }, [plans]);

  const metrics = useMemo(() => {
    const orgs = overview?.organizations || [];
    const active = orgs.filter((o) => o.access_granted === 1);
    const pending = orgs.filter(
      (o) => o.access_granted !== 1 && o.subscription_status !== 'suspended',
    );
    const suspended = orgs.filter((o) => o.subscription_status === 'suspended');
    const pendingUtr = (overview?.payments || []).filter((p) => p.status === 'pending_approval').length;
    const mrrInr = active.reduce(
      (sum, o) => sum + (planMap[o.plan_id]?.price_monthly_inr || 0),
      0,
    );
    return {
      total: orgs.length,
      activeCount: active.length,
      pendingCount: pending.length + pendingUtr,
      suspendedCount: suspended.length,
      mrrInr,
    };
  }, [overview, planMap]);

  const filteredOrgs = useMemo(() => {
    const orgs = overview?.organizations || [];
    const q = search.trim().toLowerCase();
    return orgs.filter((o) => {
      if (statusFilter === 'active' && o.access_granted !== 1) return false;
      if (statusFilter === 'pending' && (o.access_granted === 1 || o.subscription_status === 'suspended')) return false;
      if (statusFilter === 'suspended' && o.subscription_status !== 'suspended') return false;
      if (!q) return true;
      return (
        o.name.toLowerCase().includes(q) ||
        o.admin_email.toLowerCase().includes(q) ||
        o.admin_name.toLowerCase().includes(q) ||
        (o.last_payment_ref || '').toLowerCase().includes(q)
      );
    });
  }, [overview, search, statusFilter]);

  const handleToggleAccess = async (org: FounderOrgSummary, grant: boolean) => {
    setBusyId(org.id);
    setErr(null);
    try {
      const updated = await founderUpdateOrgAccess(org.id, {
        grant,
        plan_id: planOverrides[org.id] || org.plan_id,
        payment_reference: refInput[org.id] || '',
        note: grant ? 'Approved & activated in Founder Console' : 'Suspended from Founder Console',
      });
      setOverview(updated);
      notify(grant ? `Unlocked workspace access for ${org.name}.` : `Suspended ${org.name}.`);
      onOverviewSynced?.();
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusyId(null);
    }
  };

  const handleProvision = async (e: React.FormEvent) => {
    e.preventDefault();
    setProvisioning(true);
    setErr(null);
    try {
      const updated = await founderProvisionClient({
        org_name: orgName,
        admin_name: adminName,
        email,
        password,
        plan_id: planId,
        portal_mode: planId === 'single_starter' ? 'single_client' : portalMode,
        grant_immediately: grantImmediately,
        payment_reference: paymentRef,
      });
      setOverview(updated);
      setShowProvision(false);
      setOrgName('');
      setAdminName('');
      setEmail('');
      setPaymentRef('');
      notify(`Created ${orgName}${grantImmediately ? ' with active paid access' : ' (pending payment)'}.`);
      onOverviewSynced?.();
    } catch (e2) {
      setErr((e2 as Error).message);
    } finally {
      setProvisioning(false);
    }
  };

  return (
    <div className="space-y-10 pb-16">
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-[#e5e5e5] pb-5">
        <div>
          <div className="inline-flex items-center gap-1.5 text-[12.5px] font-medium text-[#1b6b46]">
            <ShieldCheck className="h-3.5 w-3.5" />
            Platform Owner Console (?founder=1)
          </div>
          <h1 className="mt-1 text-[30px] font-semibold tracking-[-0.025em] text-[#141413]">
            Client Access & Revenue
          </h1>
          <p className="mt-1 text-[14.5px] text-[#5e5d59]">
            Approve incoming payments, grant or suspend client workspace access, and provision new paid studios.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {toast && (
            <span className="inline-flex items-center gap-1.5 rounded-full bg-[#141413] px-4 py-1.5 text-[12px] font-medium text-white">
              <Check className="h-3.5 w-3.5 text-[#34d399]" />
              {toast}
            </span>
          )}
          <button
            type="button"
            onClick={() => void load()}
            className="pressable inline-flex h-10 items-center gap-1.5 rounded-full border border-[#e5e5e5] bg-white px-4 text-[13px] font-medium text-[#141413] hover:bg-[#f7f7f7]"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
          <button
            type="button"
            onClick={() => setShowProvision(true)}
            className="pressable inline-flex h-10 items-center gap-1.5 rounded-full bg-[#ff385c] px-5 text-[13px] font-medium text-white hover:bg-[#e00b41]"
          >
            <Plus className="h-4 w-4" />
            Add Paying Client
          </button>
        </div>
      </div>

      {err && (
        <div className="rounded-xl border border-[#c13515]/30 bg-[#fef2f2] px-4 py-3 text-[13px] text-[#c13515]">
          {err}
        </div>
      )}

      {/* KPI Cards */}
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <div className="rounded-2xl border border-[#e5e5e5] bg-white p-5">
          <div className="text-[12px] font-medium text-[#5e5d59]">Active Paid Workspaces</div>
          <div className="num mt-2 text-[28px] font-semibold text-[#141413]">
            {metrics.activeCount}
            <span className="ml-1.5 text-[13px] font-normal text-[#87867f]">/ {metrics.total}</span>
          </div>
        </div>
        <div className="rounded-2xl border border-[#e5e5e5] bg-white p-5">
          <div className="text-[12px] font-medium text-[#5e5d59]">Monthly Recurring Revenue</div>
          <div className="num mt-2 text-[28px] font-semibold text-[#1b6b46]">
            ₹{metrics.mrrInr.toLocaleString('en-IN')}
          </div>
        </div>
        <div className="rounded-2xl border border-[#e5e5e5] bg-white p-5">
          <div className="text-[12px] font-medium text-[#5e5d59]">Pending Payment / UTR Review</div>
          <div className="num mt-2 text-[28px] font-semibold text-[#7c4606]">
            {metrics.pendingCount}
          </div>
        </div>
        <div className="rounded-2xl border border-[#e5e5e5] bg-white p-5">
          <div className="text-[12px] font-medium text-[#5e5d59]">Suspended Accounts</div>
          <div className="num mt-2 text-[28px] font-semibold text-[#c13515]">
            {metrics.suspendedCount}
          </div>
        </div>
      </div>

      {/* Filter & Search Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex rounded-full border border-[#e5e5e5] bg-[#f7f7f7] p-1 text-[12.5px] font-medium">
          {(
            [
              ['all', 'All Clients'],
              ['active', 'Active'],
              ['pending', 'Pending'],
              ['suspended', 'Suspended'],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setStatusFilter(id)}
              className={`rounded-full px-3.5 py-1 ${
                statusFilter === id ? 'bg-[#141413] text-white' : 'text-[#5e5d59] hover:text-[#141413]'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="relative w-full sm:w-72">
          <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-[#87867f]" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search studio, email, UTR ref..."
            className="h-9 w-full rounded-full border border-[#e5e5e5] bg-white pl-9 pr-4 text-[13px] outline-none focus:border-[#141413]"
          />
        </div>
      </div>

      {/* Client Organizations Table */}
      <section className="overflow-hidden rounded-2xl border border-[#e5e5e5] bg-white">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[880px] text-left text-[13px]">
            <thead className="border-b border-[#e5e5e5] bg-[#f7f7f7] text-[11.5px] uppercase tracking-wider text-[#5e5d59]">
              <tr>
                <th className="px-5 py-3 font-semibold">Client Studio</th>
                <th className="px-4 py-3 font-semibold">Plan</th>
                <th className="px-4 py-3 font-semibold">Projects / Seats</th>
                <th className="px-4 py-3 font-semibold">Access Status</th>
                <th className="px-4 py-3 font-semibold">Payment Ref / Renewal</th>
                <th className="px-5 py-3 text-right font-semibold">Controls</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#e5e5e5]">
              {filteredOrgs.map((o) => {
                const isGranted = o.access_granted === 1;
                const isSusp = o.subscription_status === 'suspended';
                const selectedPlan = planOverrides[o.id] || o.plan_id;
                return (
                  <tr key={o.id} className="hover:bg-[#f7f7f7]">
                    <td className="px-5 py-3.5">
                      <button
                        type="button"
                        onClick={() => onSwitchToOrg(o.id)}
                        className="font-semibold text-[#141413] hover:text-[#0066cc]"
                      >
                        {o.name}
                      </button>
                      <div className="text-[12px] text-[#5e5d59]">
                        {o.admin_name || 'Admin'} · {o.admin_email || o.slug}
                      </div>
                    </td>
                    <td className="px-4 py-3.5">
                      <select
                        value={selectedPlan}
                        onChange={(e) =>
                          setPlanOverrides((prev) => ({ ...prev, [o.id]: e.target.value }))
                        }
                        className="h-8 rounded-lg border border-[#e5e5e5] bg-white px-2 text-[12px] outline-none"
                      >
                        {plans.map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.name}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td className="num px-4 py-3.5 text-[#30302e]">
                      {o.project_count} proj · {o.user_count} seats
                    </td>
                    <td className="px-4 py-3.5">
                      <span
                        className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                          isGranted
                            ? 'bg-[#eef7f2] text-[#1b6b46]'
                            : isSusp
                              ? 'bg-[#fef2f2] text-[#c13515]'
                              : 'bg-[#fef9ec] text-[#7c4606]'
                        }`}
                      >
                        {isGranted ? 'Active Paid' : isSusp ? 'Suspended' : 'Pending Payment'}
                      </span>
                    </td>
                    <td className="px-4 py-3.5">
                      {isGranted ? (
                        <div>
                          <div className="font-mono text-[11.5px] text-[#141413]">
                            {o.last_payment_ref || 'Active'}
                          </div>
                          <div className="text-[11px] text-[#87867f]">
                            Renews {formatShortDate(o.current_period_end)}
                          </div>
                        </div>
                      ) : (
                        <input
                          value={refInput[o.id] ?? ''}
                          onChange={(e) =>
                            setRefInput((prev) => ({ ...prev, [o.id]: e.target.value }))
                          }
                          placeholder="Invoice / UTR ref (optional)"
                          className="h-8 w-40 rounded-lg border border-[#e5e5e5] bg-white px-2 text-[11.5px] outline-none"
                        />
                      )}
                    </td>
                    <td className="px-5 py-3.5 text-right">
                      <div className="inline-flex items-center gap-2">
                        {isGranted ? (
                          <>
                            <button
                              type="button"
                              disabled={busyId === o.id}
                              onClick={() => void handleToggleAccess(o, true)}
                              className="pressable rounded-full border border-[#e5e5e5] bg-white px-3 py-1 text-[11.5px] font-medium text-[#141413] hover:bg-[#f0f0f0]"
                            >
                              Update Plan
                            </button>
                            <button
                              type="button"
                              disabled={busyId === o.id}
                              onClick={() => setConfirmSuspendOrg(o)}
                              className="pressable inline-flex items-center gap-1 rounded-full border border-[#c13515]/30 bg-[#fef2f2] px-3 py-1 text-[11.5px] font-medium text-[#c13515] hover:bg-[#fee2e2]"
                            >
                              <Lock className="h-3 w-3" />
                              Suspend
                            </button>
                          </>
                        ) : (
                          <button
                            type="button"
                            disabled={busyId === o.id}
                            onClick={() => void handleToggleAccess(o, true)}
                            className="pressable inline-flex items-center gap-1 rounded-full bg-[#1b6b46] px-3.5 py-1.5 text-[11.5px] font-medium text-white hover:opacity-90"
                          >
                            <Unlock className="h-3 w-3" />
                            Grant Access
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
              {filteredOrgs.length === 0 && (
                <tr>
                  <td colSpan={6} className="px-5 py-10 text-center text-[#87867f]">
                    No client workspaces match the current filter.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* Incoming Payments & UTR Verification Ledger */}
      <section className="space-y-3">
        <div className="flex items-center gap-2 text-[15px] font-semibold text-[#141413]">
          <CreditCard className="h-4 w-4 text-[#5e5d59]" />
          Payments & UTR Approval Queue
        </div>
        <div className="overflow-hidden rounded-2xl border border-[#e5e5e5] bg-white">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[780px] text-left text-[13px]">
              <thead className="border-b border-[#e5e5e5] bg-[#f7f7f7] text-[11.5px] uppercase tracking-wider text-[#5e5d59]">
                <tr>
                  <th className="px-5 py-3 font-semibold">Studio</th>
                  <th className="px-4 py-3 font-semibold">Plan & Provider</th>
                  <th className="px-4 py-3 font-semibold">Amount</th>
                  <th className="px-4 py-3 font-semibold">Reference / Notes</th>
                  <th className="px-4 py-3 font-semibold">Status</th>
                  <th className="px-5 py-3 text-right font-semibold">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#e5e5e5]">
                {(overview?.payments || []).map((p) => {
                  const amount =
                    p.currency === 'USD'
                      ? `$${p.amount_usd}`
                      : `₹${p.amount_inr.toLocaleString('en-IN')}`;
                  const awaiting = p.status === 'pending_approval';
                  return (
                    <tr key={p.id}>
                      <td className="px-5 py-3 font-medium text-[#141413]">
                        {p.org_name || p.org_id}
                      </td>
                      <td className="px-4 py-3 text-[#5e5d59]">
                        {planMap[p.plan_id]?.name || p.plan_id} · <span className="uppercase">{p.provider}</span>
                      </td>
                      <td className="num px-4 py-3 font-semibold text-[#141413]">{amount}</td>
                      <td className="px-4 py-3">
                        <div className="font-mono text-[11.5px] text-[#141413]">
                          {p.payment_reference || '—'}
                        </div>
                        <div className="text-[11px] text-[#87867f]">{p.notes}</div>
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={`inline-flex rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                            p.status === 'paid'
                              ? 'bg-[#eef7f2] text-[#1b6b46]'
                              : awaiting
                                ? 'bg-[#fef9ec] text-[#7c4606]'
                                : 'bg-[#f7f7f7] text-[#5e5d59]'
                          }`}
                        >
                          {p.status === 'pending_approval' ? 'Awaiting UTR Review' : p.status}
                        </span>
                      </td>
                      <td className="px-5 py-3 text-right">
                        {awaiting ? (
                          <button
                            type="button"
                            disabled={busyId === p.org_id}
                            onClick={async () => {
                              setBusyId(p.org_id);
                              try {
                                const updated = await founderUpdateOrgAccess(p.org_id, {
                                  grant: true,
                                  plan_id: p.plan_id,
                                  payment_reference: p.payment_reference,
                                  note: `Verified ${p.provider.toUpperCase()} ref ${p.payment_reference}`,
                                });
                                setOverview(updated);
                                notify(`Approved payment ${p.payment_reference} and unlocked studio.`);
                                onOverviewSynced?.();
                              } finally {
                                setBusyId(null);
                              }
                            }}
                            className="pressable inline-flex items-center gap-1 rounded-full bg-[#1b6b46] px-3 py-1 text-[11.5px] font-medium text-white"
                          >
                            <CheckCircle2 className="h-3 w-3" />
                            Approve & Unlock
                          </button>
                        ) : (
                          <span className="text-[12px] text-[#87867f]">
                            {formatShortDate(p.paid_at || p.created_at)}
                          </span>
                        )}
                      </td>
                    </tr>
                  );
                })}
                {(overview?.payments || []).length === 0 && (
                  <tr>
                    <td colSpan={6} className="px-5 py-8 text-center text-[#87867f]">
                      No payment transactions recorded yet.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      </section>

      {/* Provision Client Studio Modal */}
      {showProvision && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <form
            onSubmit={(e) => void handleProvision(e)}
            className="w-full max-w-lg rounded-2xl border border-[#e5e5e5] bg-white p-6 md:p-7 surface-float"
          >
            <div className="flex items-start justify-between border-b border-[#e5e5e5] pb-4">
              <div>
                <h2 className="text-[20px] font-semibold text-[#141413]">Add Client Studio</h2>
                <p className="mt-0.5 text-[12.5px] text-[#5e5d59]">
                  Create a tenant workspace and grant paid access immediately or await checkout.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowProvision(false)}
                className="rounded-full p-1.5 text-[#5e5d59] hover:bg-[#f0f0f0]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-5 space-y-3.5">
              <div>
                <label className="block text-[12px] font-medium text-[#5e5d59]">Studio / Client Organization</label>
                <input
                  required
                  value={orgName}
                  onChange={(e) => setOrgName(e.target.value)}
                  placeholder="e.g., Studio Vastu & Timber"
                  className="mt-1 h-10 w-full rounded-lg border border-[#e5e5e5] bg-white px-3 text-[13.5px] outline-none"
                />
              </div>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="block text-[12px] font-medium text-[#5e5d59]">Admin Name</label>
                  <input
                    required
                    value={adminName}
                    onChange={(e) => setAdminName(e.target.value)}
                    placeholder="Riya Sen"
                    className="mt-1 h-10 w-full rounded-lg border border-[#e5e5e5] bg-white px-3 text-[13.5px] outline-none"
                  />
                </div>
                <div>
                  <label className="block text-[12px] font-medium text-[#5e5d59]">Work Email</label>
                  <input
                    required
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="riya@studiovastu.in"
                    className="mt-1 h-10 w-full rounded-lg border border-[#e5e5e5] bg-white px-3 text-[13.5px] outline-none"
                  />
                </div>
              </div>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="block text-[12px] font-medium text-[#5e5d59]">Plan</label>
                  <select
                    value={planId}
                    onChange={(e) => {
                      setPlanId(e.target.value);
                      if (e.target.value === 'single_starter') setPortalMode('single_client');
                    }}
                    className="mt-1 h-10 w-full rounded-lg border border-[#e5e5e5] bg-white px-3 text-[13px] outline-none"
                  >
                    {plans.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name} (₹{p.price_monthly_inr.toLocaleString('en-IN')}/mo)
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[12px] font-medium text-[#5e5d59]">Portal Mode</label>
                  <select
                    value={portalMode}
                    disabled={planId === 'single_starter'}
                    onChange={(e) => setPortalMode(e.target.value as PortalMode)}
                    className="mt-1 h-10 w-full rounded-lg border border-[#e5e5e5] bg-white px-3 text-[13px] outline-none disabled:opacity-60"
                  >
                    <option value="multi_client">Multi-Client Agency</option>
                    <option value="single_client">Single-Client Portal</option>
                  </select>
                </div>
              </div>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="block text-[12px] font-medium text-[#5e5d59]">Initial Password</label>
                  <input
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    className="mt-1 h-10 w-full rounded-lg border border-[#e5e5e5] bg-white px-3 text-[13.5px] outline-none"
                  />
                </div>
                <div>
                  <label className="block text-[12px] font-medium text-[#5e5d59]">Invoice / Payment Ref</label>
                  <input
                    value={paymentRef}
                    onChange={(e) => setPaymentRef(e.target.value)}
                    placeholder="Optional (e.g. WIRE-101)"
                    className="mt-1 h-10 w-full rounded-lg border border-[#e5e5e5] bg-white px-3 text-[13.5px] outline-none"
                  />
                </div>
              </div>

              <label className="flex items-center gap-2.5 rounded-xl border border-[#e5e5e5] bg-[#f7f7f7] px-3.5 py-2.5 text-[13px] text-[#141413]">
                <input
                  type="checkbox"
                  checked={grantImmediately}
                  onChange={(e) => setGrantImmediately(e.target.checked)}
                />
                Grant paid access immediately (skip client checkout gate)
              </label>

              <button
                type="submit"
                disabled={provisioning}
                className="pressable h-11 w-full rounded-full bg-[#ff385c] text-[13.5px] font-medium text-white hover:bg-[#e00b41]"
              >
                {provisioning ? 'Provisioning Studio...' : 'Create Client Studio'}
              </button>
            </div>
          </form>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(confirmSuspendOrg)}
        title={confirmSuspendOrg ? `Suspend ${confirmSuspendOrg.name}?` : ''}
        description="Suspending this workspace immediately locks all team members and vendors out of mutations until access is re-granted."
        confirmLabel="Suspend Workspace"
        tone="danger"
        busy={Boolean(confirmSuspendOrg && busyId === confirmSuspendOrg.id)}
        details={
          confirmSuspendOrg
            ? [
                { label: 'Organization', value: confirmSuspendOrg.name },
                { label: 'Plan', value: confirmSuspendOrg.plan_id },
              ]
            : undefined
        }
        onCancel={() => setConfirmSuspendOrg(null)}
        onConfirm={async () => {
          if (confirmSuspendOrg) {
            await handleToggleAccess(confirmSuspendOrg, false);
            setConfirmSuspendOrg(null);
          }
        }}
      />
    </div>
  );
}
