import { useState } from 'react';
import {
  ArrowRight,
  Building,
  CheckCircle2,
  ClipboardPaste,
  FileSpreadsheet,
  History,
  Layers,
  Lock,
  LogOut,
  Mail,
  MessageSquare,
  Scale,
  Shield,
  ShieldCheck,
  Sparkles,
  UserCheck,
  Users,
} from 'lucide-react';
import { PLANS } from '../localEngine';
import type { AuthSession, BootstrapPayload } from '../types';
import { loginWorkspace } from '../api';
import { AtelierLogo } from './AtelierLogo';
import { ThemeToggle } from './ThemeToggle';

export type PublicPage = 'home' | 'features' | 'pricing';

interface PublicSiteProps {
  page: PublicPage;
  session?: AuthSession | null;
  onSignOut?: () => void;
  onNavigate: (target: PublicPage | 'signin' | 'signup', planId?: string) => void;
  onAuthenticated: (session: AuthSession, bootstrap: BootstrapPayload) => void;
}

export function PublicNavbar({
  active,
  session,
  onSignOut,
  isFounderView,
}: {
  active: PublicPage | 'signin' | 'signup';
  session?: AuthSession | null;
  onSignOut?: () => void;
  onNavigate?: (target: PublicPage | 'signin' | 'signup') => void;
  isFounderView?: boolean;
}) {
  return (
    <header className="frosted-subnav sticky top-0 z-30 border-b border-[#ede6e3]">
      <div className="mx-auto flex h-16 max-w-[1160px] items-center justify-between gap-4 px-4 sm:px-8">
        <div className="flex items-center gap-6">
          <a href="#/" className="pressable flex items-center text-left">
            <AtelierLogo size={26} />
          </a>

          <nav className="hidden items-center gap-1 md:flex">
            {(
              [
                ['home', '#/', 'Product'],
                ['features', '#/features', 'Workflow'],
                ['pricing', '#/pricing', 'Pricing'],
              ] as const
            ).map(([id, href, label]) => (
              <a
                key={id}
                href={href}
                className={`pressable rounded-full px-3.5 py-1.5 text-[13px] font-medium transition-colors ${
                  active === id
                    ? 'bg-[#f3ece9] text-[#141413]'
                    : 'text-[#5e5d59] hover:text-[#141413]'
                }`}
              >
                {label}
              </a>
            ))}
          </nav>
        </div>

        <div className="flex items-center gap-2.5 sm:gap-3">
          <ThemeToggle />
          {isFounderView && (
            <span className="hidden rounded-full bg-[#eef7f2] px-2.5 py-0.5 text-[11px] font-semibold text-[#1b6b46] sm:inline-flex">
              Founder Mode
            </span>
          )}
          {session ? (
            <>
              <a
                href="#/overview"
                className="pressable inline-flex items-center gap-1.5 rounded-full bg-[#ff385c] px-4 py-1.5 text-[13px] font-medium text-white hover:bg-[#e00b41]"
              >
                Open Workspace
                <ArrowRight className="h-3.5 w-3.5" />
              </a>
              {onSignOut && (
                <button
                  type="button"
                  onClick={onSignOut}
                  className="inline-flex items-center gap-1 rounded-full border border-[#e5e5e5] bg-white px-3.5 py-1.5 text-[12.5px] font-medium text-[#5e5d59] hover:text-[#141413]"
                >
                  <LogOut className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">Sign Out</span>
                </button>
              )}
            </>
          ) : (
            <>
              <a
                href="#/signin"
                className={`pressable rounded-full px-4 py-1.5 text-[13px] font-medium transition-colors ${
                  active === 'signin'
                    ? 'bg-[#141413] text-white'
                    : 'border border-[#e5e5e5] bg-white text-[#141413] hover:border-[#141413]'
                }`}
              >
                Sign In
              </a>
              <a
                href="#/signup"
                className="pressable rounded-full bg-[#ff385c] px-4 py-1.5 text-[13px] font-medium text-white hover:bg-[#e00b41]"
              >
                Get Started
              </a>
            </>
          )}
        </div>
      </div>

      {/* Mobile page tabs */}
      <div className="flex items-center gap-1 border-t border-[#f3ece9] px-4 py-2 md:hidden">
        {(
          [
            ['home', '#/', 'Product'],
            ['features', '#/features', 'Workflow'],
            ['pricing', '#/pricing', 'Pricing'],
          ] as const
        ).map(([id, href, label]) => (
          <a
            key={id}
            href={href}
            className={`rounded-full px-3 py-1 text-[12px] font-medium ${
              active === id ? 'bg-[#f3ece9] text-[#141413]' : 'text-[#5e5d59]'
            }`}
          >
            {label}
          </a>
        ))}
      </div>
    </header>
  );
}

export function PublicSite({
  page,
  session,
  onSignOut,
  onAuthenticated,
}: PublicSiteProps) {
  const [currency, setCurrency] = useState<'INR' | 'USD'>('INR');
  const [busyDemo, setBusyDemo] = useState<string | null>(null);
  const [demoErr, setDemoErr] = useState<string | null>(null);

  const isFounderView =
    typeof window !== 'undefined' &&
    new URLSearchParams(window.location.search).get('founder') === '1';

  const handleQuickDemo = async (
    demoEmail: string,
    mode: 'super_admin' | 'tenant',
    tag: string,
  ) => {
    setBusyDemo(tag);
    setDemoErr(null);
    try {
      const res = await loginWorkspace(demoEmail, 'atelier2026');
      onAuthenticated(
        {
          mode,
          user: res.user,
          org_id: res.bootstrap.active_organization.id,
          token: res.token,
        },
        res.bootstrap,
      );
    } catch (e) {
      setDemoErr((e as Error).message);
    } finally {
      setBusyDemo(null);
    }
  };

  return (
    <div className="flex min-h-screen flex-col bg-[#faebd7] text-[#141413]">
      <PublicNavbar
        active={page}
        session={session}
        onSignOut={onSignOut}
        isFounderView={isFounderView}
      />

      <main className="mx-auto w-full max-w-[1160px] flex-1 px-4 py-12 sm:px-8">
        {/* PAGE 1: HOME / PRODUCT */}
        {page === 'home' && (
          <div className="space-y-20">
            {/* Editorial Hero */}
            <section className="grid grid-cols-1 gap-10 lg:grid-cols-12 lg:items-center">
              <div className="space-y-6 lg:col-span-7">
                <div className="inline-flex items-center gap-2 rounded-full border border-[#e5e5e5] bg-white px-3.5 py-1 text-[12px] font-medium text-[#30302e]">
                  <Sparkles className="h-3.5 w-3.5 text-[#ff385c]" />
                  RFQ & Rate Intelligence for Interior Studios
                </div>

                <h1 className="text-[38px] leading-[1.12] tracking-[-0.03em] text-[#141413] sm:text-[48px]">
                  <span className="font-sans-ui font-bold">From messy BOQs to </span>
                  <span className="font-serif-editorial font-normal italic text-[#30302e]">
                    clean vendor awards & price memory.
                  </span>
                </h1>

                <p className="max-w-xl text-[16px] leading-relaxed text-[#5e5d59]">
                  Validate BOQ sheets, auto-group trade packages, dispatch RFQ Excel workbooks on Email or WhatsApp in one click, auto-capture returned vendor quotes by RFQ code, and share private Client Portals.
                </p>

                <div className="flex flex-wrap items-center gap-3 pt-1">
                  <a
                    href={session ? '#/overview' : '#/signup'}
                    className="pressable inline-flex h-12 items-center gap-2 rounded-full bg-[#ff385c] px-6 text-[14px] font-medium text-white hover:bg-[#e00b41]"
                  >
                    {session ? 'Open Your Workspace' : 'Create Studio Account'}
                    <ArrowRight className="h-4 w-4" />
                  </a>
                  <a
                    href="#/pricing"
                    className="pressable inline-flex h-12 items-center gap-2 rounded-full border border-[#e5e5e5] bg-white px-6 text-[14px] font-medium text-[#141413] hover:border-[#141413]"
                  >
                    View Plans & Pricing
                  </a>
                  <a
                    href="#/features"
                    className="px-3 text-[13.5px] font-medium text-[#0066cc] hover:underline"
                  >
                    See 6-Stage Workflow →
                  </a>
                </div>

                {/* 3-Step Onboarding Promise */}
                <div className="grid grid-cols-1 gap-3 border-t border-[#e5e5e5] pt-6 sm:grid-cols-3">
                  <div>
                    <div className="font-mono-index text-[11px] font-semibold text-[#87867f]">
                      01 · SIGN UP
                    </div>
                    <div className="mt-1 text-[13.5px] font-semibold text-[#141413]">
                      Create studio account
                    </div>
                    <p className="mt-0.5 text-[12px] text-[#5e5d59]">
                      Choose Multi-Client Agency or Single-Client mode.
                    </p>
                  </div>
                  <div>
                    <div className="font-mono-index text-[11px] font-semibold text-[#87867f]">
                      02 · ACTIVATE
                    </div>
                    <div className="mt-1 text-[13.5px] font-semibold text-[#141413]">
                      Pay via Card or UPI
                    </div>
                    <p className="mt-0.5 text-[12px] text-[#5e5d59]">
                      Instant workspace unlock upon checkout verification.
                    </p>
                  </div>
                  <div>
                    <div className="font-mono-index text-[11px] font-semibold text-[#87867f]">
                      03 · COLLABORATE
                    </div>
                    <div className="mt-1 text-[13.5px] font-semibold text-[#141413]">
                      Add team logins
                    </div>
                    <p className="mt-0.5 text-[12px] text-[#5e5d59]">
                      Give Design, Purchase & Clients their own email & password.
                    </p>
                  </div>
                </div>
              </div>

              {/* Right Card: Interactive Live Sandbox Preview */}
              <div className="rounded-2xl border border-[#e5e5e5] bg-white p-6 surface-float lg:col-span-5">
                <div className="flex items-center justify-between border-b border-[#e5e5e5] pb-4">
                  <div>
                    <div className="text-[14px] font-semibold text-[#141413]">
                      Interactive Demo Workspaces
                    </div>
                    <div className="text-[12px] text-[#5e5d59]">
                      Test the full BOQ, RFQ & Client Portal live
                    </div>
                  </div>
                  <span className="rounded-full bg-[#eef7f2] px-2.5 py-0.5 text-[11px] font-semibold text-[#1b6b46]">
                    Live Sandbox
                  </span>
                </div>

                {demoErr && (
                  <div className="mt-3 rounded-xl border border-[#c13515]/30 bg-[#fef2f2] px-3 py-2 text-[12px] text-[#c13515]">
                    {demoErr}
                  </div>
                )}

                <div className="mt-4 space-y-3">
                  {isFounderView && (
                    <button
                      type="button"
                      disabled={busyDemo !== null}
                      onClick={() => void handleQuickDemo('meera@ateliermeridian.in', 'super_admin', 'founder')}
                      className="dark-band pressable flex w-full items-center justify-between rounded-xl border border-[#141413] bg-[#141413] px-4 py-3 text-left text-white"
                    >
                      <div>
                        <div className="flex items-center gap-2 text-[13px] font-semibold">
                          <Shield className="h-3.5 w-3.5 text-[#34d399]" />
                          Founder Console (?founder=1)
                        </div>
                        <div className="text-[11px] text-[#b0aea5]">
                          Manage all paying clients, UTR approvals & workspaces
                        </div>
                      </div>
                      <ArrowRight className="h-4 w-4" />
                    </button>
                  )}

                  <button
                    type="button"
                    disabled={busyDemo !== null}
                    onClick={() => void handleQuickDemo('meera@ateliermeridian.in', 'tenant', 'agency')}
                    className="pressable flex w-full items-center justify-between rounded-xl border border-[#e5e5e5] bg-[#f7f7f7] px-4 py-3.5 text-left hover:border-[#141413] hover:bg-white"
                  >
                    <div>
                      <div className="flex items-center gap-2 text-[13.5px] font-semibold text-[#141413]">
                        <Building className="h-4 w-4 text-[#0066cc]" />
                        {busyDemo === 'agency' ? 'Opening...' : 'Multi-Client Agency Studio'}
                      </div>
                      <div className="mt-0.5 text-[12px] text-[#5e5d59]">
                        Parallel projects, RFQ dispatch, quote comparison & portals
                      </div>
                    </div>
                    <ArrowRight className="h-4 w-4 text-[#87867f]" />
                  </button>

                  <button
                    type="button"
                    disabled={busyDemo !== null}
                    onClick={() => void handleQuickDemo('ananya@korahospitality.in', 'tenant', 'single')}
                    className="pressable flex w-full items-center justify-between rounded-xl border border-[#e5e5e5] bg-[#f7f7f7] px-4 py-3.5 text-left hover:border-[#141413] hover:bg-white"
                  >
                    <div>
                      <div className="flex items-center gap-2 text-[13.5px] font-semibold text-[#141413]">
                        <UserCheck className="h-4 w-4 text-[#1b6b46]" />
                        {busyDemo === 'single' ? 'Opening...' : 'Single-Client Turnkey Portal'}
                      </div>
                      <div className="mt-0.5 text-[12px] text-[#5e5d59]">
                        Dedicated workspace for one client or fit-out site
                      </div>
                    </div>
                    <ArrowRight className="h-4 w-4 text-[#87867f]" />
                  </button>
                </div>

                <div className="mt-5 flex items-center justify-between border-t border-[#e5e5e5] pt-4 text-[12.5px]">
                  <span className="text-[#5e5d59]">Ready for your own studio?</span>
                  <a href="#/signup" className="font-semibold text-[#ff385c] hover:underline">
                    Create Account →
                  </a>
                </div>
              </div>
            </section>

            {/* Core Pillars Grid */}
            <section className="space-y-6 border-t border-[#e5e5e5] pt-14">
              <div className="flex flex-wrap items-end justify-between gap-4">
                <div>
                  <div className="text-[12.5px] font-medium text-[#5e5d59]">Built for Real Fit-Out Teams</div>
                  <h2 className="mt-1 text-[28px] font-semibold tracking-[-0.02em] text-[#141413]">
                    Everything between BOQ Excel & Purchase Order
                  </h2>
                </div>
                <a
                  href="#/features"
                  className="pressable rounded-full border border-[#e5e5e5] bg-white px-4 py-2 text-[13px] font-medium text-[#141413] hover:border-[#141413]"
                >
                  Explore Full Workflow
                </a>
              </div>

              <div className="grid grid-cols-1 gap-5 md:grid-cols-2 lg:grid-cols-4">
                {[
                  {
                    icon: FileSpreadsheet,
                    title: '3 BOQ Intake Routes',
                    desc: 'Quick Copy-Paste package, strict Excel template validation, or AI brief/PDF schedule extraction.',
                  },
                  {
                    icon: MessageSquare,
                    title: '1-Click Email & WhatsApp',
                    desc: 'Export pre-tagged RFQ .xlsx sheets and auto-capture returned vendor quotes from their RFQ code.',
                  },
                  {
                    icon: Scale,
                    title: 'Split-Line Quote Matrix',
                    desc: 'Compare every vendor side by side with lowest rate highlights and award per package or per line item.',
                  },
                  {
                    icon: History,
                    title: 'Price History Memory',
                    desc: 'Every saved quote builds an institutional benchmark library across projects, trades, and vendors.',
                  },
                ].map((c) => {
                  const Icon = c.icon;
                  return (
                    <div key={c.title} className="rounded-2xl border border-[#e5e5e5] bg-white p-6">
                      <Icon className="h-5 w-5 text-[#141413]" />
                      <h3 className="mt-4 text-[16px] font-semibold text-[#141413]">{c.title}</h3>
                      <p className="mt-1.5 text-[13px] leading-relaxed text-[#5e5d59]">{c.desc}</p>
                    </div>
                  );
                })}
              </div>
            </section>
          </div>
        )}

        {/* PAGE 2: WORKFLOW / FEATURES */}
        {page === 'features' && (
          <div className="space-y-12">
            <div className="flex flex-wrap items-end justify-between gap-4 border-b border-[#e5e5e5] pb-6">
              <div>
                <div className="text-[12.5px] font-medium text-[#5e5d59]">Architecture & Process</div>
                <h1 className="mt-1 text-[34px] font-semibold tracking-[-0.025em] text-[#141413]">
                  How Atelier RFQ Carries Every Package
                </h1>
                <p className="mt-1 max-w-2xl text-[15px] text-[#5e5d59]">
                  Designed around separation of duties between Design, Techno-Commercial, Purchase, Clients, and Trade Vendors — while keeping PO issuance in your existing accounting/ERP tool.
                </p>
              </div>
              <a
                href="#/signup"
                className="pressable rounded-full bg-[#ff385c] px-5 py-2.5 text-[13.5px] font-medium text-white hover:bg-[#e00b41]"
              >
                Start Your Studio
              </a>
            </div>

            <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
              {[
                {
                  step: 'STAGE 01 · ADMIN & ROLE LOGINS',
                  icon: Users,
                  title: 'Role-Scoped Team & Vendor Onboarding',
                  points: [
                    'Create individual logins & passwords for Design, Estimation, Purchase, and Client stakeholders',
                    'Manage approved trade vendors by specialty (Joinery, Lighting, Stone, Loose Furniture)',
                    'Strict tenant & role isolation — each person sees only the workspace stages they need',
                  ],
                },
                {
                  step: 'STAGE 02 · BOQ INTAKE & VALIDATION',
                  icon: ClipboardPaste,
                  title: 'Clean Data Before Any RFQ Goes Out',
                  points: [
                    'Fast-track Copy-Paste for urgent single packages straight to RFQ',
                    'Downloadable .xlsx BOQ template with automated row error reports on Quantity, Unit, and Package',
                    'AI brief reader drafts structured BOQ lines from architectural text schedules and notes',
                  ],
                },
                {
                  step: 'STAGE 03 · PACKAGING & RFQ DISPATCH',
                  icon: Mail,
                  title: 'Auto-Packaging & Multi-Channel RFQ Excel',
                  points: [
                    'Automatically groups validated BOQ rows by trade Package column',
                    'Generates vendor-ready .xlsx workbooks embedded with hidden & visible unique RFQ codes',
                    'One-click dispatch via Email, WhatsApp, or secure Vendor Magic Link',
                  ],
                },
                {
                  step: 'STAGE 04 · QUOTE CAPTURE & VERSIONS',
                  icon: Layers,
                  title: 'Auto-Capture Returned Excel Replies',
                  points: [
                    'Upload any vendor-filled .xlsx reply to detect the RFQ code and extract line unit rates automatically',
                    'Supports currency cleanup (₹, INR, commas) and tracks full version history (v1, v2, v3...)',
                    'Flags closed/awarded RFQs so late revisions cannot corrupt approved numbers',
                  ],
                },
                {
                  step: 'STAGE 05 · COMPARISON & CLIENT PORTAL',
                  icon: ShieldCheck,
                  title: 'Side-by-Side Matrix & Private Client Approval',
                  points: [
                    'Highlights best overall quote and lowest rate per line item across all bidders',
                    'Select winners at Package level or Split Per Line, then export a clean PO Handoff JSON',
                    'Share read-only Single-Client Portals with toggles for vendor anonymization & digital sign-off',
                  ],
                },
                {
                  step: 'STAGE 06 · RATE MEMORY',
                  icon: Lock,
                  title: 'Cross-Project Price History Archive',
                  points: [
                    'Every submitted quote rate updates your studio rate memory automatically',
                    'Benchmark new projects against past executed rates by item, unit, vendor, and RFQ code',
                    'Eliminates re-estimating standard millwork, stone, and architectural lighting packages',
                  ],
                },
              ].map((s) => {
                const Icon = s.icon;
                return (
                  <div key={s.step} className="rounded-2xl border border-[#e5e5e5] bg-white p-6">
                    <div className="flex items-center justify-between">
                      <span className="font-mono-index text-[11px] font-semibold text-[#87867f]">
                        {s.step}
                      </span>
                      <Icon className="h-4 w-4 text-[#ff385c]" />
                    </div>
                    <h2 className="mt-2.5 text-[18px] font-semibold text-[#141413]">{s.title}</h2>
                    <ul className="mt-3 space-y-2 text-[13.5px] text-[#5e5d59]">
                      {s.points.map((pt) => (
                        <li key={pt} className="flex items-start gap-2">
                          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#1b6b46]" />
                          <span>{pt}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* PAGE 3: PRICING */}
        {page === 'pricing' && (
          <div className="space-y-12">
            <div className="flex flex-wrap items-end justify-between gap-4 border-b border-[#e5e5e5] pb-6">
              <div>
                <div className="text-[12.5px] font-medium text-[#5e5d59]">Transparent SaaS Plans</div>
                <h1 className="mt-1 text-[34px] font-semibold tracking-[-0.025em] text-[#141413]">
                  Choose Multi-Client Studio or Single-Client Portal
                </h1>
                <p className="mt-1 text-[15px] text-[#5e5d59]">
                  Create your studio account first, then unlock immediately via Card, Razorpay, Stripe, or UPI verification.
                </p>
              </div>

              <div className="inline-flex rounded-full border border-[#e5e5e5] bg-[#f7f7f7] p-1 text-[12.5px] font-medium">
                <button
                  type="button"
                  onClick={() => setCurrency('INR')}
                  className={`rounded-full px-4 py-1.5 ${
                    currency === 'INR' ? 'bg-[#141413] text-white' : 'text-[#5e5d59]'
                  }`}
                >
                  INR (₹)
                </button>
                <button
                  type="button"
                  onClick={() => setCurrency('USD')}
                  className={`rounded-full px-4 py-1.5 ${
                    currency === 'USD' ? 'bg-[#141413] text-white' : 'text-[#5e5d59]'
                  }`}
                >
                  USD ($)
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
              {PLANS.map((p) => {
                const price =
                  currency === 'INR'
                    ? `₹${p.price_monthly_inr.toLocaleString('en-IN')}`
                    : `$${p.price_monthly_usd}`;
                return (
                  <div
                    key={p.id}
                    className={`flex flex-col justify-between rounded-2xl border p-6 ${
                      p.recommended
                        ? 'border-[#141413] bg-white surface-float'
                        : 'border-[#e5e5e5] bg-white'
                    }`}
                  >
                    <div>
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[18px] font-semibold text-[#141413]">{p.name}</span>
                        {p.recommended && (
                          <span className="rounded-full bg-[#eef7f2] px-2.5 py-0.5 text-[11px] font-semibold text-[#1b6b46]">
                            Most Popular
                          </span>
                        )}
                      </div>
                      <p className="mt-1.5 text-[13px] text-[#5e5d59]">{p.tagline}</p>

                      <div className="mt-5 flex items-baseline gap-1 border-b border-[#e5e5e5] pb-5">
                        <span className="num text-[34px] font-bold tracking-tight text-[#141413]">
                          {price}
                        </span>
                        <span className="text-[13px] text-[#87867f]">/ month</span>
                      </div>

                      <div className="mt-5 space-y-2.5 text-[13px] text-[#30302e]">
                        {p.features.map((f) => (
                          <div key={f} className="flex items-start gap-2">
                            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#1b6b46]" />
                            <span>{f}</span>
                          </div>
                        ))}
                      </div>
                    </div>

                    <a
                      href={`#/signup?plan=${encodeURIComponent(p.id)}`}
                      className={`pressable mt-8 flex h-11 w-full items-center justify-center rounded-full text-[13.5px] font-medium ${
                        p.recommended
                          ? 'bg-[#ff385c] text-white hover:bg-[#e00b41]'
                          : 'bg-[#141413] text-white hover:bg-[#30302e]'
                      }`}
                    >
                      Create Account & Buy {p.name}
                    </a>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </main>

      {/* Editorial Footer */}
      <footer className="dark-band mt-auto bg-[#141413] text-[#ffffff]">
        <div className="mx-auto flex max-w-[1160px] flex-wrap items-center justify-between gap-4 px-4 py-8 text-[12.5px] text-[#b0aea5] sm:px-8">
          <span>Atelier RFQ · Interior Procurement & Rate Intelligence</span>
          <div className="flex flex-wrap items-center gap-5">
            <a href="#/" className="hover:text-white">Product</a>
            <a href="#/features" className="hover:text-white">Workflow</a>
            <a href="#/pricing" className="hover:text-white">Pricing</a>
            <a href="#/signin" className="hover:text-white">Sign In</a>
            <a href="#/signup" className="hover:text-white">Create Account</a>
          </div>
        </div>
      </footer>
    </div>
  );
}
