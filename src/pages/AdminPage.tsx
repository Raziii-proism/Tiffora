
import { useCallback, useEffect, useState } from 'react';
import {
  ChevronLeft,
  KeyRound,
  UserPlus,
  Building2,
  CheckCircle2,
  Loader2,
  Trash2,
  ShieldCheck,
  Lock,
  Mail,
  LogOut,
  Users,
  Search,
  RefreshCw,
  Copy,
  X,
  XCircle,
  Download,
  AlertTriangle,
} from 'lucide-react';

import { supabase, type Hostel } from '@/lib/supabase';
import { ErrorBanner, EmptyState } from '@/components/Feedback';
import { type BulkCreateStudentsResult } from '@/lib/students';

type AdminPageProps = {
  onBack: () => void;
};

type Tab = 'hostels' | 'wardens' | 'students';

type AdminCredentials = {
  email: string;
  password: string;
  sessionToken: string;
};

type ManagedStudent = {
  id: string;
  full_name: string;
  email: string;
  hostel_id: string;
  hostel_name: string;
  room_no: string | null;
};

type ManagedWarden = {
  id: string;
  email: string;
  hostel_id: string;
  hostel_name: string;
  created_at: string;
};

export function AdminPage({ onBack }: AdminPageProps) {
  const [tab, setTab] = useState<Tab>('hostels');

  const [admin, setAdmin] = useState<AdminCredentials | null>(null);
  const [loginEmail, setLoginEmail] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [authenticating, setAuthenticating] = useState(false);
  const [loginError, setLoginError] = useState<string | null>(null);

  const [hostels, setHostels] = useState<Hostel[]>([]);
  const [loadingHostels, setLoadingHostels] = useState(true);

  async function refreshHostels() {
    setLoadingHostels(true);

    const { data, error } = await supabase
      .from('hostels')
      .select('*')
      .order('name');

    if (error) {
      console.error('Could not load hostels:', error.message);
    }

    setHostels(data ?? []);
    setLoadingHostels(false);
  }

  useEffect(() => {
    if (admin) {
      refreshHostels();
    }
  }, [admin]);

  async function handleLogin(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();

    setAuthenticating(true);
    setLoginError(null);

    try {
      const supabaseUrl = import.meta.env.VITE_SUPABASE_URL;

      const response = await fetch(
        `${supabaseUrl}/functions/v1/verify-admin`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${import.meta.env.VITE_SUPABASE_ANON_KEY}`,
          },
          body: JSON.stringify({
            email: loginEmail,
            password: loginPassword,
          }),
        }
      );

      const data = await response.json();

      if (!response.ok || !data.authorized || !data.token) {
        throw new Error(data.error || 'Invalid admin credentials');
      }

      setAdmin({
        email: loginEmail,
        password: loginPassword,
        sessionToken: data.token,
      });

      setLoginEmail('');
      setLoginPassword('');
    } catch (err) {
      setLoginError(
        err instanceof Error ? err.message : 'Login failed'
      );
    } finally {
      setAuthenticating(false);
    }
  }

  function handleLogout() {
    setAdmin(null);
    setHostels([]);
    setLoadingHostels(true);
    setTab('hostels');
  }

  if (!admin) {
    return (
      <div className="min-h-screen bg-slate-50 flex flex-col">
        <div className="mx-auto w-full max-w-md flex-1 px-6 py-8">
          <button
            onClick={onBack}
            className="mb-6 flex items-center gap-1 text-sm font-medium text-slate-500 hover:text-slate-700"
          >
            <ChevronLeft size={18} />
            Back to Home
          </button>

          <div className="mb-6">
            <div className="mb-4 flex h-16 w-16 items-center justify-center rounded-2xl bg-slate-900 shadow-lg">
              <KeyRound
                className="h-8 w-8 text-white"
                strokeWidth={2.5}
              />
            </div>

            <h1 className="text-2xl font-bold text-slate-900">
              Admin Login
            </h1>

            <p className="mt-1 text-sm text-slate-500">
              Sign in to manage hostels, Usthads and students.
            </p>
          </div>

          <form onSubmit={handleLogin} className="space-y-4">
            <div>
              <label className="label-text">Admin Email</label>

              <div className="relative">
                <Mail className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />

                <input
                  type="email"
                  value={loginEmail}
                  onChange={(e) => setLoginEmail(e.target.value)}
                  placeholder="admin@example.com"
                  className="input-field pl-10"
                  required
                />
              </div>
            </div>

            <div>
              <label className="label-text">Password</label>

              <div className="relative">
                <Lock className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />

                <input
                  type="password"
                  value={loginPassword}
                  onChange={(e) => setLoginPassword(e.target.value)}
                  placeholder="Enter your password"
                  className="input-field pl-10"
                  required
                />
              </div>
            </div>

            {loginError && <ErrorBanner message={loginError} />}

            <button
              type="submit"
              disabled={authenticating}
              className="btn-primary w-full"
            >
              {authenticating ? (
                <span className="flex items-center justify-center gap-2">
                  <Loader2 size={16} className="animate-spin" />
                  Signing in...
                </span>
              ) : (
                <span className="flex items-center justify-center gap-2">
                  <ShieldCheck size={16} />
                  Sign In
                </span>
              )}
            </button>
          </form>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col">
      <div className="mx-auto w-full max-w-md flex-1 px-6 py-8">
        <div className="mb-6 flex items-start justify-between">
          <button
            onClick={onBack}
            className="flex items-center gap-1 text-sm font-medium text-slate-500 hover:text-slate-700"
          >
            <ChevronLeft size={18} />
            Back to Home
          </button>

          <button
            onClick={handleLogout}
            className="flex items-center gap-1 text-sm font-medium text-slate-500 hover:text-slate-700"
          >
            <LogOut size={16} />
            Logout
          </button>
        </div>

        <div className="mb-6">
          <div className="mb-4 flex h-16 w-16 items-center justify-center rounded-2xl bg-slate-900 shadow-lg">
            <KeyRound
              className="h-8 w-8 text-white"
              strokeWidth={2.5}
            />
          </div>

          <h1 className="text-2xl font-bold text-slate-900">
            Admin Panel
          </h1>

          <p className="mt-1 text-sm text-slate-500">
            Manage hostels, Usthads and student accounts.
          </p>
        </div>

        <div className="mb-6 flex gap-1 rounded-xl bg-slate-100 p-1">
          <button
            onClick={() => setTab('hostels')}
            className={`flex flex-1 items-center justify-center gap-1 rounded-lg px-2 py-2 text-xs font-medium transition-all ${
              tab === 'hostels'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-500 hover:text-slate-700'
            }`}
          >
            <Building2 size={15} />
            Hostels
          </button>

          <button
            onClick={() => setTab('wardens')}
            className={`flex flex-1 items-center justify-center gap-1 rounded-lg px-2 py-2 text-xs font-medium transition-all ${
              tab === 'wardens'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-500 hover:text-slate-700'
            }`}
          >
            <ShieldCheck size={15} />
            Usthads
          </button>

          <button
            onClick={() => setTab('students')}
            className={`flex flex-1 items-center justify-center gap-1 rounded-lg px-2 py-2 text-xs font-medium transition-all ${
              tab === 'students'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-500 hover:text-slate-700'
            }`}
          >
            <Users size={15} />
            Students
          </button>
        </div>

        {tab === 'hostels' ? (
          <HostelsTab
            admin={admin}
            hostels={hostels}
            loadingHostels={loadingHostels}
            onChanged={refreshHostels}
          />
        ) : tab === 'wardens' ? (
          <WardensTab admin={admin} hostels={hostels} />
        ) : (
          <StudentsTab admin={admin} hostels={hostels} />
        )}
      </div>
    </div>
  );
}

/* =====================================================
   HOSTELS TAB
===================================================== */

function HostelsTab({
  admin,
  hostels,
  loadingHostels,
  onChanged,
}: {
  admin: AdminCredentials;
  hostels: Hostel[];
  loadingHostels: boolean;
  onChanged: () => void;
}) {
  const [hostelName, setHostelName] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [deletingHostelId, setDeletingHostelId] = useState<string | null>(null);
  const [deleteConfirmHostel, setDeleteConfirmHostel] = useState<Hostel | null>(null);

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();

    setError(null);
    setSuccess(null);
    setLoading(true);

    try {
      const supabaseUrl = import.meta.env.VITE_SUPABASE_URL;

      const response = await fetch(
        `${supabaseUrl}/functions/v1/create-hostel`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${import.meta.env.VITE_SUPABASE_ANON_KEY}`,
          },
          body: JSON.stringify({
            adminEmail: admin.email,
            adminPassword: admin.password,
            hostelName,
          }),
        }
      );

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error || 'Failed to add hostel');
      }

      setSuccess(`Hostel "${hostelName.trim()}" added.`);
      setHostelName('');
      onChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong');
    } finally {
      setLoading(false);
    }
  }

  async function handleDeleteHostel(hostel: Hostel) {
    setDeletingHostelId(hostel.id);
    setError(null);
    setSuccess(null);

    try {
      let deleteSuccess = false;
      const supabaseUrl = import.meta.env.VITE_SUPABASE_URL;

      // 1. Try edge function first
      try {
        const response = await fetch(`${supabaseUrl}/functions/v1/delete-hostel`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${import.meta.env.VITE_SUPABASE_ANON_KEY}`,
          },
          body: JSON.stringify({
            adminEmail: admin.email,
            adminPassword: admin.password,
            hostelId: hostel.id,
          }),
        });

        if (response.ok) {
          deleteSuccess = true;
        } else if (response.status !== 404) {
          const data = await response.json().catch(() => ({}));
          throw new Error(data.error || 'Failed to delete hostel');
        }
      } catch (edgeErr) {
        if ((edgeErr as Error).message && !(edgeErr as Error).message.includes('404')) {
          throw edgeErr;
        }
      }

      // 2. Fall back to database RPC function if edge function is unavailable
      if (!deleteSuccess) {
        const { data, error: rpcErr } = await supabase.rpc('admin_delete_hostel', {
          p_hostel_id: hostel.id,
          p_admin_email: admin.email,
          p_admin_password: admin.password,
        });

        if (rpcErr) throw new Error(rpcErr.message);
        if (data?.error) throw new Error(data.error);
      }

      setSuccess(`Hostel "${hostel.name}" was deleted successfully.`);
      setDeleteConfirmHostel(null);
      onChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete hostel');
    } finally {
      setDeletingHostelId(null);
    }
  }

  return (
    <div className="space-y-4">
      {success && (
        <div className="rounded-xl bg-emerald-50 border border-emerald-100 px-4 py-3 flex items-center gap-2">
          <CheckCircle2 className="h-5 w-5 text-emerald-500 shrink-0" />
          <p className="text-sm font-medium text-emerald-700">{success}</p>
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-3">
        <div>
          <label className="label-text">Hostel Name</label>

          <input
            type="text"
            value={hostelName}
            onChange={(e) => setHostelName(e.target.value)}
            placeholder="e.g. Block A Hostel"
            className="input-field"
            required
          />
        </div>

        {error && <ErrorBanner message={error} />}

        <button
          type="submit"
          disabled={loading}
          className="btn-primary w-full"
        >
          {loading ? (
            <span className="flex items-center justify-center gap-2">
              <Loader2 size={16} className="animate-spin" />
              Adding...
            </span>
          ) : (
            <span className="flex items-center justify-center gap-2">
              <Building2 size={16} />
              Add Hostel
            </span>
          )}
        </button>
      </form>

      <div>
        <p className="mb-2 text-sm font-semibold text-slate-700">
          Existing Hostels
        </p>

        {loadingHostels ? (
          <div className="flex justify-center py-6">
            <Loader2 className="h-6 w-6 animate-spin text-slate-400" />
          </div>
        ) : hostels.length === 0 ? (
          <EmptyState
            icon={Building2}
            title="No hostels yet"
            description="Add your first hostel above."
          />
        ) : (
          <div className="space-y-2">
            {hostels.map((hostel) => (
              <div
                key={hostel.id}
                className="flex items-center gap-3 rounded-xl bg-white border border-slate-100 p-3"
              >
                <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-teal-50">
                  <Building2 className="h-5 w-5 text-teal-600" />
                </div>

                <span className="flex-1 text-sm font-semibold text-slate-900">
                  {hostel.name}
                </span>

                <button
                  type="button"
                  onClick={() => setDeleteConfirmHostel(hostel)}
                  disabled={deletingHostelId === hostel.id}
                  className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 hover:bg-rose-50 hover:text-rose-600 transition-colors disabled:opacity-50"
                  title={`Delete ${hostel.name}`}
                >
                  {deletingHostelId === hostel.id ? (
                    <Loader2 size={16} className="animate-spin text-rose-500" />
                  ) : (
                    <Trash2 size={16} />
                  )}
                </button>
              </div>
            ))}
          </div>
        )}
      </div>

      {deleteConfirmHostel && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm p-4 animate-fade-in">
          <div className="w-full max-w-sm rounded-2xl bg-white p-5 shadow-xl animate-scale-up space-y-4">
            <div className="flex items-start gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-rose-50 text-rose-600">
                <AlertTriangle size={20} />
              </div>
              <div className="flex-1">
                <h3 className="text-base font-bold text-slate-900">Delete Hostel?</h3>
                <p className="mt-1 text-xs text-slate-500">
                  Are you sure you want to delete <span className="font-semibold text-slate-700">{deleteConfirmHostel.name}</span>? This will permanently remove the hostel along with all associated Usthads, students, and attendance records.
                </p>
              </div>
            </div>

            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setDeleteConfirmHostel(null)}
                disabled={deletingHostelId !== null}
                className="btn-secondary flex-1"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => handleDeleteHostel(deleteConfirmHostel)}
                disabled={deletingHostelId !== null}
                className="btn-primary flex-1 bg-rose-600 hover:bg-rose-700 border-rose-600 focus:ring-rose-500"
              >
                {deletingHostelId ? (
                  <span className="flex items-center justify-center gap-1.5">
                    <Loader2 size={14} className="animate-spin" /> Deleting...
                  </span>
                ) : (
                  'Delete'
                )}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

/* =====================================================
   WARDENS TAB
===================================================== */

function WardensTab({
  admin,
  hostels,
}: {
  admin: AdminCredentials;
  hostels: Hostel[];
}) {
  const [hostelId, setHostelId] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const [wardens, setWardens] = useState<ManagedWarden[]>([]);
  const [loadingWardens, setLoadingWardens] = useState(true);
  const [listError, setListError] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [deletingWardenId, setDeletingWardenId] = useState<string | null>(null);
  const [deleteConfirmWarden, setDeleteConfirmWarden] =
    useState<ManagedWarden | null>(null);

  const wardenAdminFunctionUrl =
    `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/admin-warden-management`;

  const callWardenAdminFunction = useCallback(
    async (body: Record<string, unknown>) => {
      const response = await fetch(wardenAdminFunctionUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${import.meta.env.VITE_SUPABASE_ANON_KEY}`,
          'X-Admin-Session': admin.sessionToken,
        },
        body: JSON.stringify(body),
      });

      const data = await response.json().catch(() => ({}));

      if (!response.ok) {
        throw new Error(data.error || 'Admin request failed.');
      }

      return data;
    },
    [admin.sessionToken, wardenAdminFunctionUrl]
  );

  const loadWardens = useCallback(async () => {
    setLoadingWardens(true);
    setListError(null);

    try {
      const data = await callWardenAdminFunction({ action: 'list' });
      setWardens(data.wardens || []);
    } catch (err) {
      setListError(
        err instanceof Error ? err.message : 'Could not load Usthads.'
      );
    } finally {
      setLoadingWardens(false);
    }
  }, [callWardenAdminFunction]);

  useEffect(() => {
    loadWardens();
  }, [loadWardens]);

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();

    setError(null);
    setSuccess(null);
    setLoading(true);

    try {
      const supabaseUrl = import.meta.env.VITE_SUPABASE_URL;

      const response = await fetch(
        `${supabaseUrl}/functions/v1/create-warden`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${import.meta.env.VITE_SUPABASE_ANON_KEY}`,
          },
          body: JSON.stringify({
            adminEmail: admin.email,
            adminPassword: admin.password,
            email,
            password,
            hostelId,
          }),
        }
      );

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error || 'Failed to create Usthad');
      }

      setSuccess(`Usthad account created for ${email}. They can now sign in.`);
      setEmail('');
      setPassword('');
      setHostelId('');
      await loadWardens();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong');
    } finally {
      setLoading(false);
    }
  }

  async function handleDeleteWarden(warden: ManagedWarden) {
    setDeletingWardenId(warden.id);
    setListError(null);
    setSuccess(null);

    try {
      await callWardenAdminFunction({
        action: 'delete',
        wardenId: warden.id,
      });

      setWardens((prev) => prev.filter((item) => item.id !== warden.id));
      setDeleteConfirmWarden(null);
      setSuccess(
        `Usthad account ${warden.email || warden.hostel_name} was deleted successfully.`
      );
    } catch (err) {
      setListError(
        err instanceof Error ? err.message : 'Failed to delete Usthad account.'
      );
    } finally {
      setDeletingWardenId(null);
    }
  }

  const filteredWardens = wardens.filter((warden) =>
    `${warden.email} ${warden.hostel_name}`
      .toLowerCase()
      .includes(search.toLowerCase())
  );

  return (
    <div className="space-y-6">
      {success && (
        <div className="rounded-xl bg-emerald-50 border border-emerald-100 px-4 py-3 flex items-center gap-2">
          <CheckCircle2 className="h-5 w-5 text-emerald-500 shrink-0" />
          <p className="text-sm font-medium text-emerald-700">{success}</p>
        </div>
      )}

      {hostels.length === 0 ? (
        <EmptyState
          icon={Building2}
          title="Add a hostel first"
          description="You need at least one hostel before you can assign an Usthad. Switch to the Hostels tab."
        />
      ) : (
        <form onSubmit={handleSubmit} className="space-y-3">
          <div>
            <label className="label-text">Hostel</label>

            <select
              value={hostelId}
              onChange={(e) => setHostelId(e.target.value)}
              className="input-field"
              required
            >
              <option value="" disabled>
                Select a hostel
              </option>

              {hostels.map((hostel) => (
                <option key={hostel.id} value={hostel.id}>
                  {hostel.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="label-text">Usthad Email</label>

            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="usthad@example.com"
              className="input-field"
              required
            />
          </div>

          <div>
            <label className="label-text">Usthad Password</label>

            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Set a password for the Usthad"
              className="input-field"
              required
              minLength={6}
            />
          </div>

          {error && <ErrorBanner message={error} />}

          <button
            type="submit"
            disabled={loading}
            className="btn-primary w-full"
          >
            {loading ? (
              <span className="flex items-center justify-center gap-2">
                <Loader2 size={16} className="animate-spin" />
                Creating...
              </span>
            ) : (
              <span className="flex items-center justify-center gap-2">
                <UserPlus size={16} />
                Create Usthad Account
              </span>
            )}
          </button>
        </form>
      )}

      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <div>
            <p className="text-sm font-semibold text-slate-700">
              Existing Usthads
            </p>
            <p className="text-xs text-slate-500">
              {filteredWardens.length} Usthad account(s)
            </p>
          </div>
          <button
            type="button"
            onClick={loadWardens}
            disabled={loadingWardens}
            className="rounded-xl border border-slate-200 bg-white p-2 text-slate-600 hover:bg-slate-50 disabled:opacity-50"
            title="Refresh Usthads"
          >
            <RefreshCw
              size={16}
              className={loadingWardens ? 'animate-spin' : ''}
            />
          </button>
        </div>

        <div className="relative">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search email or hostel..."
            className="input-field pl-9"
          />
        </div>

        {listError && <ErrorBanner message={listError} />}

        {loadingWardens ? (
          <div className="flex justify-center py-6">
            <Loader2 className="h-6 w-6 animate-spin text-slate-400" />
          </div>
        ) : filteredWardens.length === 0 ? (
          <EmptyState
            icon={ShieldCheck}
            title={wardens.length === 0 ? 'No Usthad accounts yet' : 'No Usthads found'}
            description={
              wardens.length === 0
                ? 'Create an Usthad account above.'
                : 'Try another search.'
            }
          />
        ) : (
          <div className="space-y-2">
            {filteredWardens.map((warden) => (
              <div
                key={warden.id}
                className="flex items-center gap-3 rounded-xl bg-white border border-slate-100 p-3"
              >
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-teal-50">
                  <ShieldCheck className="h-5 w-5 text-teal-600" />
                </div>

                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-semibold text-slate-900">
                    {warden.email || 'No email found'}
                  </p>
                  <p className="truncate text-xs text-slate-500">
                    {warden.hostel_name}
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => setDeleteConfirmWarden(warden)}
                  disabled={deletingWardenId === warden.id}
                  className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-slate-400 hover:bg-rose-50 hover:text-rose-600 transition-colors disabled:opacity-50"
                  title={`Delete ${warden.email || 'Usthad'}`}
                >
                  {deletingWardenId === warden.id ? (
                    <Loader2 size={16} className="animate-spin text-rose-500" />
                  ) : (
                    <Trash2 size={16} />
                  )}
                </button>
              </div>
            ))}
          </div>
        )}
      </div>

      {deleteConfirmWarden && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm p-4 animate-fade-in">
          <div className="w-full max-w-sm rounded-2xl bg-white p-5 shadow-xl animate-scale-up space-y-4">
            <div className="flex items-start gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-rose-50 text-rose-600">
                <AlertTriangle size={20} />
              </div>
              <div className="flex-1 min-w-0">
                <h3 className="text-base font-bold text-slate-900">
                  Delete Usthad?
                </h3>
                <p className="mt-1 text-xs text-slate-500 break-words">
                  Are you sure you want to delete Usthad account{' '}
                  <span className="font-semibold text-slate-700">
                    {deleteConfirmWarden.email || deleteConfirmWarden.id}
                  </span>{' '}
                  for{' '}
                  <span className="font-semibold text-slate-700">
                    {deleteConfirmWarden.hostel_name}
                  </span>
                  ? They will immediately lose access to the Usthad dashboard.
                </p>
              </div>
            </div>

            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setDeleteConfirmWarden(null)}
                disabled={deletingWardenId !== null}
                className="btn-secondary flex-1"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => handleDeleteWarden(deleteConfirmWarden)}
                disabled={deletingWardenId !== null}
                className="btn-primary flex-1 bg-rose-600 hover:bg-rose-700 border-rose-600 focus:ring-rose-500"
              >
                {deletingWardenId ? (
                  <span className="flex items-center justify-center gap-1.5">
                    <Loader2 size={14} className="animate-spin" /> Deleting...
                  </span>
                ) : (
                  'Delete'
                )}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

/* =====================================================
   STUDENTS TAB
===================================================== */

function StudentsTab({
  admin,
  hostels,
}: {
  admin: AdminCredentials;
  hostels: Hostel[];
}) {
  const [students, setStudents] = useState<ManagedStudent[]>([]);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [showAdd, setShowAdd] = useState(false);
  const [showBulkAdd, setShowBulkAdd] = useState(false);
  const [resettingId, setResettingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [temporaryPassword, setTemporaryPassword] = useState('');
  const [temporaryStudent, setTemporaryStudent] = useState('');

  const functionUrl =
    `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/admin-student-management`;

  async function callAdminFunction(body: Record<string, unknown>) {
    const response = await fetch(functionUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${import.meta.env.VITE_SUPABASE_ANON_KEY}`,
        'X-Admin-Session': admin.sessionToken,
      },
      body: JSON.stringify(body),
    });

    const data = await response.json();

    if (!response.ok) {
      throw new Error(data.error || 'Admin request failed.');
    }

    return data;
  }

  async function loadStudents() {
    setLoading(true);
    setError(null);

    try {
      const data = await callAdminFunction({ action: 'list' });
      setStudents(data.students || []);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Could not load students.'
      );
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadStudents();
  }, []);

  async function handleReset(student: ManagedStudent) {
    const confirmed = window.confirm(
      `Generate a new temporary password for ${student.full_name}?\n\nTheir current password will stop working.`
    );

    if (!confirmed) return;

    setResettingId(student.id);
    setError(null);
    setSuccess(null);
    setTemporaryPassword('');
    setTemporaryStudent('');

    try {
      const data = await callAdminFunction({
        action: 'reset',
        studentId: student.id,
      });

      setTemporaryStudent(data.studentName || student.full_name);
      setTemporaryPassword(data.temporaryPassword);
      setSuccess('Password reset successfully.');
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Password reset failed.'
      );
    } finally {
      setResettingId(null);
    }
  }

  async function copyPassword() {
    try {
      await navigator.clipboard.writeText(temporaryPassword);
      setSuccess('Temporary password copied.');
    } catch {
      setError(
        'Could not copy automatically. Please select and copy the password.'
      );
    }
  }

  const filteredStudents = students.filter((student) =>
    `${student.full_name} ${student.email} ${student.hostel_name}`
      .toLowerCase()
      .includes(search.toLowerCase())
  );

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-base font-bold text-slate-900">
            Student Management
          </h2>
          <p className="mt-1 text-xs text-slate-500">
            Manage student accounts and generate temporary passwords.
          </p>
        </div>
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => setShowBulkAdd(true)}
            className="btn-secondary flex items-center gap-1.5 text-xs py-2 px-3"
          >
            <Users size={14} /> Bulk Add
          </button>
          <button
            type="button"
            onClick={() => setShowAdd(true)}
            className="btn-primary flex items-center gap-1.5 text-xs py-2 px-3"
          >
            <UserPlus size={14} /> Add Student
          </button>
        </div>
      </div>

      {success && (
        <div className="rounded-xl bg-emerald-50 border border-emerald-100 p-3 text-sm text-emerald-700">
          {success}
        </div>
      )}

      {error && <ErrorBanner message={error} />}

      {temporaryPassword && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 space-y-3">
          <div className="flex items-center gap-2 text-amber-800">
            <KeyRound size={18} />
            <p className="font-bold text-sm">
              New Temporary Password
            </p>
          </div>

          <p className="text-xs text-amber-700">
            For {temporaryStudent}. Save this password and share it securely
            with the student. It will not be shown again after leaving this screen.
          </p>

          <div className="flex items-center gap-2">
            <code className="flex-1 break-all rounded-lg bg-white border border-amber-200 p-3 text-sm font-bold text-slate-900">
              {temporaryPassword}
            </code>

            <button
              onClick={copyPassword}
              className="rounded-lg bg-white border border-amber-200 p-3 text-amber-800"
              title="Copy password"
            >
              <Copy size={18} />
            </button>
          </div>

          <button
            onClick={() => {
              setTemporaryPassword('');
              setTemporaryStudent('');
            }}
            className="text-xs font-semibold text-amber-800 underline"
          >
            Hide temporary password
          </button>
        </div>
      )}

      <div className="flex gap-2">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />

          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search name, email or hostel..."
            className="input-field pl-9"
          />
        </div>

        <button
          onClick={loadStudents}
          disabled={loading}
          className="rounded-xl border border-slate-200 bg-white px-3 text-slate-600"
          title="Refresh students"
        >
          <RefreshCw
            size={17}
            className={loading ? 'animate-spin' : ''}
          />
        </button>
      </div>

      <div className="text-xs font-semibold text-slate-500">
        {filteredStudents.length} student(s)
      </div>

      {loading ? (
        <div className="flex justify-center py-8">
          <Loader2 className="h-6 w-6 animate-spin text-slate-400" />
        </div>
      ) : filteredStudents.length === 0 ? (
        <div className="rounded-xl border border-slate-100 bg-white p-6 text-center">
          <Users className="mx-auto mb-2 h-8 w-8 text-slate-300" />

          <p className="text-sm font-semibold text-slate-700">
            No students found
          </p>

          <p className="mt-1 text-xs text-slate-500">
            Try another search.
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {filteredStudents.map((student) => (
            <div
              key={student.id}
              className="rounded-xl border border-slate-100 bg-white p-3 space-y-3"
            >
              <div>
                <p className="text-sm font-bold text-slate-900">
                  {student.full_name}
                </p>

                <p className="mt-1 break-all text-xs text-slate-500">
                  {student.email || 'No email found'}
                </p>
              </div>

              <div className="flex items-center justify-between gap-2 text-xs text-slate-500">
                <span>{student.hostel_name}</span>
                <span>Room: {student.room_no || '-'}</span>
              </div>

              <button
                onClick={() => handleReset(student)}
                disabled={resettingId !== null || !student.email}
                className="flex w-full items-center justify-center gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-800 hover:bg-amber-100 disabled:opacity-50"
              >
                {resettingId === student.id ? (
                  <>
                    <Loader2 size={15} className="animate-spin" />
                    Resetting...
                  </>
                ) : (
                  <>
                    <KeyRound size={15} />
                    Generate Temporary Password
                  </>
                )}
              </button>
            </div>
          ))}
        </div>
      )}

      {showAdd && (
        <AddStudentModal
          hostels={hostels}
          callAdminFunction={callAdminFunction}
          onClose={() => setShowAdd(false)}
          onSuccess={() => {
            setShowAdd(false);
            loadStudents();
          }}
        />
      )}

      {showBulkAdd && (
        <BulkAddStudentsModal
          hostels={hostels}
          callAdminFunction={callAdminFunction}
          onClose={() => setShowBulkAdd(false)}
          onSuccess={() => {
            setShowBulkAdd(false);
            loadStudents();
          }}
        />
      )}
    </div>
  );
}

function downloadCSV(results: BulkCreateStudentsResult[]) {
  const rows = [
    ['Name', 'Email', 'Password', 'Status'],
    ...results.map((r) => [r.name, r.email, r.password, r.status]),
  ];
  const csv = rows.map((r) => r.map((c) => `"${c}"`).join(',')).join('\n');
  const blob = new Blob([csv], { type: 'text/csv' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'student-credentials.csv';
  a.click();
  URL.revokeObjectURL(url);
}

function AddStudentModal({
  hostels,
  callAdminFunction,
  onClose,
  onSuccess,
}: {
  hostels: Hostel[];
  callAdminFunction: (body: Record<string, unknown>) => Promise<{ studentId?: string }>;
  onClose: () => void;
  onSuccess: () => void;
}) {
  const [hostelId, setHostelId] = useState(hostels[0]?.id || '');
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!hostelId) {
      setError('Please select a hostel.');
      return;
    }
    setError(null);
    setLoading(true);

    try {
      await callAdminFunction({
        action: 'create',
        hostelId,
        fullName,
        email,
        password,
      });

      onSuccess();
      onClose();
    } catch (err) {
      console.error('Create student error:', err);
      setError(err instanceof Error ? err.message : 'Something went wrong');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/40 backdrop-blur-sm animate-fade-in">
      <div className="w-full max-w-md rounded-t-3xl sm:rounded-3xl bg-white p-6 max-h-[90vh] overflow-y-auto animate-slide-up">
        <div className="flex items-center justify-between mb-4">
          <h3 className="text-lg font-bold text-slate-900">Add Student</h3>
          <button onClick={onClose} className="flex h-9 w-9 items-center justify-center rounded-xl hover:bg-slate-100">
            <X size={20} className="text-slate-500" />
          </button>
        </div>

        {hostels.length === 0 ? (
          <EmptyState
            icon={Building2}
            title="Add a hostel first"
            description="You need at least one hostel before adding students. Switch to the Hostels tab."
          />
        ) : (
          <form onSubmit={handleSubmit} className="space-y-3">
            <div>
              <label className="label-text">Hostel</label>
              <select
                value={hostelId}
                onChange={(e) => setHostelId(e.target.value)}
                className="input-field"
                required
              >
                <option value="" disabled>Select a hostel</option>
                {hostels.map((h) => (
                  <option key={h.id} value={h.id}>{h.name}</option>
                ))}
              </select>
            </div>

            <div>
              <label className="label-text">Full Name</label>
              <input
                type="text"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="Student name"
                className="input-field"
                required
              />
            </div>

            <div>
              <label className="label-text">Email</label>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="student@example.com"
                className="input-field"
                required
              />
            </div>

            <div>
              <label className="label-text">Password</label>
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Temporary password"
                className="input-field"
                required
                minLength={6}
              />
            </div>

            {error && <ErrorBanner message={error} />}

            <button type="submit" disabled={loading} className="btn-primary w-full">
              {loading ? (
                <>
                  <Loader2 size={16} className="animate-spin" /> Creating...
                </>
              ) : (
                'Create Student Account'
              )}
            </button>
          </form>
        )}
      </div>
    </div>
  );
}

function BulkAddStudentsModal({
  hostels,
  callAdminFunction,
  onClose,
  onSuccess,
}: {
  hostels: Hostel[];
  callAdminFunction: (body: Record<string, unknown>) => Promise<{ results?: BulkCreateStudentsResult[] }>;
  onClose: () => void;
  onSuccess: () => void;
}) {
  const [hostelId, setHostelId] = useState(hostels[0]?.id || '');
  const [namesText, setNamesText] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [results, setResults] = useState<BulkCreateStudentsResult[] | null>(null);
  const [showAll, setShowAll] = useState(false);

  const created = results?.filter((r) => r.status === 'created') ?? [];
  const failed = results?.filter((r) => r.status === 'failed') ?? [];
  const displayResults = showAll ? (results ?? []) : (results ?? []).slice(0, 10);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!hostelId) {
      setError('Please select a hostel.');
      return;
    }
    setError(null);

    const names = namesText
      .split('\n')
      .map((n) => n.trim())
      .filter(Boolean);

    if (names.length === 0) {
      setError('Please enter at least one name.');
      return;
    }

    setLoading(true);
    try {
      const res = await callAdminFunction({
        action: 'bulk-create',
        hostelId,
        students: names,
      });
      setResults(res.results || []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/40 backdrop-blur-sm animate-fade-in">
      <div className="w-full max-w-lg rounded-t-3xl sm:rounded-3xl bg-white p-6 max-h-[92vh] overflow-y-auto animate-slide-up">
        <div className="flex items-center justify-between mb-4">
          <h3 className="text-lg font-bold text-slate-900">Bulk Add Students</h3>
          <button onClick={onClose} className="flex h-9 w-9 items-center justify-center rounded-xl hover:bg-slate-100">
            <X size={20} className="text-slate-500" />
          </button>
        </div>

        {hostels.length === 0 ? (
          <EmptyState
            icon={Building2}
            title="Add a hostel first"
            description="You need at least one hostel before adding students. Switch to the Hostels tab."
          />
        ) : !results ? (
          <form onSubmit={handleSubmit} className="space-y-3">
            <p className="text-sm text-slate-500">
              Paste one student name per line. Emails and a common password will be auto-generated.
            </p>

            <div>
              <label className="label-text">Hostel</label>
              <select
                value={hostelId}
                onChange={(e) => setHostelId(e.target.value)}
                className="input-field"
                required
              >
                <option value="" disabled>Select a hostel</option>
                {hostels.map((h) => (
                  <option key={h.id} value={h.id}>{h.name}</option>
                ))}
              </select>
            </div>

            <div>
              <label className="label-text">Student Names (one per line)</label>
              <textarea
                value={namesText}
                onChange={(e) => setNamesText(e.target.value)}
                placeholder={'FARIS MUHAMMED PS\nJINSHAD M\n...'}
                rows={10}
                className="input-field font-mono text-sm resize-y"
                required
              />
              <p className="text-xs text-slate-400 mt-1">
                {namesText.split('\n').filter((n) => n.trim()).length} name(s) entered
              </p>
            </div>

            {error && <ErrorBanner message={error} />}

            <button type="submit" disabled={loading} className="btn-primary w-full">
              {loading ? (
                <>
                  <Loader2 size={16} className="animate-spin" /> Creating accounts…
                </>
              ) : (
                'Create All Accounts'
              )}
            </button>
          </form>
        ) : (
          <div className="space-y-4">
            {/* Summary */}
            <div className="flex gap-3">
              <div className="flex-1 rounded-2xl bg-teal-50 border border-teal-100 p-3 text-center">
                <p className="text-2xl font-bold text-teal-700">{created.length}</p>
                <p className="text-xs text-teal-600 font-medium">Created</p>
              </div>
              {failed.length > 0 && (
                <div className="flex-1 rounded-2xl bg-red-50 border border-red-100 p-3 text-center">
                  <p className="text-2xl font-bold text-red-600">{failed.length}</p>
                  <p className="text-xs text-red-500 font-medium">Failed</p>
                </div>
              )}
            </div>

            {/* Download button */}
            {created.length > 0 && (
              <button
                type="button"
                onClick={() => downloadCSV(results)}
                className="btn-secondary w-full flex items-center justify-center gap-2"
              >
                <Download size={15} /> Download Credentials CSV
              </button>
            )}

            {/* Results list */}
            <div className="space-y-2 max-h-60 overflow-y-auto">
              {displayResults.map((r, i) => (
                <div
                  key={i}
                  className={`flex items-start gap-3 rounded-xl p-3 text-sm ${
                    r.status === 'created'
                      ? 'bg-teal-50 border border-teal-100'
                      : 'bg-red-50 border border-red-100'
                  }`}
                >
                  {r.status === 'created' ? (
                    <CheckCircle2 size={16} className="mt-0.5 shrink-0 text-teal-600" />
                  ) : (
                    <XCircle size={16} className="mt-0.5 shrink-0 text-red-500" />
                  )}
                  <div className="min-w-0">
                    <p className="font-semibold text-slate-800 truncate">{r.name}</p>
                    <p className="text-slate-500 truncate">{r.email}</p>
                    {r.status === 'created' && (
                      <p className="text-slate-400 text-xs">Password: {r.password}</p>
                    )}
                    {r.error && <p className="text-red-500 text-xs">{r.error}</p>}
                  </div>
                </div>
              ))}
            </div>

            {(results ?? []).length > 10 && (
              <button
                type="button"
                onClick={() => setShowAll((v) => !v)}
                className="text-sm text-teal-600 font-medium hover:underline w-full text-center"
              >
                {showAll ? 'Show less' : `Show all ${results?.length} results`}
              </button>
            )}

            <div className="flex gap-2 pt-1">
              <button type="button" onClick={onClose} className="btn-secondary flex-1">
                Close
              </button>
              {created.length > 0 && (
                <button type="button" onClick={onSuccess} className="btn-primary flex-1">
                  Done
                </button>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
