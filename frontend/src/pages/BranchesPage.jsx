import { useCallback, useEffect, useState } from 'react';
import { api } from '../api/client';
import { useToast } from '../context/ToastContext';
import { useAuth } from '../context/AuthContext';
import Modal from '../components/Modal';
import useIsMobile from '../hooks/useIsMobile';
import TablePagination from '../components/TablePagination';
import { ListSkeleton, TableRowsSkeleton } from '../components/ui/skeletons';

const BRANCHES_PAGE_SIZE = 10;
import { formatDateLocale } from '../utils/dates';
import { modalLabelClass, modalFieldClass, modalSecondaryButtonClass, modalSuccessButtonClass } from '../components/formStyles';
import { ButtonLabel } from '../components/ui/ButtonSpinner';

function DetailItem({ label, value, accent = false }) {
  return (
    <div>
      <p className="mb-1 text-xs font-semibold uppercase text-slate-500">{label}</p>
      <p className={accent ? 'text-sm text-green-600 font-bold' : 'text-sm text-slate-700 break-words'}>
        {value === null || value === undefined || value === '' ? '-' : value}
      </p>
    </div>
  );
}

function StatusBadge({ status }) {
  const active = status === 'active';
  return (
    <span className={`inline-flex rounded-lg px-2 py-0.5 text-xs font-bold capitalize ${active ? 'bg-green-50 text-green-700' : 'bg-slate-100 text-slate-500'}`}>
      {status}
    </span>
  );
}

function CountsCell({ branch }) {
  return (
    <div className="flex flex-wrap gap-1.5">
      <span className="inline-flex rounded-lg bg-blue-50 px-2 py-0.5 text-xs font-bold text-blue-700">
        {Number(branch.staff_count || 0)} Staff
      </span>
      <span className="inline-flex rounded-lg bg-amber-50 px-2 py-0.5 text-xs font-bold text-amber-700">
        {Number(branch.customer_count || 0)} Customers
      </span>
    </div>
  );
}

export default function BranchesPage({ embedded = false, refreshKey = 0, onChanged }) {
  const { showToast } = useToast();
  const { refreshBranches } = useAuth();
  const isMobile = useIsMobile();
  const [branches, setBranches] = useState([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [addModalOpen, setAddModalOpen] = useState(false);
  const [form, setForm] = useState({ name: '', location: '', status: 'active' });
  const [detailTarget, setDetailTarget] = useState(null);
  const [editTarget, setEditTarget] = useState(null);
  const [editForm, setEditForm] = useState({ name: '', location: '' });
  const [statusTarget, setStatusTarget] = useState(null);
  const [page, setPage] = useState(1);

  const totalPages = Math.max(1, Math.ceil(branches.length / BRANCHES_PAGE_SIZE));
  const pagedBranches = branches.slice((page - 1) * BRANCHES_PAGE_SIZE, page * BRANCHES_PAGE_SIZE);

  useEffect(() => {
    setPage((current) => Math.min(current, Math.max(1, Math.ceil(branches.length / BRANCHES_PAGE_SIZE))));
  }, [branches.length]);

  const load = useCallback(async () => {
    try {
      setLoading(true);
      const r = await api.getBranches();
      setBranches(r.data || []);
    } catch (e) {
      showToast('Branches Failed', e.message, 'error');
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  useEffect(() => {
    load();
  }, [load, refreshKey]);

  const add = async () => {
    if (!form.name.trim()) {
      showToast('Branch Name Required', 'Enter a branch name before saving.', 'error');
      return;
    }
    try {
      setSaving(true);
      await api.createBranch({ ...form, name: form.name.trim(), location: form.location.trim() });
      setForm({ name: '', location: '', status: 'active' });
      setAddModalOpen(false);
      await load();
      refreshBranches();
      showToast('Branch Added', 'Branch created successfully.');
    } catch (e) {
      showToast('Create Failed', e.message, 'error');
    } finally {
      setSaving(false);
    }
  };

  const saveEdit = async () => {
    if (!editForm.name.trim()) {
      showToast('Branch Name Required', 'Enter a branch name before saving.', 'error');
      return;
    }
    try {
      setSaving(true);
      await api.updateBranch(editTarget.branch_id, {
        name: editForm.name.trim(),
        location: editForm.location.trim(),
      });
      setEditTarget(null);
      await load();
      refreshBranches();
      onChanged?.();
      showToast('Branch Updated', 'Branch details saved successfully.');
    } catch (e) {
      showToast('Update Failed', e.message, 'error');
    } finally {
      setSaving(false);
    }
  };

  const confirmStatusChange = async () => {
    const nextStatus = statusTarget.status === 'active' ? 'inactive' : 'active';
    try {
      setSaving(true);
      await api.updateBranch(statusTarget.branch_id, { status: nextStatus });
      setStatusTarget(null);
      await load();
      refreshBranches();
      showToast(
        nextStatus === 'active' ? 'Branch Activated' : 'Branch Deactivated',
        `${statusTarget.name} is now ${nextStatus}.`
      );
    } catch (e) {
      showToast('Update Failed', e.message, 'error');
    } finally {
      setSaving(false);
    }
  };

  const openEdit = (branch) => {
    setDetailTarget(null);
    setEditTarget(branch);
    setEditForm({ name: branch.name || '', location: branch.location || '' });
  };

  const addButton = (
    <button
      type="button"
      onClick={() => setAddModalOpen(true)}
      className="self-start sm:self-auto rounded-xl bg-red-600 px-4 py-2.5 text-sm font-bold text-white hover:bg-red-700"
    >
      <div className="flex items-center justify-center gap-2">
      <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="2" className="h-4 w-4" aria-hidden="true">
        <path d="M10 4v12M4 10h12" strokeLinecap="round" />
      </svg> 
      Add Branch
      </div>
    </button>
  );

  return (
    <div className={embedded ? '' : 'space-y-6'}>
      <div className={`flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 ${embedded ? 'p-6 border-b border-slate-100' : ''}`}>
        {embedded ? (
          <div>
            <h2 className="text-lg font-black text-slate-900">Branches</h2>
            <p className="text-sm text-slate-500 mt-1">Create and manage branch locations.</p>
          </div>
        ) : (
          <div>
            <h1 className="text-2xl font-black text-slate-900">Branch Management</h1>
            <p className="text-sm text-slate-500">Create and manage branch locations.</p>
          </div>
        )}
        {addButton}
      </div>

      {isMobile ? (
        <div className={`divide-y divide-slate-200 ${embedded ? '' : 'overflow-hidden rounded-2xl border border-slate-200 bg-white'}`}>
          {loading ? (
            <ListSkeleton rows={3} bordered={false} />
          ) : branches.length === 0 ? (
            <p className="p-4 text-center text-sm text-slate-400">No branches found.</p>
          ) : (
            pagedBranches.map((b) => (
              <button
                key={b.branch_id}
                type="button"
                onClick={() => setDetailTarget(b)}
                className="block w-full bg-white px-4 py-3 text-left active:bg-slate-50"
              >
                <div className="flex items-center justify-between gap-3">
                  <span className="font-bold text-slate-800">{b.name}</span>
                  <StatusBadge status={b.status} />
                </div>
                <p className="mt-1 text-[11px] text-slate-500">{b.location || '—'}</p>
                <div className="mt-2">
                  <CountsCell branch={b} />
                </div>
              </button>
            ))
          )}
        </div>
      ) : (
        <div className={embedded ? 'overflow-x-auto' : 'bg-white border border-slate-200 rounded-2xl overflow-x-auto'}>
          <table className="min-w-full text-sm">
            <thead className="bg-red-600 text-left text-xs font-bold uppercase tracking-wide text-white">
              <tr>
                <th className="px-4 py-3">Name</th>
                <th className="px-4 py-3">Location</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3 text-center">Staff</th>
                <th className="px-4 py-3 text-center">Customers</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <TableRowsSkeleton rows={3} cols={5} />
              ) : branches.length === 0 ? (
                <tr><td colSpan="5" className="px-4 py-8 text-center text-slate-400">No branches found.</td></tr>
              ) : (
                pagedBranches.map((b) => (
                  <tr
                    key={b.branch_id}
                    onClick={() => setDetailTarget(b)}
                    className="cursor-pointer hover:bg-slate-50/80"
                  >
                    <td className="px-4 py-3 font-semibold text-slate-900">{b.name}</td>
                    <td className="px-4 py-3 text-slate-600">{b.location || '—'}</td>
                    <td className="px-4 py-3"><StatusBadge status={b.status} /></td>
                    <td className="px-4 py-3 text-center font-semibold text-slate-700">{Number(b.staff_count || 0)}</td>
                    <td className="px-4 py-3 text-center font-semibold text-slate-700">{Number(b.customer_count || 0)}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      )}

      {!loading && totalPages > 1 && (
        <div className={embedded ? '' : 'overflow-hidden rounded-2xl border border-slate-200'}>
          <TablePagination
            page={page}
            totalPages={totalPages}
            totalItems={branches.length}
            pageSize={BRANCHES_PAGE_SIZE}
            onPageChange={setPage}
          />
        </div>
      )}

      {detailTarget && (
        <Modal open={true} title="Branch Details" onClose={() => setDetailTarget(null)} size="lg" compact>
          <div className="grid grid-cols-1 gap-x-6 gap-y-3 sm:grid-cols-2">
            <DetailItem label="Name" value={detailTarget.name} />
            <DetailItem label="Location" value={detailTarget.location} />
            <DetailItem label="Status" value={detailTarget.status === 'active' ? 'Active' : 'Inactive'} accent={detailTarget.status === 'active'} />
            <DetailItem label="Date Added" value={detailTarget.created_at ? formatDateLocale(detailTarget.created_at) : ''} />
            <DetailItem label="Staff" value={Number(detailTarget.staff_count || 0)} />
            <DetailItem label="Customers" value={Number(detailTarget.customer_count || 0)} />
          </div>

          <div className="mt-4 flex justify-end gap-2">
            <button
              type="button"
              onClick={() => {
                setStatusTarget(detailTarget);
                setDetailTarget(null);
              }}
              className={`flex items-center gap-2 rounded-xl px-4 py-2 text-sm font-semibold text-white ${
                detailTarget.status === 'active' ? 'bg-yellow-500 hover:bg-yellow-600' : 'bg-blue-600 hover:bg-blue-700'
              }`}
            >
              {detailTarget.status === 'active' ? 'Deactivate' : 'Activate'}
            </button>
            <button
              type="button"
              onClick={() => openEdit(detailTarget)}
              className="flex items-center gap-2 rounded-xl bg-green-600 px-5 py-2 text-sm font-semibold text-white hover:bg-green-700"
            >
              Edit
            </button>
          </div>
        </Modal>
      )}

      <Modal
        open={Boolean(editTarget)}
        title="Edit Branch"
        onClose={() => { if (!saving) setEditTarget(null); }}
        size="compact"
        compact
      >
        <form
          className="space-y-3"
          onSubmit={(e) => {
            e.preventDefault();
            saveEdit();
          }}
        >
          <div>
            <label htmlFor="branch-edit-name" className={modalLabelClass}>Branch Name</label>
            <input
              id="branch-edit-name"
              type="text"
              value={editForm.name}
              onChange={(e) => setEditForm((prev) => ({ ...prev, name: e.target.value }))}
              className={modalFieldClass}
            />
          </div>
          <div>
            <label htmlFor="branch-edit-location" className={modalLabelClass}>Location</label>
            <input
              id="branch-edit-location"
              type="text"
              value={editForm.location}
              onChange={(e) => setEditForm((prev) => ({ ...prev, location: e.target.value }))}
              className={modalFieldClass}
            />
          </div>

          <div className="flex justify-end gap-2 pt-3">
            <button type="button" onClick={() => setEditTarget(null)} disabled={saving} className={modalSecondaryButtonClass}>
              Cancel
            </button>
            <button type="submit" disabled={saving} className="rounded-lg bg-red-600 px-4 py-2 text-sm font-bold text-white hover:bg-red-700 disabled:opacity-50">
              <ButtonLabel loading={saving} loadingText="Saving...">Save Changes</ButtonLabel>
            </button>
          </div>
        </form>
      </Modal>

      <Modal open={Boolean(statusTarget)} onClose={() => { if (!saving) setStatusTarget(null); }}>
        <div>
          <h3 className="text-lg font-bold text-slate-900 mb-4">
            {statusTarget?.status === 'active' ? 'Deactivate Branch' : 'Activate Branch'}
          </h3>
          <p className="text-sm text-slate-500 mb-6">
            {statusTarget?.status === 'active' ? 'Deactivate' : 'Activate'}{' '}
            <span className="font-semibold text-slate-700">{statusTarget?.name}</span>?
          </p>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setStatusTarget(null)}
              disabled={saving}
              className="rounded-xl bg-slate-100 px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-200"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={confirmStatusChange}
              disabled={saving}
              className={`rounded-xl px-4 py-2 text-sm font-semibold text-white disabled:opacity-50 ${
                statusTarget?.status === 'active' ? 'bg-yellow-400 hover:bg-yellow-500' : 'bg-blue-600 hover:bg-blue-700'
              }`}
            >
              <ButtonLabel loading={saving} loadingText="Saving...">{statusTarget?.status === 'active' ? 'Deactivate' : 'Activate'}</ButtonLabel>
            </button>
          </div>
        </div>
      </Modal>

      <Modal
        open={addModalOpen}
        title="Add New Branch"
        onClose={() => { if (!saving) setAddModalOpen(false); }}
        footer={
          <>
            <button
              type="button"
              onClick={() => setAddModalOpen(false)}
              disabled={saving}
              className="rounded-lg bg-slate-100 px-4 py-2 text-sm font-bold text-slate-600 hover:bg-slate-200 disabled:opacity-50"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={add}
              disabled={saving}
              className="rounded-lg bg-red-600 px-4 py-2 text-sm font-bold text-white hover:bg-red-700 disabled:opacity-50"
            >
              <ButtonLabel loading={saving} loadingText="Adding…">Add Branch</ButtonLabel>
            </button>
          </>
        }
      >
        <div className="space-y-4">
          <div>
            <label htmlFor="branch-name" className="mb-1 block text-xs font-bold uppercase text-slate-500">Branch Name</label>
            <input id="branch-name" aria-label="Branch name" placeholder="Enter branch name" value={form.name} onChange={(e) => setForm((p) => ({ ...p, name: e.target.value }))} className="w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm focus:border-red-500 focus:outline-none focus:ring-2 focus:ring-red-500/20" />
          </div>
          <div>
            <label htmlFor="branch-location" className="mb-1 block text-xs font-bold uppercase text-slate-500">Location</label>
            <input id="branch-location" aria-label="Location" placeholder="Enter branch location" value={form.location} onChange={(e) => setForm((p) => ({ ...p, location: e.target.value }))} className="w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm focus:border-red-500 focus:outline-none focus:ring-2 focus:ring-red-500/20" />
          </div>
          <div>
            <label htmlFor="branch-status" className="mb-1 block text-xs font-bold uppercase text-slate-500">Status</label>
            <select id="branch-status" aria-label="Status" value={form.status} onChange={(e) => setForm((p) => ({ ...p, status: e.target.value }))} className="w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm focus:border-red-500 focus:outline-none focus:ring-2 focus:ring-red-500/20"><option value="active">Active</option><option value="inactive">Inactive</option></select>
          </div>
        </div>
      </Modal>
    </div>
  );
}
