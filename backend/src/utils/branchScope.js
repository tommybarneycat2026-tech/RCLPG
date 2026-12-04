export function isOwnerLike(role) {
  return ['Administrator','Admin','Owner','SuperAdmin','Super-Admin'].includes(role);
}

export function getBranchScope(req) {
  const branchId = isOwnerLike(req.user?.role)
    ? (req.user?.branchId || null)
    : (req.user?.branch_id || req.user?.branchId || null);
  return { branchId, allBranches: isOwnerLike(req.user?.role) && !branchId };
}

export function addBranchFilter(req, columnAlias) {
  const { branchId } = getBranchScope(req);
  return branchId ? ` AND ${columnAlias}.branch_id = $BRANCH$` : '';
}
