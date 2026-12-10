import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';
import { AppError } from './errorHandler.js';
import { isAdministratorRole } from '../utils/roles.js';

export function authenticate(req, res, next) {
  const header = req.headers.authorization;
  if (!header?.startsWith('Bearer ')) {
    return next(new AppError('Please log in to continue.', 401));
  }

  const token = header.slice(7);

  try {
    const payload = jwt.verify(token, env.jwtSecret);
    req.admin = payload;
    req.user = {
      ...payload,
      adminId: payload.adminId,
      role: payload.role,
      branch_id: payload.branchId || payload.branch_id || null,
    };

    // Administrators and "All Branches" staff (staff with no assigned branch)
    // choose their working branch in the frontend, sent as X-Branch-Id.
    // Staff assigned to a branch are always forced to that branch.
    const assignedBranchId = payload.branchId || payload.branch_id || null;
    const canSelectBranch = isAdministratorRole(payload.role) || !assignedBranchId;
    const clientBranchId = req.headers['x-branch-id'];
    req.user.branchId = canSelectBranch
      ? (clientBranchId && clientBranchId !== 'all'
          ? String(clientBranchId)
          : assignedBranchId)
      : assignedBranchId;
    req.user.allBranchAccess = canSelectBranch;
    next();
  } catch {
    next(new AppError('Invalid or expired session. Please log in again.', 401));
  }
}

export function requireAdministrator(req, _res, next) {
  if (!isAdministratorRole(req.admin?.role)) {
    return next(new AppError('Only administrators can perform this action.', 403));
  }
  next();
}

// Administrators and "All Branches" staff (staff with no assigned branch).
export function requireAllBranchAccess(req, _res, next) {
  if (!isAdministratorRole(req.admin?.role) && !req.user?.allBranchAccess) {
    return next(new AppError('You do not have permission to perform this action.', 403));
  }
  next();
}

export function requireOwner(req, _res, next) {
  if (!isAdministratorRole(req.admin?.role)) {
    return next(new AppError('Only administrators can perform this action.', 403));
  }
  next();
}

export function signToken(admin) {
  const expiresAt = getMidnightExpirySeconds();
  return jwt.sign(
    {
      adminId: admin.admin_id,
      username: admin.username,
      name: admin.name,
      role: admin.role,
      branchId: admin.branch_id || null,
      exp: expiresAt,
    },
    env.jwtSecret
  );
}

function getMidnightExpirySeconds() {
  const now = new Date();
  const midnight = new Date(now);
  midnight.setHours(24, 0, 0, 0);
  return Math.floor(midnight.getTime() / 1000);
}

export function getSessionExpiryIso() {
  const now = new Date();
  const midnight = new Date(now);
  midnight.setHours(24, 0, 0, 0);
  return midnight.toISOString();
}
