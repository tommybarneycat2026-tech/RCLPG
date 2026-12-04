import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';
import { AppError } from './errorHandler.js';
import { isAdministratorRole } from '../utils/roles.js';

export function authenticate(req, res, next) {
  const header = req.headers.authorization;
  if (!header?.startsWith('Bearer ')) {
    return next(new AppError('Authentication required', 401));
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

    // Owner/super-admin selection is supplied by the frontend in X-Branch-Id.
    // Staff selections are ignored and always forced to their assigned branch.
    const clientBranchId = req.headers['x-branch-id'];
    req.user.branchId = isAdministratorRole(payload.role)
      ? (clientBranchId && clientBranchId !== 'all'
          ? String(clientBranchId)
          : (payload.branchId || payload.branch_id || null))
      : (payload.branchId || payload.branch_id || null);
    if (!isAdministratorRole(payload.role) && req.user.branchId == null) {
      return next(new AppError('No branch assigned to this staff account', 403));
    }
    next();
  } catch {
    next(new AppError('Invalid or expired session. Please log in again.', 401));
  }
}

export function requireAdministrator(req, _res, next) {
  if (!isAdministratorRole(req.admin?.role)) {
    return next(new AppError('Administrator access required', 403));
  }
  next();
}

export function requireOwner(req, _res, next) {
  if (!isAdministratorRole(req.admin?.role)) {
    return next(new AppError('Owner access required', 403));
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
