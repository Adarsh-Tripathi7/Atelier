import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Building,
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  Mail,
  Shield,
  Sparkles,
  UserCheck,
} from 'lucide-react';
import type { AuthSession, BootstrapPayload, PortalMode } from '../types';
import { PublicNavbar, type PublicPage } from './PublicSite';
import {
  forgotPassword,
  googleSignIn,
  loginWorkspace,
  resetPassword,
  signupWorkspace,
} from '../api';

interface AuthGateProps {
  initialView?: 'signin' | 'signup';
  initialPlanId?: string;
  initialEmail?: string;
  initialNotice?: string | null;
  onNavigatePublic?: (target: PublicPage | 'signin' | 'signup') => void;
  onAuthenticated: (session: AuthSession, bootstrap: BootstrapPayload) => void;
}

type AuthView = 'signin' | 'signup' | 'forgot' | 'reset';

function passwordStrength(pw: string): { label: string; score: number; color: string } {
  if (!pw) return { label: '', score: 0, color: 'bg-[#f0f0f0]' };
  let score = 0;
  if (pw.length >= 6) score += 1;
  if (pw.length >= 8 && /[0-9]/.test(pw)) score += 1;
  if (/[A-Z]/.test(pw) || /[^a-zA-Z0-9]/.test(pw)) score += 1;
  if (score <= 1) return { label: 'Weak (use 8+ chars & numbers)', score: 1, color: 'bg-[#c13515]' };
  if (score === 2) return { label: 'Fair', score: 2, color: 'bg-[#d97706]' };
  return { label: 'Strong', score: 3, color: 'bg-[#1b6b46]' };
}

function GoogleMark() {
  return (
    <svg className="h-4 w-4" viewBox="0 0 24 24" aria-hidden="true">
      <path
        fill="#4285F4"
        d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
      />
      <path
        fill="#34A853"
        d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z"
      />
      <path
        fill="#FBBC05"
        d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"
      />
      <path
        fill="#EA4335"
        d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
      />
    </svg>
  );
}

export function AuthGate({
  initialView = 'signin',
  initialPlanId,
  initialEmail,
  initialNotice,
  onNavigatePublic,
  onAuthenticated,
}: AuthGateProps) {
  const isFounderView = useMemo(
    () => new URLSearchParams(window.location.search).get('founder') === '1',
    [],
  );
  const googleClientId = import.meta.env.VITE_GOOGLE_CLIENT_ID as string | undefined;

  const [view, setView] = useState<AuthView>(initialView);
  const [email, setEmail] = useState(initialEmail || '');
  const [password, setPassword] = useState('');
  const [showPw, setShowPw] = useState(false);

  // Signup state
  const [orgName, setOrgName] = useState('');
  const [adminName, setAdminName] = useState('');
  const [signupEmail, setSignupEmail] = useState('');
  const [signupPassword, setSignupPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [planId, setPlanId] = useState(initialPlanId || 'multi_studio');
  const [portalMode, setPortalMode] = useState<PortalMode>(
    initialPlanId === 'single_starter' ? 'single_client' : 'multi_client',
  );

  useEffect(() => {
    setView(initialView);
  }, [initialView]);

  useEffect(() => {
    if (initialPlanId) {
      setPlanId(initialPlanId);
      setPortalMode(initialPlanId === 'single_starter' ? 'single_client' : 'multi_client');
    }
  }, [initialPlanId]);

  // Forgot / Reset password state
  const [resetEmail, setResetEmail] = useState('');
  const [resetToken, setResetToken] = useState('');
  const [previewCode, setPreviewCode] = useState('');
  const [otpCode, setOtpCode] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmNewPassword, setConfirmNewPassword] = useState('');

  // Google account sheet (when VITE_GOOGLE_CLIENT_ID is not yet configured)
  const [showGoogleModal, setShowGoogleModal] = useState(false);
  const [googleEmail, setGoogleEmail] = useState('');
  const [googleName, setGoogleName] = useState('');
  const [googleOrgName, setGoogleOrgName] = useState('');
  const googleBtnRef = useRef<HTMLDivElement>(null);

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(initialNotice || null);

  useEffect(() => {
    if (initialEmail) setEmail(initialEmail);
  }, [initialEmail]);

  useEffect(() => {
    if (initialNotice) setNotice(initialNotice);
  }, [initialNotice]);

  // Load real Google Identity Services if VITE_GOOGLE_CLIENT_ID is provided
  useEffect(() => {
    if (!googleClientId) return;
    const script = document.createElement('script');
    script.src = 'https://accounts.google.com/gsi/client';
    script.async = true;
    script.defer = true;
    script.onload = () => {
      const g = (window as unknown as { google?: any }).google;
      if (!g?.accounts?.id) return;
      g.accounts.id.initialize({
        client_id: googleClientId,
        callback: async (response: { credential?: string }) => {
          if (!response.credential) return;
          setBusy(true);
          setError(null);
          try {
            const res = await googleSignIn({ id_token: response.credential });
            onAuthenticated(
              {
                mode: 'tenant',
                user: res.user,
                org_id: res.bootstrap.active_organization.id,
                token: res.token,
              },
              res.bootstrap,
            );
          } catch (err) {
            setError((err as Error).message);
          } finally {
            setBusy(false);
          }
        },
      });
      if (googleBtnRef.current) {
        g.accounts.id.renderButton(googleBtnRef.current, {
          theme: 'outline',
          size: 'large',
          shape: 'pill',
          width: 360,
        });
      }
    };
    document.head.appendChild(script);
    return () => {
      script.remove();
    };
  }, [googleClientId, onAuthenticated]);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const res = await loginWorkspace(email, password);
      const isFounder = isFounderView && email.trim().toLowerCase() === 'meera@ateliermeridian.in';
      onAuthenticated(
        {
          mode: isFounder ? 'super_admin' : 'tenant',
          user: res.user,
          org_id: res.bootstrap.active_organization.id,
          token: res.token,
        },
        res.bootstrap,
      );
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const handleSignup = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    if (signupPassword.length < 6) {
      setError('Password must be at least 6 characters.');
      return;
    }
    if (signupPassword !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }
    setBusy(true);
    try {
      const res = await signupWorkspace({
        org_name: orgName,
        admin_name: adminName,
        email: signupEmail,
        password: signupPassword,
        plan_id: planId,
        portal_mode: portalMode,
      });
      onAuthenticated(
        {
          mode: 'tenant',
          user: res.user,
          org_id: res.bootstrap.active_organization.id,
          token: res.token,
        },
        res.bootstrap,
      );
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const handleForgotSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const res = await forgotPassword(resetEmail);
      setResetToken(res.reset_token);
      setPreviewCode(res.preview_code || '');
      if (res.preview_code) {
        setNotice(`Preview Mode (no email server connected): Your 6-digit verification code is ${res.preview_code}`);
      } else {
        setNotice(`We sent a 6-digit password reset code to ${resetEmail}.`);
      }
      setView('reset');
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const handleResetSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (newPassword.length < 6) {
      setError('New password must be at least 6 characters.');
      return;
    }
    if (newPassword !== confirmNewPassword) {
      setError('Passwords do not match.');
      return;
    }
    setBusy(true);
    try {
      const res = await resetPassword({
        email: resetEmail,
        reset_token: resetToken,
        code: otpCode,
        new_password: newPassword,
      });
      onAuthenticated(
        {
          mode: 'tenant',
          user: res.user,
          org_id: res.bootstrap.active_organization.id,
          token: res.token,
        },
        res.bootstrap,
      );
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const handleGoogleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!googleEmail.trim()) return;
    setBusy(true);
    setError(null);
    try {
      const res = await googleSignIn({
        email: googleEmail,
        name: googleName || googleEmail.split('@')[0],
        org_name: googleOrgName,
        plan_id: 'multi_studio',
        portal_mode: 'multi_client',
      });
      setShowGoogleModal(false);
      onAuthenticated(
        {
          mode: 'tenant',
          user: res.user,
          org_id: res.bootstrap.active_organization.id,
          token: res.token,
        },
        res.bootstrap,
      );
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const handleQuickDemo = async (
    demoEmail: string,
    mode: 'super_admin' | 'tenant',
  ) => {
    setBusy(true);
    setError(null);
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
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const pwStrength = passwordStrength(signupPassword);
  const resetStrength = passwordStrength(newPassword);

  return (
    <div className="flex min-h-screen flex-col bg-[#faebd7]">
      <PublicNavbar
        active={view === 'signup' ? 'signup' : 'signin'}
        isFounderView={isFounderView}
        onNavigate={(t) => {
          if (t === 'signin' || t === 'signup') {
            setView(t);
            setError(null);
            setNotice(null);
          }
          onNavigatePublic?.(t);
        }}
      />
      <div className="mx-auto w-full max-w-[1160px] flex-1 px-4 py-10 sm:px-8">
        <div className="grid grid-cols-1 gap-10 lg:grid-cols-12 lg:items-start">
          {/* Left Editorial Intro + Isolated Sandbox Access */}
          <div className="space-y-8 lg:col-span-6">
            <div>
              <h1 className="text-[36px] leading-[1.15] tracking-[-0.025em] text-[#141413] md:text-[42px]">
                <span className="font-sans-ui font-bold">Studio procurement, </span>
                <span className="font-serif-editorial font-normal italic text-[#30302e]">
                  simplified for design teams and their clients.
                </span>
              </h1>
              <p className="mt-4 text-[15px] leading-relaxed text-[#5e5d59]">
                Create your studio account, choose a subscription plan to unlock workspace access, and invite your design, estimation, and purchase team with their own logins and passwords.
              </p>
            </div>

            <div className="rounded-2xl border border-[#e5e5e5] bg-[#f7f7f7] p-6">
              <div className="flex items-center gap-2 text-[13px] font-semibold text-[#141413]">
                <Sparkles className="h-4 w-4 text-[#ff385c]" />
                Instant Demo Access
              </div>
              <p className="mt-1 text-[12px] text-[#5e5d59]">
                Explore a pre-loaded workspace in one click:
              </p>

              <div className="mt-4 space-y-2.5">
                {isFounderView && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleQuickDemo('meera@ateliermeridian.in', 'super_admin')}
                    className="dark-band pressable flex w-full items-center justify-between rounded-xl border border-[#141413] bg-[#141413] px-4 py-3 text-left text-white hover:bg-[#30302e]"
                  >
                    <div>
                      <div className="flex items-center gap-2 text-[13px] font-semibold">
                        <Shield className="h-3.5 w-3.5 text-[#34d399]" />
                        Platform Founder (Super-Admin)
                      </div>
                      <div className="text-[11px] text-[#b0aea5]">
                        Switch across all subscriber workspaces
                      </div>
                    </div>
                    <ArrowRight className="h-4 w-4" />
                  </button>
                )}

                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleQuickDemo('meera@ateliermeridian.in', 'tenant')}
                  className="pressable flex w-full items-center justify-between rounded-xl border border-[#e5e5e5] bg-white px-4 py-2.5 text-left hover:border-[#141413]"
                >
                  <div>
                    <div className="flex items-center gap-2 text-[13px] font-semibold text-[#141413]">
                      <Building className="h-3.5 w-3.5 text-[#0066cc]" />
                      Interior Design Studio (Multi-Client)
                    </div>
                    <div className="text-[11px] text-[#5e5d59]">
                      Manage parallel projects, RFQs, and private Client Portals
                    </div>
                  </div>
                  <ArrowRight className="h-3.5 w-3.5 text-[#87867f]" />
                </button>

                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleQuickDemo('ananya@korahospitality.in', 'tenant')}
                  className="pressable flex w-full items-center justify-between rounded-xl border border-[#e5e5e5] bg-white px-4 py-2.5 text-left hover:border-[#141413]"
                >
                  <div>
                    <div className="flex items-center gap-2 text-[13px] font-semibold text-[#141413]">
                      <UserCheck className="h-3.5 w-3.5 text-[#1b6b46]" />
                      Single-Project Workspace
                    </div>
                    <div className="text-[11px] text-[#5e5d59]">
                      Focused procurement portal for one turnkey interior project
                    </div>
                  </div>
                    <ArrowRight className="h-3.5 w-3.5 text-[#87867f]" />
                  </button>
                </div>

                <div className="mt-4 border-t border-[#e5e5e5] pt-3">
                  <div className="flex items-center justify-between text-[11px] text-[#5e5d59]">
                    <span>Switch Meridian role directly</span>
                    <span className="font-mono-index">pw: atelier2026</span>
                  </div>
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {(
                      [
                        ['Admin (Business)', 'meera@ateliermeridian.in'],
                        ['Design', 'aarav@ateliermeridian.in'],
                        ['Purchase', 'vikram@ateliermeridian.in'],
                        ['Vendor', 'bids@kalawood.in'],
                        ['Client', 'rohan@meridianhospitality.in'],
                      ] as const
                    ).map(([roleLabel, roleEmail]) => (
                      <button
                        key={roleEmail}
                        type="button"
                        disabled={busy}
                        onClick={() => {
                          setEmail(roleEmail);
                          setPassword('atelier2026');
                          void handleQuickDemo(roleEmail, 'tenant');
                        }}
                        className="pressable rounded-full border border-[#e5e5e5] bg-white px-3 py-1 text-[11.5px] font-medium text-[#141413] hover:border-[#141413]"
                      >
                        {roleLabel}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            </div>

          {/* Right Auth Form Card */}
          <div className="rounded-2xl border border-[#e5e5e5] bg-white p-6 md:p-8 surface-float lg:col-span-6">
            {(view === 'signin' || view === 'signup') && (
              <>
                <div className="inline-flex rounded-full border border-[#e5e5e5] bg-[#f7f7f7] p-1">
                  <button
                    type="button"
                    onClick={() => {
                      setView('signin');
                      setError(null);
                      setNotice(null);
                      onNavigatePublic?.('signin');
                    }}
                    className={`rounded-full px-5 py-1.5 text-[13px] font-medium ${
                      view === 'signin' ? 'bg-[#141413] text-white' : 'text-[#5e5d59]'
                    }`}
                  >
                    Sign In
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setView('signup');
                      setError(null);
                      setNotice(null);
                      onNavigatePublic?.('signup');
                    }}
                    className={`rounded-full px-5 py-1.5 text-[13px] font-medium ${
                      view === 'signup' ? 'bg-[#141413] text-white' : 'text-[#5e5d59]'
                    }`}
                  >
                    Create Account
                  </button>
                </div>

                {/* Google Sign-In */}
                <div className="mt-5">
                  {googleClientId ? (
                    <div ref={googleBtnRef} className="flex justify-center" />
                  ) : (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => {
                        setError(null);
                        setShowGoogleModal(true);
                      }}
                      className="pressable flex h-11 w-full items-center justify-center gap-2.5 rounded-full border border-[#e5e5e5] bg-white text-[14px] font-medium text-[#141413] hover:border-[#141413] hover:bg-[#ffffff]"
                    >
                      <GoogleMark />
                      Continue with Google
                    </button>
                  )}

                  <div className="my-5 flex items-center gap-3">
                    <div className="h-px flex-1 bg-[#e5e5e5]" />
                    <span className="text-[12px] text-[#87867f]">or continue with email</span>
                    <div className="h-px flex-1 bg-[#e5e5e5]" />
                  </div>
                </div>
              </>
            )}

            {error && (
              <div className="mb-4 rounded-xl border border-[#c13515]/30 bg-[#fef2f2] px-4 py-2.5 text-[13px] text-[#c13515]">
                {error}
              </div>
            )}

            {notice && (
              <div className="mb-4 flex items-start gap-2 rounded-xl border border-[#1b6b46]/30 bg-[#eef7f2] px-4 py-2.5 text-[13px] text-[#1b6b46]">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
                <span>{notice}</span>
              </div>
            )}

            {/* SIGN IN */}
            {view === 'signin' && (
              <form onSubmit={handleLogin} className="space-y-4">
                <div>
                  <label className="block text-[12px] font-medium text-[#5e5d59]">Work Email</label>
                  <input
                    required
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="name@yourstudio.com"
                    className="mt-1.5 h-11 w-full rounded-lg border border-[#e5e5e5] bg-[#ffffff] px-3.5 text-[14px] outline-none focus:border-2 focus:border-[#141413]"
                  />
                </div>
                <div>
                  <div className="flex items-center justify-between">
                    <label className="block text-[12px] font-medium text-[#5e5d59]">Password</label>
                    <button
                      type="button"
                      onClick={() => {
                        setResetEmail(email);
                        setError(null);
                        setNotice(null);
                        setView('forgot');
                      }}
                      className="text-[12px] font-medium text-[#0066cc] hover:underline"
                    >
                      Forgot password?
                    </button>
                  </div>
                  <div className="relative mt-1.5">
                    <input
                      required
                      type={showPw ? 'text' : 'password'}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Enter your password"
                      className="h-11 w-full rounded-lg border border-[#e5e5e5] bg-[#ffffff] pr-10 pl-3.5 text-[14px] outline-none focus:border-2 focus:border-[#141413]"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPw((v) => !v)}
                      aria-label={showPw ? 'Hide password' : 'Show password'}
                      className="absolute top-1/2 right-3 -translate-y-1/2 text-[#87867f] hover:text-[#141413]"
                    >
                      {showPw ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={busy}
                  className="pressable inline-flex h-11 w-full items-center justify-center gap-2 rounded-full bg-[#ff385c] text-[14px] font-medium text-white hover:bg-[#e00b41]"
                >
                  <Lock className="h-4 w-4" />
                  {busy ? 'Signing in...' : 'Sign In with Email'}
                </button>
              </form>
            )}

            {/* SIGN UP WITH PASSWORD CREATION */}
            {view === 'signup' && (
              <form onSubmit={handleSignup} className="space-y-3.5">
                <div>
                  <label className="block text-[12px] font-medium text-[#5e5d59]">
                    Studio / Client Organization Name
                  </label>
                  <input
                    required
                    value={orgName}
                    onChange={(e) => setOrgName(e.target.value)}
                    placeholder="e.g., Studio Vastu & Timber"
                    className="mt-1 h-10 w-full rounded-lg border border-[#e5e5e5] bg-[#ffffff] px-3 text-[14px] outline-none focus:border-[#141413]"
                  />
                </div>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label className="block text-[12px] font-medium text-[#5e5d59]">Your Name</label>
                    <input
                      required
                      value={adminName}
                      onChange={(e) => setAdminName(e.target.value)}
                      placeholder="Ashish Tripathi"
                      className="mt-1 h-10 w-full rounded-lg border border-[#e5e5e5] bg-[#ffffff] px-3 text-[14px] outline-none focus:border-[#141413]"
                    />
                  </div>
                  <div>
                    <label className="block text-[12px] font-medium text-[#5e5d59]">Work Email</label>
                    <input
                      required
                      type="email"
                      value={signupEmail}
                      onChange={(e) => setSignupEmail(e.target.value)}
                      placeholder="ashish@studio.in"
                      className="mt-1 h-10 w-full rounded-lg border border-[#e5e5e5] bg-[#ffffff] px-3 text-[14px] outline-none focus:border-[#141413]"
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
                      className="mt-1 h-10 w-full rounded-lg border border-[#e5e5e5] bg-[#ffffff] px-3 text-[13px] outline-none"
                    >
                      <option value="single_starter">Single-Client Starter (₹2,999/mo)</option>
                      <option value="multi_studio">Multi-Client Studio (₹8,999/mo)</option>
                      <option value="enterprise_whitelabel">Enterprise Turnkey (₹24,999/mo)</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-[12px] font-medium text-[#5e5d59]">Portal Mode</label>
                    <select
                      value={portalMode}
                      disabled={planId === 'single_starter'}
                      onChange={(e) => setPortalMode(e.target.value as PortalMode)}
                      className="mt-1 h-10 w-full rounded-lg border border-[#e5e5e5] bg-[#ffffff] px-3 text-[13px] outline-none disabled:opacity-60"
                    >
                      <option value="multi_client">Multi-Client Agency</option>
                      <option value="single_client">Single-Client Portal</option>
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label className="block text-[12px] font-medium text-[#5e5d59]">Create Password</label>
                    <input
                      required
                      type={showPw ? 'text' : 'password'}
                      value={signupPassword}
                      onChange={(e) => setSignupPassword(e.target.value)}
                      placeholder="Min 6 characters"
                      className="mt-1 h-10 w-full rounded-lg border border-[#e5e5e5] bg-[#ffffff] px-3 text-[14px] outline-none focus:border-[#141413]"
                    />
                  </div>
                  <div>
                    <label className="block text-[12px] font-medium text-[#5e5d59]">Confirm Password</label>
                    <input
                      required
                      type={showPw ? 'text' : 'password'}
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      placeholder="Re-enter password"
                      className="mt-1 h-10 w-full rounded-lg border border-[#e5e5e5] bg-[#ffffff] px-3 text-[14px] outline-none focus:border-[#141413]"
                    />
                  </div>
                </div>

                {signupPassword && (
                  <div className="space-y-1">
                    <div className="grid grid-cols-3 gap-1.5">
                      {[1, 2, 3].map((step) => (
                        <div
                          key={step}
                          className={`h-1 rounded-full ${
                            pwStrength.score >= step ? pwStrength.color : 'bg-[#f0f0f0]'
                          }`}
                        />
                      ))}
                    </div>
                    <div className="flex items-center justify-between text-[11px] text-[#5e5d59]">
                      <span>Password strength: {pwStrength.label}</span>
                      <button
                        type="button"
                        onClick={() => setShowPw((v) => !v)}
                        className="text-[#0066cc] hover:underline"
                      >
                        {showPw ? 'Hide' : 'Show'}
                      </button>
                    </div>
                  </div>
                )}

                <button
                  type="submit"
                  disabled={busy}
                  className="pressable h-11 w-full rounded-full bg-[#ff385c] text-[14px] font-medium text-white hover:bg-[#e00b41]"
                >
                  {busy ? 'Creating Account...' : 'Create Account & Continue to Payment'}
                </button>
              </form>
            )}

            {/* FORGOT PASSWORD — STEP 1 */}
            {view === 'forgot' && (
              <form onSubmit={handleForgotSubmit} className="space-y-4">
                <button
                  type="button"
                  onClick={() => {
                    setView('signin');
                    setError(null);
                  }}
                  className="inline-flex items-center gap-1.5 text-[13px] font-medium text-[#5e5d59] hover:text-[#141413]"
                >
                  <ArrowLeft className="h-3.5 w-3.5" /> Back to Sign In
                </button>
                <div>
                  <h2 className="text-[22px] font-semibold text-[#141413]">Reset your password</h2>
                  <p className="mt-1 text-[13px] text-[#5e5d59]">
                    Enter your account email and we&apos;ll send a 6-digit verification code.
                  </p>
                </div>
                <div>
                  <label className="block text-[12px] font-medium text-[#5e5d59]">Work Email</label>
                  <input
                    required
                    type="email"
                    value={resetEmail}
                    onChange={(e) => setResetEmail(e.target.value)}
                    placeholder="name@yourstudio.com"
                    className="mt-1.5 h-11 w-full rounded-lg border border-[#e5e5e5] bg-[#ffffff] px-3.5 text-[14px] outline-none focus:border-2 focus:border-[#141413]"
                  />
                </div>
                <button
                  type="submit"
                  disabled={busy}
                  className="pressable inline-flex h-11 w-full items-center justify-center gap-2 rounded-full bg-[#141413] text-[14px] font-medium text-white hover:bg-[#30302e]"
                >
                  <Mail className="h-4 w-4" />
                  {busy ? 'Sending code...' : 'Send Reset Code'}
                </button>
              </form>
            )}

            {/* RESET PASSWORD — STEP 2 */}
            {view === 'reset' && (
              <form onSubmit={handleResetSubmit} className="space-y-4">
                <button
                  type="button"
                  onClick={() => {
                    setView('forgot');
                    setError(null);
                  }}
                  className="inline-flex items-center gap-1.5 text-[13px] font-medium text-[#5e5d59] hover:text-[#141413]"
                >
                  <ArrowLeft className="h-3.5 w-3.5" /> Resend code
                </button>
                <div>
                  <h2 className="text-[22px] font-semibold text-[#141413]">Enter verification code</h2>
                  <p className="mt-1 text-[13px] text-[#5e5d59]">
                    Enter the 6-digit code for <strong>{resetEmail}</strong> and choose a new password.
                  </p>
                </div>
                <div>
                  <label className="block text-[12px] font-medium text-[#5e5d59]">6-Digit Code</label>
                  <input
                    required
                    value={otpCode}
                    onChange={(e) => setOtpCode(e.target.value)}
                    placeholder={previewCode || '123456'}
                    className="font-mono-index mt-1 h-11 w-full rounded-lg border border-[#e5e5e5] bg-[#ffffff] px-3.5 text-[16px] tracking-[0.2em] outline-none focus:border-2 focus:border-[#141413]"
                  />
                </div>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label className="block text-[12px] font-medium text-[#5e5d59]">New Password</label>
                    <input
                      required
                      type="password"
                      value={newPassword}
                      onChange={(e) => setNewPassword(e.target.value)}
                      placeholder="Min 6 characters"
                      className="mt-1 h-10 w-full rounded-lg border border-[#e5e5e5] bg-[#ffffff] px-3 text-[14px] outline-none focus:border-[#141413]"
                    />
                  </div>
                  <div>
                    <label className="block text-[12px] font-medium text-[#5e5d59]">Confirm Password</label>
                    <input
                      required
                      type="password"
                      value={confirmNewPassword}
                      onChange={(e) => setConfirmNewPassword(e.target.value)}
                      placeholder="Re-enter password"
                      className="mt-1 h-10 w-full rounded-lg border border-[#e5e5e5] bg-[#ffffff] px-3 text-[14px] outline-none focus:border-[#141413]"
                    />
                  </div>
                </div>
                {newPassword && (
                  <div className="text-[11px] text-[#5e5d59]">
                    Password strength: <strong>{resetStrength.label}</strong>
                  </div>
                )}
                <button
                  type="submit"
                  disabled={busy}
                  className="pressable inline-flex h-11 w-full items-center justify-center gap-2 rounded-full bg-[#ff385c] text-[14px] font-medium text-white hover:bg-[#e00b41]"
                >
                  <KeyRound className="h-4 w-4" />
                  {busy ? 'Updating Password...' : 'Update Password & Sign In'}
                </button>
              </form>
            )}
          </div>
        </div>
      </div>

      {/* Google Sign-In Account Picker Modal (used when VITE_GOOGLE_CLIENT_ID isn't set) */}
      {showGoogleModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <form
            onSubmit={handleGoogleSubmit}
            className="w-full max-w-md rounded-2xl border border-[#e5e5e5] bg-white p-6 surface-float"
          >
            <div className="flex items-center gap-2.5 border-b border-[#e5e5e5] pb-4">
              <GoogleMark />
              <div>
                <h3 className="text-[17px] font-semibold text-[#141413]">Continue with Google</h3>
                <p className="text-[12px] text-[#5e5d59]">
                  Preview flow (configure <span className="font-mono-index">VITE_GOOGLE_CLIENT_ID</span> for live Google OAuth popup)
                </p>
              </div>
            </div>

            <div className="mt-4 space-y-3.5">
              <div>
                <label className="block text-[12px] font-medium text-[#5e5d59]">Google Email</label>
                <input
                  required
                  type="email"
                  value={googleEmail}
                  onChange={(e) => setGoogleEmail(e.target.value)}
                  placeholder="you@gmail.com"
                  className="mt-1 h-10 w-full rounded-lg border border-[#e5e5e5] bg-[#ffffff] px-3 text-[14px] outline-none focus:border-[#141413]"
                />
              </div>
              <div>
                <label className="block text-[12px] font-medium text-[#5e5d59]">Full Name</label>
                <input
                  required
                  value={googleName}
                  onChange={(e) => setGoogleName(e.target.value)}
                  placeholder="Adarsh Tripathi"
                  className="mt-1 h-10 w-full rounded-lg border border-[#e5e5e5] bg-[#ffffff] px-3 text-[14px] outline-none focus:border-[#141413]"
                />
              </div>
              <div>
                <label className="block text-[12px] font-medium text-[#5e5d59]">
                  Studio / Company Name <span className="text-[#87867f]">(if new account)</span>
                </label>
                <input
                  value={googleOrgName}
                  onChange={(e) => setGoogleOrgName(e.target.value)}
                  placeholder="Atelier Design Studio"
                  className="mt-1 h-10 w-full rounded-lg border border-[#e5e5e5] bg-[#ffffff] px-3 text-[14px] outline-none focus:border-[#141413]"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowGoogleModal(false)}
                  className="rounded-full border border-[#e5e5e5] px-4 py-2 text-[13px] font-medium text-[#5e5d59]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={busy}
                  className="pressable rounded-full bg-[#141413] px-5 py-2 text-[13px] font-medium text-white hover:bg-[#30302e]"
                >
                  {busy ? 'Signing in...' : 'Continue'}
                </button>
              </div>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
