import { useMemo, useState } from 'react';
import {
  CheckCircle2,
  Clock,
  CreditCard,
  ExternalLink,
  Landmark,
  Lock,
  LogOut,
  ShieldCheck,
  Smartphone,
} from 'lucide-react';
import type {
  BootstrapPayload,
  CheckoutSessionResult,
  Organization,
  PaymentRecord,
  PlanSpec,
} from '../types';
import { createBillingCheckout, verifyBillingPayment } from '../api';

interface PaywallGateProps {
  org: Organization;
  plans: PlanSpec[];
  payments: PaymentRecord[];
  userEmail: string;
  onUnlocked: (bootstrap: BootstrapPayload) => void;
  onSignOut: () => void;
}

export function PaywallGate({
  org,
  plans,
  payments,
  userEmail,
  onUnlocked,
  onSignOut,
}: PaywallGateProps) {
  const [selectedPlanId, setSelectedPlanId] = useState(org.plan_id || 'multi_studio');
  const [currency, setCurrency] = useState<'INR' | 'USD'>('INR');
  const [method, setMethod] = useState<'gateway' | 'upi'>('gateway');
  const [gatewayProvider, setGatewayProvider] = useState<'razorpay' | 'stripe'>('razorpay');
  const [checkout, setCheckout] = useState<CheckoutSessionResult | null>(null);
  const [utrRef, setUtrRef] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);

  const selectedPlan = useMemo(
    () => plans.find((p) => p.id === selectedPlanId) || plans[1] || plans[0],
    [plans, selectedPlanId],
  );

  const pendingApprovalPayment = useMemo(
    () => payments.find((p) => p.status === 'pending_approval'),
    [payments],
  );

  const amountLabel = selectedPlan
    ? currency === 'INR'
      ? `₹${selectedPlan.price_monthly_inr.toLocaleString('en-IN')}/mo`
      : `$${selectedPlan.price_monthly_usd}/mo`
    : '—';

  const startCheckout = async (provider: 'razorpay' | 'stripe' | 'upi_manual') => {
    setBusy(true);
    setErr(null);
    setInfo(null);
    try {
      const res = await createBillingCheckout({
        org_id: org.id,
        plan_id: selectedPlanId,
        currency: provider === 'upi_manual' ? 'INR' : currency,
        provider,
        success_url: window.location.href,
      });
      setCheckout(res);
      if (res.checkout_url && res.mode === 'live_gateway') {
        window.open(res.checkout_url, '_blank', 'noopener');
        setInfo('Checkout page opened. Complete payment there, then click Confirm Payment below.');
      }
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const confirmInstantPayment = async () => {
    setBusy(true);
    setErr(null);
    try {
      let payId = checkout?.payment.id;
      if (!payId) {
        const res = await createBillingCheckout({
          org_id: org.id,
          plan_id: selectedPlanId,
          currency,
          provider: gatewayProvider,
          success_url: window.location.href,
        });
        payId = res.payment.id;
      }
      const verified = await verifyBillingPayment({
        payment_id: payId,
        mode: 'instant_gateway',
      });
      onUnlocked(verified.bootstrap);
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const submitUtrReference = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!utrRef.trim()) {
      setErr('Enter your UPI UTR or bank transfer reference number.');
      return;
    }
    setBusy(true);
    setErr(null);
    setInfo(null);
    try {
      let payId = checkout?.payment.id;
      if (!payId || checkout?.payment.provider !== 'upi_manual') {
        const res = await createBillingCheckout({
          org_id: org.id,
          plan_id: selectedPlanId,
          currency: 'INR',
          provider: 'upi_manual',
        });
        setCheckout(res);
        payId = res.payment.id;
      }
      const submitted = await verifyBillingPayment({
        payment_id: payId,
        transaction_ref: utrRef.trim(),
        mode: 'utr_review',
      });
      onUnlocked(submitted.bootstrap);
      setInfo(
        `Reference ${submitted.payment.payment_reference} logged. Our team will verify and unlock ${org.name} shortly.`,
      );
      setUtrRef('');
    } catch (e2) {
      setErr((e2 as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const isSuspended = org.subscription_status === 'suspended';

  return (
    <div className="mx-auto max-w-5xl pb-16">
      {/* Top Status Banner */}
      <div className="mb-8 flex flex-wrap items-center justify-between gap-4 border-b border-[#e5e5e5] pb-5">
        <div>
          <span
            className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[11.5px] font-semibold ${
              isSuspended
                ? 'bg-[#fef2f2] text-[#c13515]'
                : pendingApprovalPayment
                  ? 'bg-[#fef9ec] text-[#7c4606]'
                  : 'bg-[#f0f6fc] text-[#0066cc]'
            }`}
          >
            {isSuspended ? (
              <Lock className="h-3.5 w-3.5" />
            ) : pendingApprovalPayment ? (
              <Clock className="h-3.5 w-3.5" />
            ) : (
              <CreditCard className="h-3.5 w-3.5" />
            )}
            {isSuspended
              ? 'Workspace Access Suspended'
              : pendingApprovalPayment
                ? 'Payment Under Verification'
                : 'Subscription Activation Required'}
          </span>
          <h1 className="mt-2.5 text-[30px] font-semibold tracking-[-0.025em] text-[#141413]">
            Activate {org.name}
          </h1>
          <p className="mt-1 text-[14.5px] text-[#5e5d59]">
            {isSuspended
              ? 'Workspace access has been paused. Complete or renew your subscription plan below to restore BOQ, RFQ dispatch, and Client Portals.'
              : pendingApprovalPayment
                ? `Your transfer reference (${pendingApprovalPayment.payment_reference}) is queued for approval, or you can complete instant card/gateway checkout below.`
                : 'Select your plan and complete payment to unlock BOQ drafting, one-click RFQ Excel dispatch, and isolated Client Portals.'}
          </p>
        </div>

        <button
          type="button"
          onClick={onSignOut}
          className="pressable inline-flex items-center gap-1.5 rounded-full border border-[#e5e5e5] bg-white px-4 py-2 text-[12.5px] font-medium text-[#141413] hover:bg-[#f7f7f7]"
        >
          <LogOut className="h-3.5 w-3.5" />
          Sign Out ({userEmail})
        </button>
      </div>

      <div className="grid grid-cols-1 gap-8 lg:grid-cols-12">
        {/* Left Column: Plan Selection */}
        <div className="space-y-4 lg:col-span-7">
          <div className="flex items-center justify-between">
            <h2 className="text-[16px] font-semibold text-[#141413]">1. Choose Subscription Plan</h2>
            <div className="inline-flex rounded-full border border-[#e5e5e5] bg-[#f7f7f7] p-0.5 text-[12px] font-medium">
              <button
                type="button"
                onClick={() => setCurrency('INR')}
                className={`rounded-full px-3 py-1 ${
                  currency === 'INR' ? 'bg-[#141413] text-white' : 'text-[#5e5d59]'
                }`}
              >
                INR (₹)
              </button>
              <button
                type="button"
                onClick={() => setCurrency('USD')}
                className={`rounded-full px-3 py-1 ${
                  currency === 'USD' ? 'bg-[#141413] text-white' : 'text-[#5e5d59]'
                }`}
              >
                USD ($)
              </button>
            </div>
          </div>

          <div className="space-y-3">
            {plans.map((p) => {
              const active = p.id === selectedPlanId;
              const price =
                currency === 'INR'
                  ? `₹${p.price_monthly_inr.toLocaleString('en-IN')}`
                  : `$${p.price_monthly_usd}`;
              return (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => {
                    setSelectedPlanId(p.id);
                    setCheckout(null);
                  }}
                  className={`w-full rounded-2xl border p-5 text-left transition-all ${
                    active
                      ? 'border-[#141413] bg-white surface-float'
                      : 'border-[#e5e5e5] bg-[#f7f7f7] hover:bg-white'
                  }`}
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="text-[16px] font-semibold text-[#141413]">{p.name}</span>
                        {p.recommended && (
                          <span className="rounded-full bg-[#eef7f2] px-2.5 py-0.5 text-[10.5px] font-semibold text-[#1b6b46]">
                            Recommended
                          </span>
                        )}
                      </div>
                      <p className="mt-0.5 text-[13px] text-[#5e5d59]">{p.tagline}</p>
                    </div>
                    <div className="text-right">
                      <span className="num text-[22px] font-semibold text-[#141413]">{price}</span>
                      <span className="text-[12px] text-[#87867f]">/month</span>
                    </div>
                  </div>
                  <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-[12px] text-[#5e5d59]">
                    {p.features.slice(0, 3).map((f) => (
                      <span key={f} className="inline-flex items-center gap-1">
                        <CheckCircle2 className="h-3.5 w-3.5 text-[#1b6b46]" />
                        {f}
                      </span>
                    ))}
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Right Column: Checkout & Payment Methods */}
        <div className="rounded-2xl border border-[#e5e5e5] bg-white p-6 surface-float lg:col-span-5">
          <h2 className="text-[16px] font-semibold text-[#141413]">2. Complete Payment</h2>
          <p className="mt-0.5 text-[12.5px] text-[#5e5d59]">
            Workspace unlocks immediately upon gateway verification or Founder approval.
          </p>

          <div className="mt-4 grid grid-cols-2 gap-1.5 rounded-xl border border-[#e5e5e5] bg-[#f7f7f7] p-1">
            <button
              type="button"
              onClick={() => {
                setMethod('gateway');
                setErr(null);
              }}
              className={`flex items-center justify-center gap-1.5 rounded-lg py-2 text-[12.5px] font-medium ${
                method === 'gateway' ? 'bg-white text-[#141413] shadow-sm' : 'text-[#5e5d59]'
              }`}
            >
              <CreditCard className="h-3.5 w-3.5" />
              Card / Gateway
            </button>
            <button
              type="button"
              onClick={() => {
                setMethod('upi');
                setErr(null);
              }}
              className={`flex items-center justify-center gap-1.5 rounded-lg py-2 text-[12.5px] font-medium ${
                method === 'upi' ? 'bg-white text-[#141413] shadow-sm' : 'text-[#5e5d59]'
              }`}
            >
              <Smartphone className="h-3.5 w-3.5" />
              UPI / Bank Transfer
            </button>
          </div>

          <div className="mt-5 rounded-xl border border-[#e5e5e5] bg-[#f7f7f7] px-4 py-3 text-[13px]">
            <div className="flex items-center justify-between">
              <span className="text-[#5e5d59]">Selected Plan</span>
              <span className="font-semibold text-[#141413]">{selectedPlan?.name}</span>
            </div>
            <div className="mt-1 flex items-center justify-between">
              <span className="text-[#5e5d59]">Monthly Total</span>
              <span className="num text-[16px] font-semibold text-[#141413]">{amountLabel}</span>
            </div>
          </div>

          {err && (
            <div className="mt-4 rounded-xl border border-[#c13515]/30 bg-[#fef2f2] px-3.5 py-2.5 text-[12.5px] text-[#c13515]">
              {err}
            </div>
          )}
          {info && (
            <div className="mt-4 rounded-xl border border-[#1b6b46]/30 bg-[#eef7f2] px-3.5 py-2.5 text-[12.5px] text-[#1b6b46]">
              {info}
            </div>
          )}

          {method === 'gateway' ? (
            <div className="mt-5 space-y-4">
              <div>
                <label className="block text-[12px] font-medium text-[#5e5d59]">Payment Provider</label>
                <div className="mt-1.5 grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setGatewayProvider('razorpay')}
                    className={`rounded-xl border px-3 py-2.5 text-left text-[12.5px] ${
                      gatewayProvider === 'razorpay'
                        ? 'border-[#141413] bg-[#f7f7f7] font-semibold text-[#141413]'
                        : 'border-[#e5e5e5] text-[#5e5d59]'
                    }`}
                  >
                    Razorpay
                    <div className="text-[11px] font-normal text-[#87867f]">UPI, Cards, NetBanking</div>
                  </button>
                  <button
                    type="button"
                    onClick={() => setGatewayProvider('stripe')}
                    className={`rounded-xl border px-3 py-2.5 text-left text-[12.5px] ${
                      gatewayProvider === 'stripe'
                        ? 'border-[#141413] bg-[#f7f7f7] font-semibold text-[#141413]'
                        : 'border-[#e5e5e5] text-[#5e5d59]'
                    }`}
                  >
                    Stripe
                    <div className="text-[11px] font-normal text-[#87867f]">Global Cards & Invoices</div>
                  </button>
                </div>
              </div>

              {checkout?.checkout_url && checkout.mode === 'live_gateway' ? (
                <div className="space-y-2">
                  <a
                    href={checkout.checkout_url}
                    target="_blank"
                    rel="noreferrer"
                    className="pressable flex h-10 w-full items-center justify-center gap-2 rounded-full border border-[#e5e5e5] bg-[#f7f7f7] text-[13px] font-medium text-[#141413]"
                  >
                    <ExternalLink className="h-3.5 w-3.5" />
                    Re-open {gatewayProvider === 'stripe' ? 'Stripe' : 'Razorpay'} Checkout
                  </a>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void confirmInstantPayment()}
                    className="pressable h-11 w-full rounded-full bg-[#ff385c] text-[13.5px] font-medium text-white hover:bg-[#e00b41]"
                  >
                    {busy ? 'Verifying Payment...' : 'I Have Completed Payment · Unlock'}
                  </button>
                </div>
              ) : (
                <div className="space-y-2.5">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void confirmInstantPayment()}
                    className="pressable flex h-11 w-full items-center justify-center gap-2 rounded-full bg-[#ff385c] text-[13.5px] font-medium text-white hover:bg-[#e00b41]"
                  >
                    <ShieldCheck className="h-4 w-4" />
                    {busy ? 'Processing Payment...' : `Pay ${amountLabel} & Activate Now`}
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void startCheckout(gatewayProvider)}
                    className="w-full text-center text-[12px] font-medium text-[#5e5d59] hover:text-[#141413]"
                  >
                    Generate checkout link / invoice ID first
                  </button>
                </div>
              )}
            </div>
          ) : (
            <form onSubmit={(e) => void submitUtrReference(e)} className="mt-5 space-y-4">
              <div className="rounded-xl border border-[#e5e5e5] bg-[#f7f7f7] p-3.5 text-[12.5px]">
                <div className="flex items-center gap-1.5 font-semibold text-[#141413]">
                  <Landmark className="h-3.5 w-3.5 text-[#1b6b46]" />
                  Direct Studio UPI / NEFT Transfer
                </div>
                <div className="mt-2 flex items-center justify-between">
                  <span className="text-[#5e5d59]">UPI ID:</span>
                  <code className="rounded bg-white px-2 py-0.5 font-mono text-[12px] text-[#141413]">
                    {checkout?.upi_id || 'atelier.rfq@okaxis'}
                  </code>
                </div>
                <div className="mt-2 flex items-center justify-between">
                  <span className="text-[#5e5d59]">Amount (INR):</span>
                  <span className="num font-semibold text-[#141413]">
                    ₹{(selectedPlan?.price_monthly_inr || 8999).toLocaleString('en-IN')}
                  </span>
                </div>
                {checkout?.upi_uri ? (
                  <a
                    href={checkout.upi_uri}
                    className="mt-3 inline-flex w-full items-center justify-center gap-1.5 rounded-full border border-[#e5e5e5] bg-white py-1.5 text-[12px] font-medium text-[#141413] hover:bg-[#f0f0f0]"
                  >
                    <Smartphone className="h-3.5 w-3.5" />
                    Open UPI App (GPay / PhonePe / Paytm)
                  </a>
                ) : (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void startCheckout('upi_manual')}
                    className="mt-3 inline-flex w-full items-center justify-center gap-1.5 rounded-full border border-[#e5e5e5] bg-white py-1.5 text-[12px] font-medium text-[#141413] hover:bg-[#f0f0f0]"
                  >
                    Generate UPI Payment Intent
                  </button>
                )}
              </div>

              <div>
                <label className="block text-[12px] font-medium text-[#5e5d59]">
                  UPI UTR / Bank Transaction Reference
                </label>
                <input
                  required
                  value={utrRef}
                  onChange={(e) => setUtrRef(e.target.value)}
                  placeholder="e.g., UTR432910884412"
                  className="mt-1 h-10 w-full rounded-xl border border-[#e5e5e5] bg-white px-3 text-[13px] outline-none focus:border-[#141413]"
                />
              </div>

              <button
                type="submit"
                disabled={busy}
                className="pressable h-11 w-full rounded-full bg-[#141413] text-[13.5px] font-medium text-white hover:bg-[#30302e]"
              >
                {busy ? 'Submitting Reference...' : 'Submit UTR for Approval'}
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
