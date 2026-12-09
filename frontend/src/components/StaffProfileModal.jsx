import { useCallback, useEffect, useState } from 'react';
import { api } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import Modal from './Modal';
import { ModalBodySkeleton } from './ui/skeletons';
import { modalLabelClass, modalFieldClass, modalSecondaryButtonClass } from './formStyles';
import { formatRoleLabel } from '../utils/roles';
import { formatDateLocale } from '../utils/dates';
import { ButtonLabel } from './ui/ButtonSpinner';

// Styled after the User Details / Edit User modals (ViewUserModal).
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

export default function StaffProfileModal({ onClose, onLogout }) {
  const { refreshAdmin, branches } = useAuth();
  const { showToast } = useToast();
  const [profile, setProfile] = useState(null);
  const [editing, setEditing] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [form, setForm] = useState({ name: '', password: '' });

  const loadProfile = useCallback(async () => {
    try {
      setLoading(true);
      const result = await api.getProfile();
      setProfile(result.data);
      setForm({ name: result.data.name, password: '' });
    } catch (err) {
      showToast('Load Failed', err.message, 'error');
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  useEffect(() => {
    loadProfile();
  }, [loadProfile]);

  const handleSave = async () => {
    try {
      setSaving(true);
      const payload = { name: form.name.trim() };
      if (form.password.trim()) payload.password = form.password;
      const result = await api.updateProfile(payload);
      setProfile((prev) => ({ ...prev, ...result.data, branchName: result.data?.branchName ?? prev?.branchName }));
      await refreshAdmin();
      setEditing(false);
      setShowPassword(false);
      setForm((prev) => ({ ...prev, password: '' }));
      showToast('Profile Updated', 'Your profile has been saved.');
    } catch (err) {
      showToast('Save Failed', err.message, 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleCancel = () => {
    setEditing(false);
    setShowPassword(false);
    setForm({ name: profile?.name || '', password: '' });
  };

  const branchLabel = profile?.branchName
    || branches?.find((branch) => branch.branch_id === profile?.branchId)?.name
    || '';

  if (editing) {
    return (
      <Modal key="edit-profile" open={true} title="Edit Profile" onClose={handleCancel} size="compact" compact>
        <form
          className="space-y-3"
          onSubmit={(e) => {
            e.preventDefault();
            handleSave();
          }}
        >
          <div>
            <label htmlFor="staff-name" className={modalLabelClass}>Full Name</label>
            <input
              id="staff-name"
              type="text"
              value={form.name}
              onChange={(e) => setForm((prev) => ({ ...prev, name: e.target.value }))}
              className={modalFieldClass}
              required
            />
          </div>
          <div>
            <label htmlFor="staff-password" className={modalLabelClass}>New Password (optional)</label>
            <div className="relative">
              <input
                id="staff-password"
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
            <button
              type="submit"
              disabled={saving || !form.name.trim()}
              className="rounded-lg bg-red-600 px-4 py-2 text-sm font-bold text-white hover:bg-red-700 disabled:opacity-50"
            >
              <ButtonLabel loading={saving} loadingText="Saving...">Save Changes</ButtonLabel>
            </button>
          </div>
        </form>
      </Modal>
    );
  }

  return (
    <Modal key="my-profile" open={true} title="My Profile" onClose={onClose} size="lg" compact>
      {loading ? (
        <ModalBodySkeleton withHeader fields={6} label="Loading profile" />
      ) : (
        <>
          <div className="mb-4 flex items-center gap-3 border-b border-slate-100 pb-4">
            <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-full bg-red-50 ring-1 ring-slate-200">
              <svg viewBox="0 0 24 24" fill="currentColor" className="h-8 w-8 text-red-600" aria-hidden="true">
                <path d="M12 12a5 5 0 1 0 0-10 5 5 0 0 0 0 10Zm0 2c-4.42 0-8 2.24-8 5v1a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-1c0-2.76-3.58-5-8-5Z" />
              </svg>
            </div>
            <div className="min-w-0">
              <p className="truncate text-base font-black text-slate-900">{profile?.name || '-'}</p>
              <span className="mt-0.5 inline-flex rounded-lg bg-red-50 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-red-600">
                {formatRoleLabel(profile?.role)}
              </span>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-x-6 gap-y-3 sm:grid-cols-2">
            <DetailItem label="Full Name" value={profile?.name} />
            <DetailItem label="Username" value={profile?.username} />
            <DetailItem label="Email" value={profile?.email} />
            <DetailItem label="Phone Number" value={profile?.phoneNumber} />
            <DetailItem label="Role" value={formatRoleLabel(profile?.role)} />
            <DetailItem label="Password" value="••••••••" />
            <DetailItem label="Date Added" value={profile?.createdAt ? formatDateLocale(profile.createdAt) : ''} />
            <DetailItem label="Branch" value={branchLabel} accent={Boolean(branchLabel)} />
          </div>

          <div className="mt-4 flex gap-2">
            {onLogout && (
              <button
                type="button"
                onClick={onLogout}
                className="hidden xl:inline-flex items-center rounded-xl bg-slate-800 px-4 py-2 text-sm font-semibold text-white hover:bg-slate-900"
              >
                Logout
              </button>
            )}
            <div className="flex flex-1 justify-end gap-2">
              <button type="button" onClick={onClose} className={modalSecondaryButtonClass}>
                Close
              </button>
              <button
                type="button"
                onClick={() => setEditing(true)}
                className="flex items-center gap-2 rounded-xl bg-red-600 px-5 py-2 text-sm font-semibold text-white hover:bg-red-700"
              >
                Edit Profile
              </button>
            </div>
          </div>
        </>
      )}
    </Modal>
  );
}
