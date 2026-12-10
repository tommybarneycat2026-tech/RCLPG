import { useAuth } from '../context/AuthContext';

/**
 * Branch picker for PDF download modals. Administrators choose any branch or
 * all branches, as do "All Branches" staff; staff assigned to a branch are
 * locked to it (enforced server-side).
 */
export default function DownloadBranchSelect({ id, value, onChange, labelClass, fieldClass }) {
  const { canSwitchBranch, branches } = useAuth();

  return (
    <div>
      <label htmlFor={id} className={labelClass}>Branch</label>
      {canSwitchBranch ? (
        <select id={id} value={value} onChange={(e) => onChange(e.target.value)} className={fieldClass}>
          <option value="all">All Branches</option>
          {(branches || []).map((branch) => (
            <option key={branch.branch_id} value={branch.branch_id}>{branch.name}</option>
          ))}
        </select>
      ) : (
        <select id={id} value="assigned" disabled className={`${fieldClass} bg-slate-100 text-slate-500 cursor-not-allowed`}>
          <option value="assigned">My Assigned Branch</option>
        </select>
      )}
    </div>
  );
}

/** Default branch for a download modal: the given value, else the header branch selection, else all. */
export function getDefaultDownloadBranch(initialBranchId, selectedBranchId) {
  if (initialBranchId) return initialBranchId;
  if (selectedBranchId && selectedBranchId !== 'all') return selectedBranchId;
  return 'all';
}

/** Name of a branch id for PDF filter summaries. */
export function getBranchLabel(branchId, branches) {
  if (!branchId || branchId === 'all') return 'All Branches';
  return (branches || []).find((branch) => branch.branch_id === branchId)?.name || 'Selected Branch';
}
