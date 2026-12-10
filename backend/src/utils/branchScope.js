import { isAdministratorRole } from './roles.js';

export function isOwnerLike(role) {
  return ['Administrator','Admin','Owner','SuperAdmin','Super-Admin'].includes(role);
}

export function getBranchScope(req) {
  const branchId = isOwnerLike(req.user?.role)
    ? (req.user?.branchId || null)
    : (req.user?.branch_id || req.user?.branchId || null);
  return { branchId, allBranches: isOwnerLike(req.user?.role) && !branchId };
}

/**
 * Branch for export downloads. Administrators may pick a branch with the
 * `branchId` query param ('all' = every branch; absent = current selection).
 * "All Branches" staff (no assigned branch) choose the same way. Staff assigned
 * to a branch are always scoped to it.
 */
export function resolveExportBranchId(req) {
  if (!isAdministratorRole(req.user?.role) && !req.user?.allBranchAccess) {
    return req.user?.branchId || req.user?.branch_id || null;
  }
  const requested = req.query?.branchId;
  if (requested === 'all') return null;
  if (requested) return String(requested);
  return req.user?.branchId || null;
}

export function addBranchFilter(req, columnAlias) {
  const { branchId } = getBranchScope(req);
  return branchId ? ` AND ${columnAlias}.branch_id = $BRANCH$` : '';
}
