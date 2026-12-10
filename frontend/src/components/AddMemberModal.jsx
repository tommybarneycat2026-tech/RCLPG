import { useEffect, useRef, useState } from 'react';
import Modal from './Modal';
import { api } from '../api/client';
import { ButtonLabel } from './ui/ButtonSpinner';

const ALL_BRANCHES = 'all';

export default function AddMemberModal({ onClose, onCreated }) {
  const [form, setForm] = useState({
    name: '',
    username: '',
    email: '',
    phoneNumber: '',
    role: 'Staff',
    password: '',
    confirmPassword: '',
    branchId: '',
  });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [branches, setBranches] = useState([]);
  const firstFieldRef = useRef(null);

  useEffect(() => {
    // focus first field for accessibility
    firstFieldRef.current?.focus();
  }, []);

  useEffect(() => {
    api.getBranches().then((r) => setBranches(r.data || [])).catch(() => setBranches([]));
  }, []);

  const validate = () => {
    if (!form.name.trim()) return 'Full name is required.';
    if (!form.username.trim()) return 'Username is required.';
    if (!form.email.trim()) return 'Email is required.';
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(form.email)) return 'Email is invalid.';
    if (!form.role) return 'Role is required.';
    if (!form.password) return 'Password is required.';
    if (form.password !== form.confirmPassword) return 'Passwords do not match.';
    if (!form.branchId) return 'Please select a branch, or choose All Branches.';
    return null;
  };

  const handleSubmit = async () => {
    setError('');
    const v = validate();
    if (v) return setError(v);
    try {
      setLoading(true);
      const payload = {
        name: form.name.trim(),
        username: form.username.trim(),
        email: form.email.trim(),
        phoneNumber: form.phoneNumber.trim() || null,
        role: form.role,
        password: form.password,
        // "All Branches" is stored as no assigned branch.
        branchId: form.branchId && form.branchId !== ALL_BRANCHES ? form.branchId : null,
      };
      await api.createUser(payload);
      onCreated?.();
      onClose();
    } catch (err) {
      setError(err.message || 'Failed to create member.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <Modal
      title="Create New Member"
      onClose={onClose}
      footer={
        <>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl text-sm font-bold text-slate-600 bg-slate-100 hover:bg-slate-200"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={handleSubmit}
            disabled={loading}
            className="px-4 py-2 rounded-xl text-sm font-bold text-white bg-red-600 hover:bg-red-700 disabled:opacity-50"
          >
            
            <ButtonLabel loading={loading} loadingText="Creating…">Create Member</ButtonLabel>
          </button>
        </>
      }
    >
      <div className="space-y-4">
        {error && <div className="text-sm text-red-500">{error}</div>}
        <div>
          <label className="text-sm font-bold text-slate-700">Full Name</label>
          <input
            ref={firstFieldRef}
            type="text"
            value={form.name}
            onChange={(e) => setForm((p) => ({ ...p, name: e.target.value }))}
            className="w-full rounded-xl border border-slate-200 px-3 py-2 mt-1 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/30"
            aria-label="Full name"
          />
        </div>
        <div>
          <label className="text-sm font-bold text-slate-700">Username</label>
          <input
            type="text"
            value={form.username}
            onChange={(e) => setForm((p) => ({ ...p, username: e.target.value }))}
            className="w-full rounded-xl border border-slate-200 px-3 py-2 mt-1 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/30"
            aria-label="Username"
          />
        </div>
        <div>
          <label className="text-sm font-bold text-slate-700">Email</label>
          <input
            type="email"
            value={form.email}
            onChange={(e) => setForm((p) => ({ ...p, email: e.target.value }))}
            className="w-full rounded-xl border border-slate-200 px-3 py-2 mt-1 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/30"
            aria-label="Email"
          />
        </div>
        <div>
          <label className="text-sm font-bold text-slate-700">Phone Number (optional)</label>
          <input
            type="tel"
            value={form.phoneNumber}
            onChange={(e) => setForm((p) => ({ ...p, phoneNumber: e.target.value }))}
            className="w-full rounded-xl border border-slate-200 px-3 py-2 mt-1 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/30"
            aria-label="Phone number"
          />
        </div>
        <div>
          <label className="text-sm font-bold text-slate-700">Role</label>
          <select
            value={form.role}
            onChange={(e) => setForm((p) => ({ ...p, role: e.target.value }))}
            className="w-full rounded-xl border border-slate-200 px-3 py-2 mt-1 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/30"
            aria-label="Role"
          >
            <option>Staff</option>
            <option>Admin</option>
          </select>
        </div>
        <div>
          <label className="text-sm font-bold text-slate-700">Password</label>
          <input
            type="password"
            value={form.password}
            onChange={(e) => setForm((p) => ({ ...p, password: e.target.value }))}
            className="w-full rounded-xl border border-slate-200 px-3 py-2 mt-1 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/30"
            aria-label="Password"
          />
        </div>
        <div>
          <label className="text-sm font-bold text-slate-700">Confirm Password</label>
          <input
            type="password"
            value={form.confirmPassword}
            onChange={(e) => setForm((p) => ({ ...p, confirmPassword: e.target.value }))}
            className="w-full rounded-xl border border-slate-200 px-3 py-2 mt-1 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/30"
            aria-label="Confirm password"
          />
        </div>
        <div>
          <label className="text-sm font-bold text-slate-700">Branch</label>
          <select
            value={form.branchId}
            onChange={(e) => setForm((p) => ({ ...p, branchId: e.target.value }))}
            className="w-full rounded-xl border border-slate-200 px-3 py-2 mt-1 text-sm"
            aria-label="Branch"
          >
            <option value="">Select branch</option>
            <option value={ALL_BRANCHES}>All Branches</option>
            {branches.map((branch) => (
              <option key={branch.branch_id} value={branch.branch_id}>
                {branch.name}
              </option>
            ))}
          </select>
        </div>
      </div>
    </Modal>
  );
}
