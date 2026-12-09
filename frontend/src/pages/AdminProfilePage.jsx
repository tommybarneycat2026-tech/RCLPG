import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { ListSkeleton, PageSkeleton, TableRowsSkeleton } from '../components/ui/skeletons';
import PasswordField, { MaskedPasswordField, ProfileField } from '../components/PasswordField';
import ViewUserModal from '../components/ViewUserModal';
import AddMemberModal from '../components/AddMemberModal';
import TablePagination from '../components/TablePagination';
import BranchesPage from './BranchesPage';
import AuditLogsSection from '../components/AuditLogsSection';
import useIsMobile from '../hooks/useIsMobile';
import { isAdministratorRole } from '../utils/roles';
import { formatRoleLabel } from '../utils/roles';
import { subscribeRealtime } from '../utils/realtime';
import { ButtonLabel } from '../components/ui/ButtonSpinner';

const STAFF_PAGE_SIZE = 10;

export default function AdminProfilePage() {
  const { refreshAdmin, logout } = useAuth();
  const navigate = useNavigate();
  const { showToast } = useToast();
  const [profile, setProfile] = useState(null);
  const [users, setUsers] = useState([]);
  const [showArchived, setShowArchived] = useState(false);
  const [usersPage, setUsersPage] = useState(1);
  const [editing, setEditing] = useState(false);
  const [loading, setLoading] = useState(true);
  const [usersLoading, setUsersLoading] = useState(true);
  const [usersError, setUsersError] = useState('');
  const [saving, setSaving] = useState(false);
  const [viewUserId, setViewUserId] = useState(null);
  const [showAddModal, setShowAddModal] = useState(false);
  const [branchesRefreshKey, setBranchesRefreshKey] = useState(0);
  const [showLogoutConfirm, setShowLogoutConfirm] = useState(false);
  const isMobile = useIsMobile();
  const [form, setForm] = useState({
    name: '',
    username: '',
    email: '',
    phoneNumber: '',
    password: '',
  });

  const loadProfile = useCallback(async () => {
    try {
      setLoading(true);
      const profileRes = await api.getProfile();
      setProfile(profileRes.data);
      setForm({
        name: profileRes.data.name,
        username: profileRes.data.username,
        email: profileRes.data.email,
        phoneNumber: profileRes.data.phoneNumber,
        password: '',
      });
    } catch (err) {
      showToast('Load Failed', err.message, 'error');
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  const loadUsers = useCallback(async () => {
    try {
      setUsersLoading(true);
      setUsersError('');
      const usersRes = await api.getUsers({ includeArchived: String(showArchived) });
      setUsers(usersRes.data);
    } catch (err) {
      setUsers([]);
      setUsersError(err.message || 'Unable to load staff list.');
      showToast('Staff List Failed', err.message, 'error');
    } finally {
      setUsersLoading(false);
    }
  }, [showArchived, showToast]);

  useEffect(() => {
    loadProfile();
  }, [loadProfile]);

  useEffect(() => {
    loadUsers();
  }, [loadUsers]);

  useEffect(() => {
    setUsersPage(1);
  }, [showArchived]);

  useEffect(() => {
    const lastPage = Math.max(1, Math.ceil(users.length / STAFF_PAGE_SIZE));
    setUsersPage((current) => Math.min(current, lastPage));
  }, [users.length]);

  useEffect(() => {
    const unsubscribeAdmin = subscribeRealtime('admin:changed', () => {
      loadUsers();
      loadProfile();
    });
    const unsubscribeAuth = subscribeRealtime('auth:updated', () => {
      loadUsers();
      loadProfile();
    });

    return () => {
      unsubscribeAdmin();
      unsubscribeAuth();
    };
  }, [loadProfile, loadUsers]);

  const handleSaveProfile = async () => {
    try {
      setSaving(true);
      const payload = {
        name: form.name.trim(),
        username: form.username.trim(),
        email: form.email.trim(),
        phoneNumber: form.phoneNumber.trim(),
      };
      if (form.password.trim()) payload.password = form.password;
      const result = await api.updateProfile(payload);
      setProfile(result.data);
      await refreshAdmin();
      setEditing(false);
      setForm((prev) => ({ ...prev, password: '' }));
      showToast('Profile Updated', 'Your administrator profile has been saved.');
    } catch (err) {
      showToast('Save Failed', err.message, 'error');
    } finally {
      setSaving(false);
    }
  };

  useEffect(() => {
    if (!showLogoutConfirm) return undefined;
    const onKeyDown = (e) => {
      if (e.key === 'Escape') setShowLogoutConfirm(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [showLogoutConfirm]);

  const handleLogout = () => {
    setShowLogoutConfirm(false);
    logout();
    navigate('/login');
  };

  const handleCancelEdit = () => {
    setEditing(false);
    setForm({
      name: profile?.name || '',
      username: profile?.username || '',
      email: profile?.email || '',
      phoneNumber: profile?.phoneNumber || '',
      password: '',
    });
  };

  const usersTotalPages = Math.max(1, Math.ceil(users.length / STAFF_PAGE_SIZE));
  const pagedUsers = users.slice((usersPage - 1) * STAFF_PAGE_SIZE, usersPage * STAFF_PAGE_SIZE);

  const getUserBranchLabel = (user) =>
    user.branchName || (isAdministratorRole(user.role) ? 'All Branches' : '—');

  const logoutButton = (
    <div className="mt-3 pt-3 border-t border-slate-100 flex flex-col sm:flex-row sm:justify-end gap-2">
      <button
        type="button"
        onClick={() => setShowLogoutConfirm(true)}
        className="w-full sm:w-auto self-start inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl text-sm font-bold text-white bg-slate-800 hover:bg-slate-900 transition"
      >
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="h-4 w-4" aria-hidden="true">
          <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
          <polyline points="16 17 21 12 16 7" />
          <line x1="21" y1="12" x2="9" y2="12" />
        </svg>
        Logout
      </button>
    </div>
  );

  if (loading && !profile) {
    return <PageSkeleton variant="profile" label="Loading admin profile" />;
  }

  return (
    <div className="space-y-8">
      <section className="bg-white rounded-2xl border border-slate-200 shadow-sm p-6">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 mb-6">
          <div>
            <h1 className="text-2xl font-black text-slate-900">Administrator Profile</h1>
            <p className="text-sm text-slate-500 mt-1">Manage your account details and staff users.</p>
          </div>
          {!isMobile && logoutButton}
        </div>

        <div className="flex flex-col md:flex-row gap-6">
          <div className="flex flex-col items-center md:w-64 shrink-0">
            <div className="flex h-44 w-44 md:h-52 md:w-52 items-center justify-center rounded-full bg-red-50 border-4 border-white shadow-md ring-1 ring-slate-200">
              <svg
                viewBox="0 0 24 24"
                fill="currentColor"
                className="h-28 w-28 md:h-36 md:w-36 text-red-600"
                aria-hidden="true"
              >
                <path d="M12 12a5 5 0 1 0 0-10 5 5 0 0 0 0 10Zm0 2c-4.42 0-8 2.24-8 5v1a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-1c0-2.76-3.58-5-8-5Z" />
              </svg>
            </div>
            <p className="mt-4 text-center text-lg font-black text-slate-900 break-words">{profile?.name || '—'}</p>
            <span className="mt-1 inline-flex rounded-lg bg-red-50 px-2.5 py-0.5 text-xs font-bold uppercase tracking-wide text-red-600">
              {formatRoleLabel(profile?.role)}
            </span>
          </div>

        <div className="flex-1 grid grid-cols-1 md:grid-cols-2 gap-4 content-start">
          {editing ? (
            <>
              <ProfileField label="Full Name" htmlFor="admin-name">
                <input
                  id="admin-name"
                  type="text"
                  value={form.name}
                  onChange={(e) => setForm((prev) => ({ ...prev, name: e.target.value }))}
                  className="w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-red-500/30 focus:border-red-500"
                />
              </ProfileField>
              <ProfileField label="Username" htmlFor="admin-username">
                <input
                  id="admin-username"
                  type="text"
                  value={form.username}
                  onChange={(e) => setForm((prev) => ({ ...prev, username: e.target.value }))}
                  className="w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-red-500/30 focus:border-red-500"
                />
              </ProfileField>
              <ProfileField label="Email" htmlFor="admin-email">
                <input
                  id="admin-email"
                  type="email"
                  value={form.email}
                  onChange={(e) => setForm((prev) => ({ ...prev, email: e.target.value }))}
                  className="w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-red-500/30 focus:border-red-500"
                />
              </ProfileField>
              <ProfileField label="Phone Number" htmlFor="admin-phone">
                <input
                  id="admin-phone"
                  type="tel"
                  value={form.phoneNumber}
                  onChange={(e) => setForm((prev) => ({ ...prev, phoneNumber: e.target.value }))}
                  className="w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-red-500/30 focus:border-red-500"
                />
              </ProfileField>
              <div className="md:col-span-2">
                <PasswordField
                  id="admin-password"
                  label="New Password (optional)"
                  value={form.password}
                  onChange={(e) => setForm((prev) => ({ ...prev, password: e.target.value }))}
                  placeholder="Leave blank to keep current password"
                />
              </div>
            </>
          ) : (
            <>
              <ProfileField label="Full Name" value={profile?.name} htmlFor="admin-name-ro" />
              <ProfileField label="Username" value={profile?.username} htmlFor="admin-username-ro" />
              <ProfileField label="Email" value={profile?.email} htmlFor="admin-email-ro" />
              <ProfileField label="Phone Number" value={profile?.phoneNumber} htmlFor="admin-phone-ro" />
              <ProfileField label="Role" value={formatRoleLabel(profile?.role)} htmlFor="admin-role-ro" />
              <MaskedPasswordField id="admin-password-ro" />
            </>
          )}
        </div>
        </div>

        <div className="mt-6 pt-3 border-t border-slate-100 flex flex-col sm:flex-row sm:justify-end gap-2">
          {!editing ? (
            <button
              type="button"
              onClick={() => setEditing(true)}
              className="w-full sm:w-auto px-5 py-2.5 rounded-xl text-sm font-bold text-white bg-red-600 hover:bg-red-700 transition"
            >
              Edit Profile
            </button>
          ) : (
            <div className="flex w-full sm:w-auto gap-2">
              <button
                type="button"
                onClick={handleCancelEdit}
                className="flex-1 sm:flex-none px-4 py-2.5 rounded-xl text-sm font-bold text-slate-600 bg-slate-100 hover:bg-slate-200"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleSaveProfile}
                disabled={saving}
                className="flex-1 sm:flex-none px-4 py-2.5 rounded-xl text-sm font-bold text-white bg-green-600 hover:bg-green-700 disabled:opacity-50"
              >
                <ButtonLabel loading={saving} loadingText="Saving…">Save Profile</ButtonLabel>
              </button>
            </div>
          )}
          {isMobile && logoutButton}
        </div>
      </section>

      <section className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
        <div className="p-6 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div>
            <h2 className="text-lg font-black text-slate-900">Management Staff List</h2>
            <p className="text-sm text-slate-500 mt-1">View and manage portal staff accounts.</p>
          </div>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => setShowArchived(false)}
              className={`text-xs font-bold px-4 py-2.5 rounded-lg ${!showArchived ? 'bg-red-50 text-red-600' : 'bg-slate-100 text-slate-600'}`}
            >
              Active
            </button>
            <button
              type="button"
              onClick={() => setShowArchived(true)}
              className={`text-xs font-bold px-4 py-2.5 rounded-lg ${showArchived ? 'bg-red-50 text-red-600' : 'bg-slate-100 text-slate-600'}`}
            >
              Archived
            </button>
            {isAdministratorRole(profile?.role) && (
              <button
                type="button"
                onClick={() => setShowAddModal(true)}
                className="self-start px-4 py-2.5 rounded-xl text-sm font-bold text-white bg-red-600 hover:bg-red-700"
              >
                <div className="flex items-center justify-center gap-2">
                <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="2" className="h-4 w-4" aria-hidden="true">
                    <path d="M10 4v12M4 10h12" strokeLinecap="round" />
                </svg> 
                Add Member
                </div>
              </button>
            )}
          </div>
        </div>

        {isMobile ? (
          <div className="divide-y divide-slate-200">
            {usersLoading ? (
              <ListSkeleton rows={4} bordered={false} />
            ) : usersError ? (
              <p className="p-4 text-center text-sm text-red-500">{usersError}</p>
            ) : users.length === 0 ? (
              <p className="p-4 text-center text-sm text-slate-400">No {showArchived ? 'archived' : 'active'} staff found.</p>
            ) : (
              pagedUsers.map((user) => (
                <button
                  key={user.adminId}
                  type="button"
                  onClick={() => setViewUserId(user.adminId)}
                  className="block w-full bg-white px-4 py-3 text-left active:bg-slate-50"
                >
                  <div className="flex items-center justify-between gap-3">
                    <span className="font-bold text-slate-800">{user.name}</span>
                    <span className="inline-flex rounded-lg bg-slate-100 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-slate-700">
                      {formatRoleLabel(user.role)}
                    </span>
                  </div>
                  <div className="mt-2 flex items-center justify-between gap-3 text-[11px]">
                    <span className="text-slate-500">{user.username}</span>
                    <span className="font-bold text-green-600">{getUserBranchLabel(user)}</span>
                  </div>
                </button>
              ))
            )}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="min-w-full text-sm">
              <thead className="bg-red-600 text-left text-xs font-bold uppercase tracking-wide text-white">
                <tr>
                  <th className="px-4 py-3">Full Name</th>
                  <th className="px-4 py-3">Username</th>
                  <th className="px-4 py-3">Branch</th>
                  <th className="px-4 py-3">Role</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {usersLoading ? (
                  <TableRowsSkeleton rows={4} cols={4} />
                ) : usersError ? (
                  <tr>
                    <td colSpan={4} className="px-4 py-8 text-center text-red-500">
                      {usersError}
                    </td>
                  </tr>
                ) : users.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="px-4 py-8 text-center text-slate-400">
                      No {showArchived ? 'archived' : 'active'} staff found.
                    </td>
                  </tr>
                ) : (
                  pagedUsers.map((user) => (
                    <tr
                      key={user.adminId}
                      onClick={() => setViewUserId(user.adminId)}
                      className="cursor-pointer hover:bg-slate-50/80"
                    >
                      <td className="px-4 py-3 font-semibold text-slate-900">{user.name}</td>
                      <td className="px-4 py-3 text-slate-600">{user.username}</td>
                      <td className="px-4 py-3 font-semibold text-green-600">{getUserBranchLabel(user)}</td>
                      <td className="px-4 py-3">
                        <span className="inline-flex px-2 py-0.5 rounded-lg text-xs font-bold bg-slate-100 text-slate-700">
                          {formatRoleLabel(user.role)}
                        </span>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        )}

        {!usersLoading && !usersError && (
          <TablePagination
            page={usersPage}
            totalPages={usersTotalPages}
            totalItems={users.length}
            pageSize={STAFF_PAGE_SIZE}
            onPageChange={setUsersPage}
          />
        )}
      </section>

      <section className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
        <BranchesPage embedded refreshKey={branchesRefreshKey} onChanged={loadUsers} />
      </section>

      {isAdministratorRole(profile?.role) && (
        <section className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
          <AuditLogsSection />
        </section>
      )}


      {viewUserId && (
        <ViewUserModal
          userId={viewUserId}
          branchName={users.find((u) => u.adminId === viewUserId)?.branchName || null}
          onClose={() => setViewUserId(null)}
          onUpdated={() => {
            loadUsers();
            loadProfile();
            setBranchesRefreshKey((k) => k + 1);
          }}
        />
      )}
      {showLogoutConfirm && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 motion-safe:animate-modal-backdrop-in"
          onClick={() => setShowLogoutConfirm(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="logout-confirm-title"
            className="w-full max-w-sm rounded-2xl border border-slate-200 bg-white p-6 shadow-xl motion-safe:animate-modal-panel-in"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex flex-col items-center text-center">
              <div className="flex h-12 w-12 items-center justify-center rounded-full bg-red-50 text-red-600">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="h-6 w-6" aria-hidden="true">
                  <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
                  <polyline points="16 17 21 12 16 7" />
                  <line x1="21" y1="12" x2="9" y2="12" />
                </svg>
              </div>
              <h2 id="logout-confirm-title" className="mt-4 text-lg font-black text-slate-900">Log out?</h2>
              <p className="mt-1 text-sm text-slate-500">Are you sure you want to log out of the RCLPG Portal?</p>
            </div>
            <div className="mt-6 flex flex-col-reverse sm:flex-row gap-2">
              <button
                type="button"
                onClick={() => setShowLogoutConfirm(false)}
                className="flex-1 px-4 py-2.5 rounded-xl text-sm font-bold text-slate-600 bg-slate-100 hover:bg-slate-200"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleLogout}
                autoFocus
                className="flex-1 px-4 py-2.5 rounded-xl text-sm font-bold text-white bg-red-600 hover:bg-red-700"
              >
                Logout
              </button>
            </div>
          </div>
        </div>
      )}
      {showAddModal && (
        <AddMemberModal
          onClose={() => setShowAddModal(false)}
          onCreated={() => {
            setShowAddModal(false);
            loadUsers();
            setBranchesRefreshKey((k) => k + 1);
          }}
        />
      )}
    </div>
  );
}
