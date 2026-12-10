import { useCallback, useEffect, useState } from 'react';
import { api } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import Modal from './Modal';
import { ModalBodySkeleton } from './ui/skeletons';
import { modalLabelClass, modalFieldClass, modalSecondaryButtonClass, modalSuccessButtonClass } from './formStyles';
import { formatRoleLabel } from '../utils/roles';
import { formatDateLocale } from '../utils/dates';
import { ButtonLabel } from './ui/ButtonSpinner';

// "All Branches" is stored as no assigned branch (branch_id = NULL).
const ALL_BRANCHES = 'all';

// Styled after the Customer Details / Edit Customer modals on the Customer & Sales Log page.
function DetailItem({ label, value, accent = false }) {
  return (
    <div>
      <p className="mb-1 text-xs font-semibold uppercase text-slate-500">{label}</p>
      <p className={accent ? 'text-sm text-green-600 font-bold' : 'text-sm text-slate-700 break-words'}>
        {value || '-'}
      </p>
    </div>
  );
}

export default function ViewUserModal({ userId, branchName, onClose, onUpdated }) {
  const { admin: currentAdmin } = useAuth();
  const { showToast } = useToast();
  const [user, setUser] = useState(null);
  const [editing, setEditing] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [branches, setBranches] = useState([]);
  const [form, setForm] = useState({
    name: '',
    username: '',
    email: '',
    phoneNumber: '',
    branchId: ALL_BRANCHES,
    password: '',
  });

  useEffect(() => {
    api.getBranches().then((r) => setBranches(r.data || [])).catch(() => setBranches([]));
  }, []);

  const loadUser = useCallback(async () => {
    try {
      setLoading(true);
      const result = await api.getUser(userId);
      setUser(result.data);
      setForm({
        name: result.data.name,
        username: result.data.username,
        email: result.data.email,
        phoneNumber: result.data.phoneNumber,
        branchId: result.data.branchId || ALL_BRANCHES,
        password: '',
      });
    } catch (err) {
      showToast('Load Failed', err.message, 'error');
      onClose();
    } finally {
      setLoading(false);
    }
  }, [userId, showToast, onClose]);

  useEffect(() => {
    loadUser();
  }, [loadUser]);

  const handleSave = async () => {
    try {
      setSaving(true);
      const payload = {
        name: form.name.trim(),
        username: form.username.trim(),
        email: form.email.trim(),
        phoneNumber: form.phoneNumber.trim(),
        branchId: form.branchId && form.branchId !== ALL_BRANCHES ? form.branchId : null,
      };
      if (form.password.trim()) payload.password = form.password;
      const result = await api.updateUser(userId, payload);
      setUser(result.data);
      setEditing(false);
      setShowPassword(false);
      setForm((prev) => ({ ...prev, password: '' }));
      onUpdated?.();
      showToast('User Updated', 'Staff record saved successfully.');
    } catch (err) {
      showToast('Save Failed', err.message, 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    try {
      setDeleting(true);
      await api.deleteUser(userId);
      onUpdated?.();
      onClose();
      showToast('User Deleted', 'Staff account has been deleted.');
    } catch (err) {
      showToast('Delete Failed', err.message, 'error');
    } finally {
      setDeleting(false);
      setConfirmDelete(false);
    }
  };

  const handleCancel = () => {
    setEditing(false);
    setShowPassword(false);
    setForm({
      name: user?.name || '',
      username: user?.username || '',
      email: user?.email || '',
      phoneNumber: user?.phoneNumber || '',
      branchId: user?.branchId || ALL_BRANCHES,
      password: '',
    });
  };

  const isSelf = currentAdmin?.adminId === userId;
  const isArchived = user?.status === 'Archived';
  // Resolve from the user's current branchId so the label reflects edits immediately.
  const resolvedBranchName = user
    ? (user.branchId
      ? branches.find((b) => b.branch_id === user.branchId)?.name || user.branchName || branchName
      : null)
    : branchName;
  const branchLabel = resolvedBranchName || 'All Branches';

  if (confirmDelete) {
    return (
      <Modal key="delete-user" open={true} onClose={() => setConfirmDelete(false)} centered>
        <div>
          <h3 className="text-lg font-bold text-slate-900 mb-4">Delete User</h3>
          <p className="text-sm text-slate-500 mb-6">
            Delete <span className="font-semibold text-slate-700">{user?.name}</span>? This cannot be undone.
          </p>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setConfirmDelete(false)} className={modalSecondaryButtonClass}>
              Cancel
            </button>
            <button
              type="button"
              onClick={handleDelete}
              disabled={deleting}
              className="rounded-xl bg-red-600 px-4 py-2 text-sm font-bold text-white hover:bg-red-700 disabled:opacity-50"
            >
              <ButtonLabel loading={deleting} loadingText="Deleting...">Delete</ButtonLabel>
            </button>
          </div>
        </div>
      </Modal>
    );
  }

  if (editing) {
    return (
      <Modal key="edit-user" open={true} title="Edit User" onClose={handleCancel} size="compact" compact>
        <form
          className="space-y-3"
          onSubmit={(e) => {
            e.preventDefault();
            handleSave();
          }}
        >
          <div>
            <label htmlFor="view-user-name" className={modalLabelClass}>Full Name</label>
            <input
              id="view-user-name"
              type="text"
              value={form.name}
              onChange={(e) => setForm((prev) => ({ ...prev, name: e.target.value }))}
              className={modalFieldClass}
            />
          </div>
          <div>
            <label htmlFor="view-user-username" className={modalLabelClass}>Username</label>
            <input
              id="view-user-username"
              type="text"
              value={form.username}
              onChange={(e) => setForm((prev) => ({ ...prev, username: e.target.value }))}
              className={modalFieldClass}
            />
          </div>
          <div>
            <label htmlFor="view-user-email" className={modalLabelClass}>Email</label>
            <input
              id="view-user-email"
              type="email"
              value={form.email}
              onChange={(e) => setForm((prev) => ({ ...prev, email: e.target.value }))}
              className={modalFieldClass}
            />
          </div>
          <div>
            <label htmlFor="view-user-phone" className={modalLabelClass}>Phone Number</label>
            <input
              id="view-user-phone"
              type="tel"
              value={form.phoneNumber}
              onChange={(e) => setForm((prev) => ({ ...prev, phoneNumber: e.target.value }))}
              className={modalFieldClass}
            />
          </div>
          <div>
            <label htmlFor="view-user-branch" className={modalLabelClass}>Branch</label>
            <select
              id="view-user-branch"
              value={form.branchId}
              onChange={(e) => setForm((prev) => ({ ...prev, branchId: e.target.value }))}
              className={modalFieldClass}
            >
              <option value={ALL_BRANCHES}>All Branches</option>
              {branches.map((branch) => (
                <option key={branch.branch_id} value={branch.branch_id}>
                  {branch.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="view-user-password" className={modalLabelClass}>New Password (optional)</label>
            <div className="relative">
              <input
                id="view-user-password"
                type={showPassword ? 'text' : 'password'}
                value={form.password}
                onChange={(e) => setForm((prev) => ({ ...prev, password: e.target.value }))}
                placeholder="Leave blank to keep current password"
                autoComplete="new-password"
                className={`${modalFieldClass} pr-16`}
              />
              <button
                type="button"
                onClick={() => setShowPassword((v) => !v)}
                className="absolute inset-y-0 right-2 my-auto h-7 rounded-lg px-2 text-xs font-bold text-slate-500 hover:bg-slate-100"
              >
                {showPassword ? 'Hide' : 'Show'}
              </button>
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-3">
            <button type="button" onClick={handleCancel} className={modalSecondaryButtonClass}>
              Cancel
            </button>
            <button type="submit" disabled={saving} className="rounded-lg bg-red-600 px-4 py-2 text-sm font-bold text-white hover:bg-red-700 disabled:opacity-50">
              <ButtonLabel loading={saving} loadingText="Saving...">Save Changes</ButtonLabel>
            </button>
          </div>
        </form>
      </Modal>
    );
  }

  return (
    <Modal key="user-details" open={true} title="User Details" onClose={onClose} size="lg" compact>
      {loading ? (
        <ModalBodySkeleton fields={8} label="Loading user" />
      ) : (
        <>
          <div className="grid grid-cols-1 gap-x-6 gap-y-3 sm:grid-cols-2">
            <DetailItem label="Full Name" value={user?.name} />
            <DetailItem label="Username" value={user?.username} />
            <DetailItem label="Email" value={user?.email} />
            <DetailItem label="Phone Number" value={user?.phoneNumber} />
            <DetailItem label="Role" value={formatRoleLabel(user?.role)} />
            <DetailItem label="Status" value={isArchived ? 'Archived' : 'Active'} />
            <DetailItem label="Date Added" value={user?.createdAt ? formatDateLocale(user.createdAt) : ''} />
            <DetailItem label="Branch" value={branchLabel} accent={Boolean(branchLabel)} />
          </div>

          {!isArchived && (
            <div className="mt-4 flex justify-end gap-2">
              {user?.status === 'Active' && !isSelf && (
                <button
                  type="button"
                  onClick={() => setConfirmDelete(true)}
                  className="flex items-center gap-2 rounded-xl bg-red-600 px-4 py-2 text-sm font-semibold text-white hover:bg-red-700"
                >
                  Delete
                </button>
              )}
              <button
                type="button"
                onClick={() => setEditing(true)}
                className="flex items-center gap-2 rounded-xl bg-green-600 px-5 py-2 text-sm font-semibold text-white hover:bg-green-700"
              >
                Edit
              </button>
            </div>
          )}
        </>
      )}
    </Modal>
  );
}
