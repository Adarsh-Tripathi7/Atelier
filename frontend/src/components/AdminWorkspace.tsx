import { useState } from 'react';
import { motion } from 'framer-motion';
import {
  ArrowRight,
  Building2,
  Check,
  ClipboardPaste,
  FileSpreadsheet,
  FolderPlus,
  MapPin,
  Sparkles,
  UserPlus,
} from 'lucide-react';
import type { BoqRoute, Project, ProjectBundle, User, UserRole, WorkspaceTab } from '../types';

interface AdminWorkspaceProps {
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
  }) => Promise<void>;
  onLaunchBoqRoute: (route: BoqRoute) => void;
  onNavigate: (tab: WorkspaceTab) => void;
}

const ROLES: UserRole[] = [
  'Admin',
  'Design & Techno-Commercial',
  'Purchase',
  'Vendor',
];

export function AdminWorkspace({
  users,
  projects,
  activeBundle,
  onSelectProject,
  onCreateProject,
  onCreateUser,
  onLaunchBoqRoute,
}: AdminWorkspaceProps) {
  const [projName, setProjName] = useState('');
  const [client, setClient] = useState('');
  const [location, setLocation] = useState('');
  const [areaSqft, setAreaSqft] = useState('3500');
  const [boqRoute, setBoqRoute] = useState<BoqRoute>('excel');
  const [creatingProj, setCreatingProj] = useState(false);

  const [userName, setUserName] = useState('');
  const [userEmail, setUserEmail] = useState('');
  const [userRole, setUserRole] = useState<UserRole>('Design & Techno-Commercial');
  const [userSpecialty, setUserSpecialty] = useState('');
  const [userCompany, setUserCompany] = useState('Atelier Meridian');
  const [creatingUser, setCreatingUser] = useState(false);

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
    setCreatingUser(true);
    try {
      await onCreateUser({
        name: userName,
        email: userEmail,
        role: userRole,
        specialty: userSpecialty,
        company: userCompany || 'Atelier Meridian',
      });
      setUserName('');
      setUserEmail('');
      setUserSpecialty('');
      showToast(`Onboarded ${userName} (${userRole}).`);
    } catch (err) {
      showToast((err as Error).message, 'err');
    } finally {
      setCreatingUser(false);
    }
  };

  const filteredUsers =
    roleFilter === 'ALL' ? users : users.filter((u) => u.role === roleFilter);

  return (
    <div className="space-y-12 pb-16">
      {/* Section Header */}
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-[#e5e5e5] pb-5">
        <div>
          <div className="text-[13px] font-medium text-[#5e5d59]">
            Admin workspace
          </div>
          <h1 className="mt-0.5 text-[30px] font-semibold tracking-[-0.025em] text-[#141413]">
            Team Onboarding, Projects & BOQ Route
          </h1>
          <p className="mt-1 text-[15px] text-[#5e5d59]">
            Add internal estimators, buyers, or vendors; create a project container; and select how the BOQ enters the system.
          </p>
        </div>

        {toast && (
          <motion.div
            initial={{ opacity: 0, y: -6 }}
            animate={{ opacity: 1, y: 0 }}
            className={`inline-flex items-center gap-2 rounded-full px-4 py-1.5 text-[13px] font-medium ${
              toast.type === 'err'
                ? 'border border-[#c13515]/30 bg-[#fef2f2] text-[#c13515]'
                : 'bg-[#141413] text-[#ffffff]'
            }`}
          >
            <Check className={`h-3.5 w-3.5 ${toast.type === 'err' ? 'text-[#c13515]' : 'text-[#34d399]'}`} />
            {toast.msg}
          </motion.div>
        )}
      </div>

      {/* Step 2: Create & Switch Projects + Decision Diamond: BOQ Route */}
      <div className="grid grid-cols-1 gap-8 lg:grid-cols-12">
        <div className="space-y-5 lg:col-span-7">
          <div className="flex items-center justify-between">
            <h2 className="text-[19px] font-semibold text-[#141413]">
              Projects <span className="font-mono-index ml-1 text-[12px] font-normal text-[#87867f]">({projects.length})</span>
            </h2>
            <span className="text-[13px] text-[#5e5d59]">Holds BOQ, RFQs, quotes & selection</span>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            {projects.map((p) => {
              const isActive = activeBundle?.project.id === p.id;
              return (
                <button
                  key={p.id}
                  onClick={() => onSelectProject(p.id)}
                  className={`pressable rounded-2xl border p-5 text-left transition-all ${
                    isActive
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

          {/* Decision Diamond: BOQ Route Selector */}
          <div className="rounded-2xl border border-[#e5e5e5] bg-[#f7f7f7] p-6">
            <div className="flex items-center gap-2">
              <span className="inline-block h-2.5 w-2.5 rotate-45 rounded-[2px] border border-[#a15c07] bg-[#fde68a]" />
              <span className="text-[12px] font-semibold text-[#7c4606]">
                Decision · BOQ route
              </span>
            </div>
            <h3 className="mt-2 text-[17px] font-semibold text-[#141413]">
              Launch BOQ intake for {activeBundle?.project.name || 'active project'}
            </h3>
            <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
              {[
                {
                  route: 'copy_paste' as BoqRoute,
                  icon: ClipboardPaste,
                  title: 'Copy-paste a package',
                  desc: 'Fast-track lines straight to RFQ',
                },
                {
                  route: 'excel' as BoqRoute,
                  icon: FileSpreadsheet,
                  title: 'Upload Excel BOQ',
                  desc: 'Template upload + row validation',
                },
                {
                  route: 'ai_upload' as BoqRoute,
                  icon: Sparkles,
                  title: 'Create BOQ with AI upload',
                  desc: 'AI reads file & drafts lines',
                },
              ].map((item) => {
                const Icon = item.icon;
                return (
                  <button
                    key={item.route}
                    onClick={() => onLaunchBoqRoute(item.route)}
                    className="pressable group flex flex-col justify-between rounded-xl border border-[#e5e5e5] bg-white p-4 text-left hover:border-[#141413]"
                  >
                    <div>
                      <Icon className="h-4 w-4 text-[#30302e]" />
                      <div className="mt-2.5 text-[14px] font-semibold text-[#141413]">
                        {item.title}
                      </div>
                      <div className="mt-1 text-[12px] text-[#5e5d59]">{item.desc}</div>
                    </div>
                    <div className="mt-3 inline-flex items-center gap-1 text-[12px] font-medium text-[#0066cc]">
                      Open route <ArrowRight className="h-3 w-3 transition-transform group-hover:translate-x-0.5" />
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* Create New Project Form */}
        <form
          onSubmit={handleProjectSubmit}
          className="h-fit rounded-2xl border border-[#e5e5e5] bg-white p-6 lg:col-span-5"
        >
          <div className="flex items-center gap-2 text-[17px] font-semibold text-[#141413]">
            <FolderPlus className="h-4 w-4 text-[#ff385c]" />
            Create project
          </div>
          <p className="mt-1 text-[13px] text-[#5e5d59]">
            Initialize a new interior fit-out project workspace.
          </p>

          <div className="mt-5 space-y-4">
            <div>
              <label className="block text-[12px] font-medium text-[#5e5d59]">Project name</label>
              <input
                required
                value={projName}
                onChange={(e) => setProjName(e.target.value)}
                placeholder="e.g., Verve Executive Lounge — BKC"
                className="mt-1.5 h-11 w-full rounded-lg border border-[#e5e5e5] bg-[#ffffff] px-3.5 text-[14px] text-[#141413] outline-none focus:border-2 focus:border-[#141413] focus:bg-white"
              />
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="block text-[12px] font-medium text-[#5e5d59]">Client</label>
                <input
                  required
                  value={client}
                  onChange={(e) => setClient(e.target.value)}
                  placeholder="Verve Hospitality"
                  className="mt-1.5 h-11 w-full rounded-lg border border-[#e5e5e5] bg-[#ffffff] px-3.5 text-[14px] text-[#141413] outline-none focus:border-2 focus:border-[#141413] focus:bg-white"
                />
              </div>
              <div>
                <label className="block text-[12px] font-medium text-[#5e5d59]">Area (sq.ft)</label>
                <input
                  type="number"
                  value={areaSqft}
                  onChange={(e) => setAreaSqft(e.target.value)}
                  className="mt-1.5 h-11 w-full rounded-lg border border-[#e5e5e5] bg-[#ffffff] px-3.5 text-[14px] text-[#141413] outline-none focus:border-2 focus:border-[#141413] focus:bg-white"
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
                  className="mt-1.5 h-11 w-full rounded-lg border border-[#e5e5e5] bg-[#ffffff] px-3.5 text-[14px] text-[#141413] outline-none focus:border-2 focus:border-[#141413] focus:bg-white"
                />
              </div>
              <div>
                <label className="block text-[12px] font-medium text-[#5e5d59]">Preferred BOQ route</label>
                <select
                  value={boqRoute}
                  onChange={(e) => setBoqRoute(e.target.value as BoqRoute)}
                  className="mt-1.5 h-11 w-full rounded-lg border border-[#e5e5e5] bg-[#ffffff] px-3 text-[14px] text-[#141413] outline-none focus:border-2 focus:border-[#141413] focus:bg-white"
                >
                  <option value="excel">Upload Excel BOQ</option>
                  <option value="ai_upload">Create BOQ with AI upload</option>
                  <option value="copy_paste">Copy-paste a package</option>
                </select>
              </div>
            </div>

            <button
              type="submit"
              disabled={creatingProj}
              className="pressable h-11 w-full rounded-lg bg-[#141413] text-[14px] font-medium text-[#ffffff] hover:bg-[#30302e] disabled:opacity-50"
            >
              {creatingProj ? 'Creating project...' : 'Create Project Workspace'}
            </button>
          </div>
        </form>
      </div>

      {/* Step 1: Onboard Team Members & Vendors */}
      <div className="grid grid-cols-1 gap-8 border-t border-[#e5e5e5] pt-10 lg:grid-cols-12">
        <div className="lg:col-span-8">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-[19px] font-semibold text-[#141413]">
                Team & Vendor Directory
              </h2>
              <p className="text-[13px] text-[#5e5d59]">
                Users onboarded across all four workflow roles.
              </p>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {['ALL', ...ROLES].map((r) => (
                <button
                  key={r}
                  onClick={() => setRoleFilter(r)}
                  className={`pressable rounded-full border px-3 py-1 text-[12px] font-medium ${
                    roleFilter === r
                      ? 'border-[#141413] bg-[#141413] text-[#ffffff]'
                      : 'border-[#e5e5e5] bg-[#f7f7f7] text-[#5e5d59] hover:bg-[#f0f0f0]'
                  }`}
                >
                  {r === 'ALL' ? 'All' : r}
                </button>
              ))}
            </div>
          </div>

          <div className="overflow-hidden rounded-2xl border border-[#e5e5e5] bg-white">
            {filteredUsers.map((u, idx) => (
              <div
                key={u.id}
                className={`flex flex-wrap items-center justify-between gap-4 px-5 py-3.5 ${
                  idx !== 0 ? 'border-t border-[#e5e5e5]' : ''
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
                <span
                  className={`rounded-full px-2.5 py-0.5 text-[11px] font-medium ${
                    u.role === 'Vendor'
                      ? 'bg-[#f0f6fc] text-[#0066cc]'
                      : 'bg-[#f7f7f7] text-[#30302e]'
                  }`}
                >
                  {u.role}
                </span>
              </div>
            ))}
          </div>
        </div>

        <form
          onSubmit={handleUserSubmit}
          className="h-fit rounded-2xl border border-[#e5e5e5] bg-[#f7f7f7] p-6 lg:col-span-4"
        >
          <div className="flex items-center gap-2 text-[17px] font-semibold text-[#141413]">
            <UserPlus className="h-4 w-4 text-[#141413]" />
            Onboard team member
          </div>
          <p className="mt-1 text-[13px] text-[#5e5d59]">
            Add a team member or external vendor with role permissions.
          </p>

          <div className="mt-5 space-y-3.5">
            <div>
              <label className="block text-[12px] font-medium text-[#5e5d59]">Full name / Studio</label>
              <input
                required
                value={userName}
                onChange={(e) => setUserName(e.target.value)}
                placeholder="e.g., Kabir Malhotra"
                className="mt-1 h-10 w-full rounded-lg border border-[#e5e5e5] bg-white px-3 text-[14px] outline-none focus:border-2 focus:border-[#141413]"
              />
            </div>
            <div>
              <label className="block text-[12px] font-medium text-[#5e5d59]">Email</label>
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
            <div>
              <label className="block text-[12px] font-medium text-[#5e5d59]">
                Trade / Specialty
              </label>
              <input
                value={userSpecialty}
                onChange={(e) => setUserSpecialty(e.target.value)}
                placeholder="e.g., Custom Millwork / QS"
                className="mt-1 h-10 w-full rounded-lg border border-[#e5e5e5] bg-white px-3 text-[14px] outline-none focus:border-2 focus:border-[#141413]"
              />
            </div>
            <div>
              <label className="block text-[12px] font-medium text-[#5e5d59]">Company</label>
              <input
                value={userCompany}
                onChange={(e) => setUserCompany(e.target.value)}
                className="mt-1 h-10 w-full rounded-lg border border-[#e5e5e5] bg-white px-3 text-[14px] outline-none focus:border-2 focus:border-[#141413]"
              />
            </div>

            <button
              type="submit"
              disabled={creatingUser}
              className="pressable mt-1 h-10 w-full rounded-lg bg-[#ff385c] text-[14px] font-medium text-white hover:bg-[#e00b41] disabled:opacity-50"
            >
              {creatingUser ? 'Adding...' : 'Add User & Role'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
