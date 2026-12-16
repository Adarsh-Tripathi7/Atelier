import { useState } from 'react';
import { motion } from 'framer-motion';
import {
  ArrowRight,
  Building2,
  Check,
  ClipboardPaste,
  Copy,
  Eye,
  EyeOff,
  FileSpreadsheet,
  FolderPlus,
  KeyRound,
  MapPin,
  Plus,
  RefreshCw,
  Sparkles,
  UserPlus,
  X,
} from 'lucide-react';
import type { BoqRoute, Project, ProjectBundle, User, UserRole, WorkspaceTab } from '../types';
import { createMemberInviteUrl } from '../api';

interface AdminWorkspaceProps {
  orgId?: string;
  orgName?: string;
  users: User[];
  projects: Project[];
  activeBundle: ProjectBundle | null;
  onSelectProject: (projectId: string) => Promise<void>;
  onCreateProject: (payload: {
    name: string;
    client: string;
    location: string;
    area_sqft: number;
    boq_route: string;
    created_by: string;
  }) => Promise<void>;
  onCreateUser: (payload: {
    name: string;
    email: string;
    role: string;
    specialty: string;
    company: string;
    password?: string;
  }) => Promise<void>;
  onUpdateUserPassword?: (userId: string, password: string) => Promise<void>;
  onLaunchBoqRoute: (route: BoqRoute) => void;
  onNavigate: (tab: WorkspaceTab) => void;
}

const ROLES: UserRole[] = [
  'Admin',
  'Design & Techno-Commercial',
  'Purchase',
  'Vendor',
  'Client',
];

function generateMemberPassword(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789!@#$';
  let out = '';
  for (let i = 0; i < 10; i++) {
    out += chars[Math.floor(Math.random() * chars.length)];
  }
  return out;
}

export function AdminWorkspace({
  orgId,
  orgName,
  users,
  projects,
  activeBundle,
  onSelectProject,
  onCreateProject,
  onCreateUser,
  onUpdateUserPassword,
  onLaunchBoqRoute,
}: AdminWorkspaceProps) {
  const [showProjectModal, setShowProjectModal] = useState(false);
  const [projName, setProjName] = useState('');
  const [client, setClient] = useState('');
  const [location, setLocation] = useState('');
  const [areaSqft, setAreaSqft] = useState('3500');
  const [boqRoute, setBoqRoute] = useState<BoqRoute>('excel');
  const [creatingProj, setCreatingProj] = useState(false);

  const [showUserModal, setShowUserModal] = useState(false);
  const [userName, setUserName] = useState('');
  const [userEmail, setUserEmail] = useState('');
  const [userPassword, setUserPassword] = useState('');
  const [showUserPw, setShowUserPw] = useState(false);
  const [userRole, setUserRole] = useState<UserRole>('Design & Techno-Commercial');
  const [userSpecialty, setUserSpecialty] = useState('');
  const [userCompany, setUserCompany] = useState(orgName || 'Atelier Studio');
  const [creatingUser, setCreatingUser] = useState(false);

  const [createdCreds, setCreatedCreds] = useState<{
    name: string;
    email: string;
    password: string;
    role: string;
  } | null>(null);
  const [pwEditUser, setPwEditUser] = useState<User | null>(null);
  const [newMemberPw, setNewMemberPw] = useState('');
  const [savingMemberPw, setSavingMemberPw] = useState(false);

  const [roleFilter, setRoleFilter] = useState<string>('ALL');
  const [toast, setToast] = useState<{ type: 'ok' | 'err'; msg: string } | null>(null);

  const showToast = (msg: string, type: 'ok' | 'err' = 'ok') => {
    setToast({ type, msg });
    setTimeout(() => setToast(null), 4000);
  };

  const handleProjectSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!projName.trim() || !client.trim()) return;
    setCreatingProj(true);
    try {
      await onCreateProject({
        name: projName,
        client,
        location: location || 'Bengaluru, KA',
        area_sqft: Number(areaSqft) || 2500,
        boq_route: boqRoute,
        created_by: users.find((u) => u.role === 'Admin')?.id || 'u-admin-1',
      });
      setProjName('');
      setClient('');
      setLocation('');
      setShowProjectModal(false);
      showToast('Project created and set active.');
    } catch (err) {
      showToast((err as Error).message, 'err');
    } finally {
      setCreatingProj(false);
    }
  };

  const handleUserSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!userName.trim() || !userEmail.trim()) return;
    if (userRole !== 'Vendor' && userPassword.trim().length < 6) {
      showToast('Set a login password (minimum 6 characters) for team members.', 'err');
      return;
    }
    setCreatingUser(true);
    try {
      const assignedPassword = userPassword.trim();
      await onCreateUser({
        name: userName,
        email: userEmail,
        role: userRole,
        specialty: userSpecialty,
        company: userCompany || orgName || 'Studio',
        password: userRole !== 'Vendor' ? assignedPassword : '',
      });
      if (userRole !== 'Vendor') {
        setCreatedCreds({
          name: userName.trim(),
          email: userEmail.trim().toLowerCase(),
          password: assignedPassword,
          role: userRole,
        });
      }
      setUserName('');
      setUserEmail('');
      setUserPassword('');
      setUserSpecialty('');
      setShowUserModal(false);
      showToast(`Added ${userName} (${userRole}).`);
    } catch (err) {
      showToast((err as Error).message, 'err');
    } finally {
      setCreatingUser(false);
    }
  };

  const handleSaveMemberPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pwEditUser || !onUpdateUserPassword) return;
    if (newMemberPw.trim().length < 6) {
      showToast('Password must be at least 6 characters.', 'err');
      return;
    }
    setSavingMemberPw(true);
    try {
      await onUpdateUserPassword(pwEditUser.id, newMemberPw.trim());
      setCreatedCreds({
        name: pwEditUser.name,
        email: pwEditUser.email,
        password: newMemberPw.trim(),
        role: pwEditUser.role,
      });
      setPwEditUser(null);
      setNewMemberPw('');
      showToast(`Updated login password for ${pwEditUser.name}.`);
    } catch (err) {
      showToast((err as Error).message, 'err');
    } finally {
      setSavingMemberPw(false);
    }
  };

  const filteredUsers =
    roleFilter === 'ALL' ? users : users.filter((u) => u.role === roleFilter);

  return (
    <div className="space-y-12 pb-16">
      {/* Clean Header */}
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-[#e5e5e5] pb-5">
        <div>
          <div className="text-[13px] font-medium text-[#5e5d59]">
            Workspace Administration
          </div>
          <h1 className="mt-0.5 text-[30px] font-semibold tracking-[-0.025em] text-[#141413]">
            Projects, Team & Vendors
          </h1>
          <p className="mt-1 text-[15px] text-[#5e5d59]">
            Switch active client projects, add team members or trade vendors, and start BOQ intake.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {toast && (
            <motion.div
              initial={{ opacity: 0, y: -6 }}
              animate={{ opacity: 1, y: 0 }}
              className={`inline-flex items-center gap-2 rounded-full px-4 py-1.5 text-[13px] font-medium ${toast.type === 'err'
                  ? 'border border-[#c13515]/30 bg-[#fef2f2] text-[#c13515]'
                  : 'bg-[#141413] text-[#ffffff]'
                }`}
            >
              <Check className={`h-3.5 w-3.5 ${toast.type === 'err' ? 'text-[#c13515]' : 'text-[#34d399]'}`} />
              {toast.msg}
            </motion.div>
          )}
          <button
            type="button"
            onClick={() => {
              setUserCompany(orgName || 'Atelier Studio');
              setUserPassword(generateMemberPassword());
              setShowUserPw(true);
              setShowUserModal(true);
            }}
            className="pressable inline-flex h-10 items-center gap-1.5 rounded-full border border-[#e5e5e5] bg-white px-4 text-[13.5px] font-medium text-[#141413] hover:border-[#141413]"
          >
            <UserPlus className="h-4 w-4" />
            Add Member / Vendor
          </button>
          <button
            type="button"
            onClick={() => setShowProjectModal(true)}
            className="pressable inline-flex h-10 items-center gap-1.5 rounded-full bg-[#ff385c] px-5 text-[13.5px] font-medium text-white hover:bg-[#e00b41]"
          >
            <Plus className="h-4 w-4" />
            New Project
          </button>
        </div>
      </div>

      {/* Section 1: Client Projects Grid */}
      <section className="space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-[19px] font-semibold text-[#141413]">
            Projects{' '}
            <span className="font-mono-index ml-1 text-[12px] font-normal text-[#87867f]">
              ({projects.length})
            </span>
          </h2>
          <span className="text-[13px] text-[#5e5d59]">Select a project to work on its BOQ & RFQs</span>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {projects.map((p) => {
            const isActive = activeBundle?.project.id === p.id;
            return (
              <button
                key={p.id}
                type="button"
                onClick={() => void onSelectProject(p.id)}
                className={`pressable rounded-2xl border p-5 text-left transition-all ${isActive
                    ? 'border-[#141413] bg-white surface-float'
                    : 'border-[#e5e5e5] bg-[#f7f7f7] hover:border-[#c2c0b6] hover:bg-white'
                  }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <span className="rounded-full bg-[#f0f0f0] px-2.5 py-0.5 text-[11px] font-medium text-[#30302e]">
                    {p.status}
                  </span>
                  {isActive && (
                    <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#ff385c]">
                      <span className="h-1.5 w-1.5 rounded-full bg-[#ff385c]" />
                      Active
                    </span>
                  )}
                </div>
                <h3 className="mt-3 text-[16px] font-semibold leading-snug text-[#141413]">
                  {p.name}
                </h3>
                <div className="mt-2 space-y-1 text-[13px] text-[#5e5d59]">
                  <div className="flex items-center gap-1.5">
                    <Building2 className="h-3.5 w-3.5 text-[#87867f]" />
                    {p.client}
                  </div>
                  <div className="flex items-center gap-1.5">
                    <MapPin className="h-3.5 w-3.5 text-[#87867f]" />
                    {p.location} · {p.area_sqft.toLocaleString('en-IN')} sq.ft
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      </section>

      {/* Section 2: Quick BOQ Intake Launcher */}
      <section className="rounded-2xl border border-[#e5e5e5] bg-[#f7f7f7] p-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <div className="text-[12px] font-medium text-[#5e5d59]">
              BOQ Intake Route
            </div>
            <h3 className="mt-0.5 text-[18px] font-semibold text-[#141413]">
              Add items to {activeBundle?.project.name || 'active project'}
            </h3>
          </div>
          <span className="text-[12.5px] text-[#5e5d59]">Choose the format that fits your scope</span>
        </div>
        <div className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-3">
          {[
            {
              route: 'copy_paste' as BoqRoute,
              icon: ClipboardPaste,
              title: 'Quick Paste List',
              desc: 'Paste line items directly for a single trade package and send immediately.',
            },
            {
              route: 'excel' as BoqRoute,
              icon: FileSpreadsheet,
              title: 'Excel Template Upload',
              desc: 'Upload your .xlsx BOQ sheet with automatic row error checking and grouping.',
            },
            {
              route: 'ai_upload' as BoqRoute,
              icon: Sparkles,
              title: 'Extract from Brief / CSV',
              desc: 'Turn unstructured room notes or text schedules into structured BOQ rows.',
            },
          ].map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.route}
                type="button"
                onClick={() => onLaunchBoqRoute(item.route)}
                className="pressable group flex flex-col justify-between rounded-xl border border-[#e5e5e5] bg-white p-4 text-left hover:border-[#141413]"
              >
                <div>
                  <Icon className="h-4 w-4 text-[#30302e]" />
                  <div className="mt-2.5 text-[14.5px] font-semibold text-[#141413]">
                    {item.title}
                  </div>
                  <div className="mt-1 text-[12.5px] text-[#5e5d59]">{item.desc}</div>
                </div>
                <div className="mt-3 inline-flex items-center gap-1 text-[12.5px] font-medium text-[#0066cc]">
                  Open <ArrowRight className="h-3 w-3 transition-transform group-hover:translate-x-0.5" />
                </div>
              </button>
            );
          })}
        </div>
      </section>

      {/* Section 3: Team & Vendor Directory */}
      <section className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-[19px] font-semibold text-[#141413]">
              Team & Vendor Directory
            </h2>
            <p className="text-[13px] text-[#5e5d59]">
              Studio members and approved trade vendors invited to RFQs.
            </p>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {['ALL', ...ROLES].map((r) => (
              <button
                key={r}
                type="button"
                onClick={() => setRoleFilter(r)}
                className={`pressable rounded-full border px-3 py-1 text-[12px] font-medium ${roleFilter === r
                    ? 'border-[#141413] bg-[#141413] text-[#ffffff]'
                    : 'border-[#e5e5e5] bg-[#f7f7f7] text-[#5e5d59] hover:bg-[#f0f0f0]'
                  }`}
              >
                {r === 'ALL' ? 'All' : r}
              </button>
            ))}
          </div>
        </div>

        {createdCreds && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#1b6b46]/30 bg-[#eef7f2] px-5 py-3.5 text-[13px]">
            <div>
              <div className="font-semibold text-[#1b6b46]">
                Team Login Ready for {createdCreds.name} ({createdCreds.role})
              </div>
              <div className="mt-0.5 font-mono text-[12px] text-[#141413]">
                Email: {createdCreds.email} · Password: {createdCreds.password}
              </div>
              <div className="mt-0.5 text-[11.5px] text-[#5e5d59]">
                Click Copy Login to include their one-click Invite Link so they can log in from any browser.
              </div>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={async () => {
                  const loginUrl = await createMemberInviteUrl(
                    createdCreds.email,
                    createdCreds.password,
                    orgId,
                  );
                  await navigator.clipboard?.writeText(
                    `Atelier RFQ Login (${createdCreds.role})\nInvite Link: ${loginUrl}\nEmail: ${createdCreds.email}\nPassword: ${createdCreds.password}`,
                  );
                  showToast('Login link & credentials copied to clipboard.');
                }}
                className="pressable inline-flex items-center gap-1.5 rounded-full bg-[#1b6b46] px-3.5 py-1.5 text-[12px] font-medium text-white"
              >
                <Copy className="h-3.5 w-3.5" />
                Copy Login Link
              </button>
              <button
                type="button"
                onClick={() => setCreatedCreds(null)}
                className="rounded-full p-1 text-[#5e5d59] hover:text-[#141413]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>
        )}

        <div className="overflow-hidden rounded-2xl border border-[#e5e5e5] bg-white">
          {filteredUsers.map((u, idx) => (
            <div
              key={u.id}
              className={`flex flex-wrap items-center justify-between gap-4 px-5 py-3.5 ${idx !== 0 ? 'border-t border-[#e5e5e5]' : ''
                }`}
            >
              <div className="flex items-center gap-3.5">
                <div className="flex h-9 w-9 items-center justify-center rounded-full bg-[#f0f0f0] text-[12px] font-semibold text-[#141413]">
                  {u.avatar_initials}
                </div>
                <div>
                  <div className="text-[14px] font-semibold text-[#141413]">{u.name}</div>
                  <div className="text-[12px] text-[#5e5d59]">
                    {u.email} · {u.specialty || u.company}
                  </div>
                </div>
              </div>
              <div className="flex items-center gap-2">
                {u.role !== 'Vendor' && onUpdateUserPassword && (
                  <button
                    type="button"
                    onClick={() => {
                      setPwEditUser(u);
                      setNewMemberPw(generateMemberPassword());
                    }}
                    className="pressable inline-flex items-center gap-1 rounded-full border border-[#e5e5e5] bg-[#f7f7f7] px-3 py-1 text-[11.5px] font-medium text-[#30302e] hover:bg-[#f0f0f0]"
                  >
                    <KeyRound className="h-3 w-3" />
                    Set Password
                  </button>
                )}
                <span
                  className={`rounded-full px-2.5 py-0.5 text-[11px] font-medium ${u.role === 'Vendor'
                      ? 'bg-[#f0f6fc] text-[#0066cc]'
                      : 'bg-[#f7f7f7] text-[#30302e]'
                    }`}
                >
                  {u.role}
                </span>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Modal: New Project */}
      {showProjectModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <form
            onSubmit={handleProjectSubmit}
            className="w-full max-w-lg rounded-2xl border border-[#e5e5e5] bg-white p-6 md:p-7 surface-float"
          >
            <div className="flex items-start justify-between border-b border-[#e5e5e5] pb-4">
              <div>
                <div className="flex items-center gap-2 text-[18px] font-semibold text-[#141413]">
                  <FolderPlus className="h-4 w-4 text-[#ff385c]" />
                  New Project
                </div>
                <p className="mt-0.5 text-[13px] text-[#5e5d59]">
                  Create a dedicated project workspace for BOQs, RFQs, and vendor awards.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowProjectModal(false)}
                className="rounded-full p-1.5 text-[#5e5d59] hover:bg-[#f0f0f0]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-5 space-y-4">
              <div>
                <label className="block text-[12px] font-medium text-[#5e5d59]">Project Name</label>
                <input
                  required
                  value={projName}
                  onChange={(e) => setProjName(e.target.value)}
                  placeholder="e.g., Verve Executive Lounge — BKC"
                  className="mt-1.5 h-10 w-full rounded-lg border border-[#e5e5e5] bg-[#ffffff] px-3.5 text-[14px] text-[#141413] outline-none focus:border-2 focus:border-[#141413]"
                />
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="block text-[12px] font-medium text-[#5e5d59]">Client Name</label>
                  <input
                    required
                    value={client}
                    onChange={(e) => setClient(e.target.value)}
                    placeholder="Verve Hospitality"
                    className="mt-1.5 h-10 w-full rounded-lg border border-[#e5e5e5] bg-[#ffffff] px-3.5 text-[14px] text-[#141413] outline-none focus:border-2 focus:border-[#141413]"
                  />
                </div>
                <div>
                  <label className="block text-[12px] font-medium text-[#5e5d59]">Area (sq.ft)</label>
                  <input
                    type="number"
                    value={areaSqft}
                    onChange={(e) => setAreaSqft(e.target.value)}
                    className="mt-1.5 h-10 w-full rounded-lg border border-[#e5e5e5] bg-[#ffffff] px-3.5 text-[14px] text-[#141413] outline-none focus:border-2 focus:border-[#141413]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="block text-[12px] font-medium text-[#5e5d59]">Location</label>
                  <input
                    value={location}
                    onChange={(e) => setLocation(e.target.value)}
                    placeholder="Mumbai, MH"
                    className="mt-1.5 h-10 w-full rounded-lg border border-[#e5e5e5] bg-[#ffffff] px-3.5 text-[14px] text-[#141413] outline-none focus:border-2 focus:border-[#141413]"
                  />
                </div>
                <div>
                  <label className="block text-[12px] font-medium text-[#5e5d59]">Default BOQ Method</label>
                  <select
                    value={boqRoute}
                    onChange={(e) => setBoqRoute(e.target.value as BoqRoute)}
                    className="mt-1.5 h-10 w-full rounded-lg border border-[#e5e5e5] bg-[#ffffff] px-3 text-[14px] text-[#141413] outline-none focus:border-2 focus:border-[#141413]"
                  >
                    <option value="excel">Excel Template Upload</option>
                    <option value="ai_upload">Extract from Brief / CSV</option>
                    <option value="copy_paste">Quick Paste List</option>
                  </select>
                </div>
              </div>

              <div className="flex justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => setShowProjectModal(false)}
                  className="rounded-full border border-[#e5e5e5] px-4 py-2 text-[13px] font-medium text-[#5e5d59]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={creatingProj}
                  className="pressable rounded-full bg-[#ff385c] px-5 py-2 text-[13.5px] font-medium text-white hover:bg-[#e00b41] disabled:opacity-50"
                >
                  {creatingProj ? 'Creating...' : 'Create Project'}
                </button>
              </div>
            </div>
          </form>
        </div>
      )}

      {/* Modal: Add Team Member / Vendor */}
      {showUserModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <form
            onSubmit={handleUserSubmit}
            className="w-full max-w-md rounded-2xl border border-[#e5e5e5] bg-white p-6 surface-float"
          >
            <div className="flex items-start justify-between border-b border-[#e5e5e5] pb-4">
              <div>
                <div className="flex items-center gap-2 text-[18px] font-semibold text-[#141413]">
                  <UserPlus className="h-4 w-4 text-[#141413]" />
                  Add Team Member or Vendor
                </div>
                <p className="mt-0.5 text-[13px] text-[#5e5d59]">
                  {userRole === 'Vendor'
                    ? 'Vendors quote via one-click RFQ links or returned Excel files.'
                    : 'Create an individual login email and password for this team member.'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowUserModal(false)}
                className="rounded-full p-1.5 text-[#5e5d59] hover:bg-[#f0f0f0]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-5 space-y-3.5">
              <div>
                <label className="block text-[12px] font-medium text-[#5e5d59]">Full Name / Vendor Name</label>
                <input
                  required
                  value={userName}
                  onChange={(e) => setUserName(e.target.value)}
                  placeholder="e.g., Kabir Malhotra"
                  className="mt-1 h-10 w-full rounded-lg border border-[#e5e5e5] bg-white px-3 text-[14px] outline-none focus:border-2 focus:border-[#141413]"
                />
              </div>
              <div>
                <label className="block text-[12px] font-medium text-[#5e5d59]">Email Address</label>
                <input
                  required
                  type="email"
                  value={userEmail}
                  onChange={(e) => setUserEmail(e.target.value)}
                  placeholder="kabir@studio.in"
                  className="mt-1 h-10 w-full rounded-lg border border-[#e5e5e5] bg-white px-3 text-[14px] outline-none focus:border-2 focus:border-[#141413]"
                />
              </div>
              <div>
                <label className="block text-[12px] font-medium text-[#5e5d59]">Role</label>
                <select
                  value={userRole}
                  onChange={(e) => setUserRole(e.target.value as UserRole)}
                  className="mt-1 h-10 w-full rounded-lg border border-[#e5e5e5] bg-white px-3 text-[14px] outline-none focus:border-2 focus:border-[#141413]"
                >
                  {ROLES.map((r) => (
                    <option key={r} value={r}>
                      {r}
                    </option>
                  ))}
                </select>
              </div>
              {userRole !== 'Vendor' && (
                <div>
                  <div className="flex items-center justify-between">
                    <label className="block text-[12px] font-medium text-[#5e5d59]">
                      Login Password (min 6 chars)
                    </label>
                    <button
                      type="button"
                      onClick={() => {
                        setUserPassword(generateMemberPassword());
                        setShowUserPw(true);
                      }}
                      className="inline-flex items-center gap-1 text-[11.5px] font-medium text-[#0066cc] hover:underline"
                    >
                      <RefreshCw className="h-3 w-3" />
                      Generate
                    </button>
                  </div>
                  <div className="relative mt-1">
                    <input
                      required
                      minLength={6}
                      type={showUserPw ? 'text' : 'password'}
                      value={userPassword}
                      onChange={(e) => setUserPassword(e.target.value)}
                      placeholder="Set member's login password"
                      className="h-10 w-full rounded-lg border border-[#e5e5e5] bg-white pr-10 pl-3 text-[14px] outline-none focus:border-2 focus:border-[#141413]"
                    />
                    <button
                      type="button"
                      onClick={() => setShowUserPw((v) => !v)}
                      aria-label={showUserPw ? 'Hide password' : 'Show password'}
                      className="absolute top-1/2 right-3 -translate-y-1/2 text-[#87867f] hover:text-[#141413]"
                    >
                      {showUserPw ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </div>
                </div>
              )}
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="block text-[12px] font-medium text-[#5e5d59]">
                    Trade / Specialty
                  </label>
                  <input
                    value={userSpecialty}
                    onChange={(e) => setUserSpecialty(e.target.value)}
                    placeholder="Millwork / QS"
                    className="mt-1 h-10 w-full rounded-lg border border-[#e5e5e5] bg-white px-3 text-[13.5px] outline-none focus:border-2 focus:border-[#141413]"
                  />
                </div>
                <div>
                  <label className="block text-[12px] font-medium text-[#5e5d59]">Company</label>
                  <input
                    value={userCompany}
                    onChange={(e) => setUserCompany(e.target.value)}
                    className="mt-1 h-10 w-full rounded-lg border border-[#e5e5e5] bg-white px-3 text-[13.5px] outline-none focus:border-2 focus:border-[#141413]"
                  />
                </div>
              </div>

              <div className="flex justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => setShowUserModal(false)}
                  className="rounded-full border border-[#e5e5e5] px-4 py-2 text-[13px] font-medium text-[#5e5d59]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={creatingUser}
                  className="pressable rounded-full bg-[#141413] px-5 py-2 text-[13.5px] font-medium text-white hover:bg-[#30302e] disabled:opacity-50"
                >
                  {creatingUser ? 'Adding...' : 'Save Profile'}
                </button>
              </div>
            </div>
          </form>
        </div>
      )}

      {/* Modal: Update Team Member Password */}
      {pwEditUser && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <form
            onSubmit={handleSaveMemberPassword}
            className="w-full max-w-md rounded-2xl border border-[#e5e5e5] bg-white p-6 surface-float"
          >
            <div className="flex items-start justify-between border-b border-[#e5e5e5] pb-4">
              <div>
                <div className="flex items-center gap-2 text-[17px] font-semibold text-[#141413]">
                  <KeyRound className="h-4 w-4 text-[#141413]" />
                  Set Password for {pwEditUser.name}
                </div>
                <p className="mt-0.5 text-[12.5px] text-[#5e5d59]">{pwEditUser.email}</p>
              </div>
              <button
                type="button"
                onClick={() => setPwEditUser(null)}
                className="rounded-full p-1.5 text-[#5e5d59] hover:bg-[#f0f0f0]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="mt-4 space-y-4">
              <div>
                <div className="flex items-center justify-between">
                  <label className="block text-[12px] font-medium text-[#5e5d59]">
                    New Login Password (min 6 chars)
                  </label>
                  <button
                    type="button"
                    onClick={() => setNewMemberPw(generateMemberPassword())}
                    className="inline-flex items-center gap-1 text-[11.5px] font-medium text-[#0066cc] hover:underline"
                  >
                    <RefreshCw className="h-3 w-3" />
                    Generate
                  </button>
                </div>
                <input
                  required
                  minLength={6}
                  value={newMemberPw}
                  onChange={(e) => setNewMemberPw(e.target.value)}
                  className="mt-1 h-10 w-full rounded-lg border border-[#e5e5e5] bg-white px-3 font-mono text-[14px] outline-none focus:border-2 focus:border-[#141413]"
                />
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setPwEditUser(null)}
                  className="rounded-full border border-[#e5e5e5] px-4 py-2 text-[13px] font-medium text-[#5e5d59]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingMemberPw}
                  className="pressable rounded-full bg-[#141413] px-5 py-2 text-[13px] font-medium text-white hover:bg-[#30302e]"
                >
                  {savingMemberPw ? 'Updating...' : 'Save Password'}
                </button>
              </div>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
