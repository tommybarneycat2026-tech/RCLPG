import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { api } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import useIsMobile from '../hooks/useIsMobile';
import useDebounce from '../hooks/useDebounce';
import Modal from './Modal';
import TablePagination from './TablePagination';
import { ListSkeleton, TableRowsSkeleton } from './ui/skeletons';
import { formatDateTimeLocale } from '../utils/dates';
import { formatRoleLabel } from '../utils/roles';
import { subscribeRealtime } from '../utils/realtime';
import { ButtonLabel } from './ui/ButtonSpinner';

const AUDIT_PAGE_SIZE = 15;

const DEFAULT_MODULES = [
  'LPG Sale',
  'Utility Sale',
  'Customer',
  'Expense',
  'Credit Payment',
  'LPG Inventory',
  'Utility Inventory',
  'Brand',
  'Report Download',
  'Staff Account',
  'Branch',
  'Sign-in',
  'Audit Log',
];
const DEFAULT_ACTIONS = ['Create', 'Update', 'Delete', 'Archive', 'Add Stock', 'Transfer Stock', 'Download', 'Sign In', 'Failed Sign In'];

const ACTION_STYLES = {
  Create: 'bg-green-50 text-green-700',
  Update: 'bg-blue-50 text-blue-700',
  Delete: 'bg-red-50 text-red-700',
  Archive: 'bg-amber-50 text-amber-700',
  'Add Stock': 'bg-teal-50 text-teal-700',
  'Transfer Stock': 'bg-indigo-50 text-indigo-700',
  Download: 'bg-violet-50 text-violet-700',
  'Sign In': 'bg-sky-50 text-sky-700',
  'Failed Sign In': 'bg-rose-100 text-rose-700',
};

const DELETE_CONFIRM_WORD = 'DELETE';

function actorLabel(log) {
  if (log.actor_name) return log.actor_name;
  if (log.actor_username) return `@${log.actor_username}`;
  return 'Unknown user';
}

function DeleteAuditLogsModal({ filterParams, filterSummary, onClose, onDeleted }) {
  const { showToast } = useToast();
  const [count, setCount] = useState(null);
  const [confirmText, setConfirmText] = useState('');
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    api.countAuditLogs(filterParams)
      .then((res) => setCount(res.data?.total ?? 0))
      .catch((err) => {
        setCount(0);
        showToast('Count Failed', err.message, 'error');
      });
  }, [filterParams, showToast]);

  const canDelete = count > 0 && confirmText.trim().toUpperCase() === DELETE_CONFIRM_WORD && !deleting;

  const handleDelete = async () => {
    try {
      setDeleting(true);
      const res = await api.deleteAuditLogs(filterParams);
      const deleted = res.data?.deleted ?? 0;
      showToast('Audit Logs Deleted', `${deleted} audit log${deleted === 1 ? '' : 's'} permanently deleted.`);
      onDeleted();
    } catch (err) {
      showToast('Delete Failed', err.message, 'error');
      setDeleting(false);
    }
  };

  return (
    <Modal title="Delete Audit Logs" onClose={onClose}>
      <div className="rounded-xl border border-red-100 bg-red-50 p-3 text-sm text-red-700">
        {count === null ? (
          'Counting matching audit logs…'
        ) : count === 0 ? (
          'No audit logs match the current filters. Nothing will be deleted.'
        ) : (
          <>
            This will <strong>permanently delete {count} audit log{count === 1 ? '' : 's'}</strong>. This cannot be undone.
          </>
        )}
      </div>
      <div className="text-sm text-slate-600">
        <p className="text-xs font-semibold uppercase text-slate-500 mb-1">Applies to</p>
        <p>{filterSummary}</p>
      </div>
      <p className="text-xs text-slate-500">A record of this deletion will be kept in the audit log.</p>
      <label className="block">
        <span className="block text-[11px] font-bold uppercase text-slate-500 mb-1">
          Type {DELETE_CONFIRM_WORD} to confirm
        </span>
        <input
          type="text"
          value={confirmText}
          onChange={(e) => setConfirmText(e.target.value)}
          disabled={!count}
          className="w-full text-sm p-2.5 border border-slate-200 rounded-xl text-slate-700 disabled:bg-slate-100"
          autoComplete="off"
        />
      </label>
      <div className="flex flex-wrap justify-end gap-2 pt-2">
        <button
          type="button"
          onClick={onClose}
          className="rounded-xl bg-slate-100 px-4 py-2 text-sm font-bold text-slate-700 hover:bg-slate-200"
        >
          Cancel
        </button>
        <button
          type="button"
          onClick={handleDelete}
          disabled={!canDelete}
          className="rounded-xl bg-red-600 px-4 py-2 text-sm font-bold text-white hover:bg-red-700 disabled:opacity-50 disabled:cursor-not-allowed"
        >
          <ButtonLabel loading={deleting} loadingText="Deleting…">Delete Logs</ButtonLabel>
        </button>
      </div>
    </Modal>
  );
}

const filterInputClass = 'w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm font-normal normal-case tracking-normal text-slate-700';
const filterLabelClass = 'text-xs font-bold uppercase tracking-wider text-slate-500';

function ActionBadge({ action }) {
  return (
    <span className={`inline-flex rounded-lg px-2 py-0.5 text-xs font-bold ${ACTION_STYLES[action] || 'bg-slate-100 text-slate-700'}`}>
      {action}
    </span>
  );
}

function formatAuditDate(value) {
  return formatDateTimeLocale(value, 'en-PH', { second: undefined }) || '—';
}

function DetailRow({ label, children }) {
  return (
    <div>
      <p className="mb-1 text-xs font-semibold uppercase text-slate-500">{label}</p>
      <div className="text-sm text-slate-700 break-words">{children ?? '—'}</div>
    </div>
  );
}

function AuditDetailModal({ log, branchNameById, onClose }) {
  const formatValue = (field, value) => {
    if (value === null || value === undefined || value === '') return '—';
    if (typeof value === 'boolean') return value ? 'Yes' : 'No';
    if (field === 'Branch' && branchNameById[value]) return branchNameById[value];
    if (typeof value === 'object') return JSON.stringify(value);
    return String(value);
  };

  const details = log.details || {};
  const changes = Array.isArray(details.changes) ? details.changes : [];
  const record = details.record || details.deletedRecord || null;
  const recordTitle = details.deletedRecord ? 'Deleted Record' : 'Record';
  const extraEntries = Object.entries(details).filter(
    ([key, value]) => !['changes', 'record', 'deletedRecord', 'filters'].includes(key) && value !== null && value !== undefined && value !== '',
  );

  return (
    <Modal title="Audit Log Details" onClose={onClose} size="lg">
      <div className="grid grid-cols-1 gap-x-6 gap-y-3 sm:grid-cols-2">
        <DetailRow label="Date & Time">{formatAuditDate(log.created_at)}</DetailRow>
        <DetailRow label="Action"><ActionBadge action={log.action} /></DetailRow>
        <DetailRow label="User">
          {actorLabel(log)}
          {log.actor_name && log.actor_username && <span className="text-slate-400"> (@{log.actor_username})</span>}
        </DetailRow>
        <DetailRow label="Role">{log.actor_role ? formatRoleLabel(log.actor_role) : '—'}</DetailRow>
        <DetailRow label="Module">{log.module}</DetailRow>
        <DetailRow label="Branch">{log.branch_name || 'All Branches'}</DetailRow>
        <div className="sm:col-span-2">
          <DetailRow label="Description">{log.description}</DetailRow>
        </div>
      </div>

      {changes.length > 0 && (
        <div>
          <p className="mb-2 text-xs font-semibold uppercase text-slate-500">Changes</p>
          <div className="overflow-x-auto rounded-xl border border-slate-200">
            <table className="min-w-full text-sm">
              <thead className="bg-slate-50 text-left text-xs font-bold uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-3 py-2">Field</th>
                  <th className="px-3 py-2">Before</th>
                  <th className="px-3 py-2">After</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {changes.map((change) => (
                  <tr key={change.field}>
                    <td className="px-3 py-2 font-semibold text-slate-700">{change.field}</td>
                    <td className="px-3 py-2 text-red-600">{formatValue(change.field, change.from)}</td>
                    <td className="px-3 py-2 text-green-700">{formatValue(change.field, change.to)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {record && (
        <div>
          <p className="mb-2 text-xs font-semibold uppercase text-slate-500">{recordTitle}</p>
          <dl className="grid grid-cols-1 gap-2 rounded-xl border border-slate-200 bg-slate-50 p-3 sm:grid-cols-2">
            {Object.entries(record).map(([field, value]) => (
              <div key={field}>
                <dt className="text-[11px] font-bold uppercase text-slate-400">{field}</dt>
                <dd className="text-sm text-slate-700">{formatValue(field, value)}</dd>
              </div>
            ))}
          </dl>
        </div>
      )}

      {extraEntries.length > 0 && (
        <dl className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          {extraEntries.map(([key, value]) => (
            <div key={key}>
              <dt className="text-[11px] font-bold uppercase text-slate-400">{key.replace(/([A-Z])/g, ' $1')}</dt>
              <dd className="text-sm text-slate-700">{formatValue(key, value)}</dd>
            </div>
          ))}
        </dl>
      )}
    </Modal>
  );
}

export default function AuditLogsSection() {
  const { showToast } = useToast();
  const { branches = [] } = useAuth();
  const isMobile = useIsMobile();
  const [logs, setLogs] = useState([]);
  const [pagination, setPagination] = useState({ page: 1, totalPages: 1, total: 0 });
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [options, setOptions] = useState({ modules: DEFAULT_MODULES, actions: DEFAULT_ACTIONS });
  const [searchInput, setSearchInput] = useState('');
  const [moduleFilter, setModuleFilter] = useState('');
  const [actionFilter, setActionFilter] = useState('');
  const [branchFilter, setBranchFilter] = useState('all');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [selectedLog, setSelectedLog] = useState(null);
  const [downloading, setDownloading] = useState(false);
  const [showDeleteModal, setShowDeleteModal] = useState(false);
  const debouncedSearch = useDebounce(searchInput, 400);
  const requestIdRef = useRef(0);

  const branchNameById = Object.fromEntries(branches.map((branch) => [branch.branch_id, branch.name]));
  const hasFilters = Boolean(searchInput || moduleFilter || actionFilter || branchFilter !== 'all' || startDate || endDate);

  // The same filters drive the table, the PDF download, and bulk delete.
  const filterParams = useMemo(() => {
    const params = {};
    if (debouncedSearch.trim()) params.search = debouncedSearch.trim();
    if (moduleFilter) params.module = moduleFilter;
    if (actionFilter) params.action = actionFilter;
    if (branchFilter && branchFilter !== 'all') params.branchId = branchFilter;
    if (startDate) params.startDate = startDate;
    if (endDate) params.endDate = endDate;
    return params;
  }, [debouncedSearch, moduleFilter, actionFilter, branchFilter, startDate, endDate]);

  const filterSummary = useMemo(() => {
    const parts = [];
    if (startDate || endDate) parts.push(`Dates: ${startDate || 'beginning'} to ${endDate || 'today'}`);
    if (filterParams.search) parts.push(`Search "${filterParams.search}"`);
    if (moduleFilter) parts.push(`Module: ${moduleFilter}`);
    if (actionFilter) parts.push(`Action: ${actionFilter}`);
    if (filterParams.branchId) parts.push(`Branch: ${branchNameById[filterParams.branchId] || 'Selected branch'}`);
    return parts.length ? parts.join(' · ') : 'All audit logs (no filters applied)';
  }, [filterParams, startDate, endDate, moduleFilter, actionFilter, branchNameById]);

  useEffect(() => {
    api.getAuditLogOptions()
      .then((res) => {
        if (res?.data?.modules?.length) setOptions(res.data);
      })
      .catch(() => {});
  }, []);

  const loadLogs = useCallback(async ({ silent = false } = {}) => {
    const requestId = ++requestIdRef.current;
    try {
      if (!silent) setLoading(true);
      setError('');
      const res = await api.getAuditLogs({ ...filterParams, page: String(page), limit: String(AUDIT_PAGE_SIZE) });
      if (requestId !== requestIdRef.current) return;
      setLogs(res.data || []);
      setPagination(res.pagination || { page: 1, totalPages: 1, total: 0 });
    } catch (err) {
      if (requestId !== requestIdRef.current) return;
      setLogs([]);
      setError(err.message || 'Unable to load audit logs.');
      if (!silent) showToast('Audit Logs Failed', err.message, 'error');
    } finally {
      if (requestId === requestIdRef.current) setLoading(false);
    }
  }, [page, filterParams, showToast]);

  useEffect(() => {
    loadLogs();
  }, [loadLogs]);

  useEffect(() => {
    setPage(1);
  }, [filterParams]);

  const handleDownload = async () => {
    try {
      setDownloading(true);
      const { blob, filename } = await api.downloadAuditLogs(filterParams);
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = filename;
      link.click();
      URL.revokeObjectURL(url);
      showToast('Report Ready', 'Audit logs downloaded successfully.');
    } catch (err) {
      showToast('Download Failed', err.message, 'error');
    } finally {
      setDownloading(false);
    }
  };

  const handleDeleted = () => {
    setShowDeleteModal(false);
    if (page === 1) loadLogs();
    else setPage(1);
  };

  useEffect(() => subscribeRealtime('audit:changed', () => loadLogs({ silent: true })), [loadLogs]);

  const clearFilters = () => {
    setSearchInput('');
    setModuleFilter('');
    setActionFilter('');
    setBranchFilter('all');
    setStartDate('');
    setEndDate('');
  };

  const emptyMessage = hasFilters ? 'No audit logs match the selected filters.' : 'No actions have been recorded yet.';

  return (
    <>
      <div className="p-6 border-b border-slate-100 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div>
            <h2 className="text-lg font-black text-slate-900">Audit Logs</h2>
            <p className="text-sm text-slate-500 mt-1">A record of actions taken across the portal: sales, customers, expenses, credits, inventory, sign-ins, and downloads.</p>
          </div>
          <div className="flex gap-2 shrink-0">
            <button
              type="button"
              onClick={handleDownload}
              disabled={downloading}
              title="Download the logs matching the current filters as PDF"
              className="flex-1 sm:flex-none inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl text-sm font-bold text-white bg-green-600 hover:bg-green-700 disabled:opacity-50"
            >
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="h-4 w-4" aria-hidden="true">
                <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
                <polyline points="7 10 12 15 17 10" />
                <line x1="12" y1="15" x2="12" y2="3" />
              </svg>
              <ButtonLabel loading={downloading} loadingText="Preparing…">Download PDF</ButtonLabel>
            </button>
            <button
              type="button"
              onClick={() => setShowDeleteModal(true)}
              title="Delete the logs matching the current filters"
              className="flex-1 sm:flex-none inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl text-sm font-bold text-white bg-red-600 hover:bg-red-700"
            >
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="h-4 w-4" aria-hidden="true">
                <polyline points="3 6 5 6 21 6" />
                <path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6" />
                <path d="M10 11v6M14 11v6" />
                <path d="M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2" />
              </svg>
              Delete Logs
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-6 lg:items-end">
          <label className={`${filterLabelClass} sm:col-span-2`}>
            <span className="mb-1 block">Search</span>
            <input
              type="search"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="User, customer, product, description…"
              className={filterInputClass}
            />
          </label>
          <label className={`${filterLabelClass} sm:col-span-2 lg:col-span-2`}>
            <span className="mb-1 block">Branch</span>
            <select value={branchFilter} onChange={(e) => setBranchFilter(e.target.value)} className={filterInputClass}>
              <option value="all">All Branches</option>
              {branches.map((branch) => (
                <option key={branch.branch_id} value={branch.branch_id}>{branch.name}</option>
              ))}
            </select>
          </label>
          <label className={filterLabelClass}>
            <span className="mb-1 block">From</span>
            <input
              type="date"
              value={startDate}
              max={endDate || undefined}
              onChange={(e) => setStartDate(e.target.value)}
              className={filterInputClass}
            />
          </label>
          <label className={filterLabelClass}>
            <span className="mb-1 block">To</span>
            <input
              type="date"
              value={endDate}
              min={startDate || undefined}
              onChange={(e) => setEndDate(e.target.value)}
              className={filterInputClass}
            />
          </label>
          {hasFilters && (
            <button
              type="button"
              onClick={clearFilters}
              className="rounded-xl bg-slate-100 px-4 py-2.5 text-sm font-bold text-slate-700 hover:bg-slate-200"
            >
              Clear Filters
            </button>
          )}
        </div>
      </div>

      {isMobile ? (
        <div className="divide-y divide-slate-200">
          {loading ? (
            <ListSkeleton rows={4} bordered={false} />
          ) : error ? (
            <p className="p-4 text-center text-sm text-red-500">{error}</p>
          ) : logs.length === 0 ? (
            <p className="p-4 text-center text-sm text-slate-400">{emptyMessage}</p>
          ) : (
            logs.map((log) => (
              <button
                key={log.audit_id}
                type="button"
                onClick={() => setSelectedLog(log)}
                className="block w-full bg-white px-4 py-3 text-left active:bg-slate-50"
              >
                <div className="flex items-center justify-between gap-3">
                  <span className="text-xs font-bold text-slate-500">{log.module}</span>
                  <ActionBadge action={log.action} />
                </div>
                <p className="mt-1 text-sm font-semibold text-slate-800 line-clamp-2">{log.description}</p>
                <div className="mt-2 flex items-center justify-between gap-3 text-[11px]">
                  <span className="text-slate-500">{actorLabel(log)} · {formatAuditDate(log.created_at)}</span>
                  <span className="font-bold text-green-600">{log.branch_name || 'All Branches'}</span>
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
                <th className="px-4 py-3 whitespace-nowrap">Date &amp; Time</th>
                <th className="px-4 py-3">User</th>
                <th className="px-4 py-3">Branch</th>
                <th className="px-4 py-3">Action</th>
                <th className="px-4 py-3">Description</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <TableRowsSkeleton rows={5} cols={6} />
              ) : error ? (
                <tr>
                  <td colSpan={6} className="px-4 py-8 text-center text-red-500">{error}</td>
                </tr>
              ) : logs.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-8 text-center text-slate-400">{emptyMessage}</td>
                </tr>
              ) : (
                logs.map((log) => (
                  <tr
                    key={log.audit_id}
                    onClick={() => setSelectedLog(log)}
                    className="cursor-pointer hover:bg-slate-50/80"
                  >
                    <td className="px-4 py-3 whitespace-nowrap text-slate-600">{formatAuditDate(log.created_at)}</td>
                    <td className="px-4 py-3">
                      <div className="font-semibold text-slate-900">{actorLabel(log)}</div>
                      {log.actor_role && <div className="text-xs text-slate-400">{formatRoleLabel(log.actor_role)}</div>}
                    </td>
                    <td className="px-4 py-3 font-semibold text-green-600 whitespace-nowrap">{log.branch_name || 'All Branches'}</td>
                    <td className="px-4 py-3"><ActionBadge action={log.action} /></td>
                    <td className="px-4 py-3 text-slate-700 max-w-md">
                      <span className="line-clamp-2">{log.description}</span>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      )}

      {!error && (
        <TablePagination
          page={page}
          totalPages={pagination.totalPages || 1}
          totalItems={pagination.total || 0}
          pageSize={AUDIT_PAGE_SIZE}
          onPageChange={setPage}
          loading={loading}
        />
      )}

      {showDeleteModal && (
        <DeleteAuditLogsModal
          filterParams={filterParams}
          filterSummary={filterSummary}
          onClose={() => setShowDeleteModal(false)}
          onDeleted={handleDeleted}
        />
      )}

      {selectedLog && (
        <AuditDetailModal log={selectedLog} branchNameById={branchNameById} onClose={() => setSelectedLog(null)} />
      )}
    </>
  );
}
