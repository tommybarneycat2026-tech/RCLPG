import { body } from 'express-validator';
import * as authService from '../services/authService.js';
import * as adminService from '../services/adminService.js';
import { signToken, getSessionExpiryIso } from '../middleware/auth.js';
import { asyncHandler } from '../middleware/errorHandler.js';
import { isValidUsername } from '../utils/username.js';
import { logAudit, safeLookup } from '../utils/auditLog.js';

// Records a failed sign-in. The attempted password is never stored.
async function logFailedSignIn(req) {
  const attempted = String(req.body.username || '').trim();
  const account = await safeLookup(() => authService.findAdminByUsername(attempted));
  const reason = !account
    ? 'Unknown username'
    : account.status !== 'Active'
      ? 'Inactive account'
      : 'Incorrect password';
  logAudit(req, {
    actor: account
      ? { adminId: account.admin_id, name: account.name, username: account.username, role: account.role }
      : { adminId: null, name: null, username: attempted || null, role: null },
    module: 'Sign-in',
    action: 'Failed Sign In',
    entityId: account?.admin_id || null,
    branchId: account?.branch_id || null,
    description: `Failed sign-in for "${attempted}" — ${reason}`,
    details: { attemptedUsername: attempted, reason },
  });
}

function mapAuthAdmin(admin) {
  return {
    adminId: admin.admin_id,
    name: admin.name,
    username: admin.username,
    email: admin.email || '',
    phoneNumber: admin.phone_number || '',
    role: admin.role,
    branchId: admin.branch_id || null,
  };
}

const usernameValidation = body('username')
  .trim()
  .notEmpty()
  .withMessage('Username is required')
  .custom((value) => {
    if (!isValidUsername(value)) {
      throw new Error('Username must be 3-30 characters and use letters, numbers, or underscores only');
    }
    return true;
  });

export const login = [
  usernameValidation,
  body('password').notEmpty().withMessage('Password is required'),
  asyncHandler(async (req, res) => {
    let admin;
    try {
      admin = await authService.loginAdmin(req.body.username, req.body.password);
    } catch (err) {
      if (err.statusCode === 401) await logFailedSignIn(req);
      throw err;
    }
    logAudit(req, {
      actor: { adminId: admin.admin_id, name: admin.name, username: admin.username, role: admin.role },
      module: 'Sign-in',
      action: 'Sign In',
      entityId: admin.admin_id,
      branchId: admin.branch_id || null,
      description: `${admin.name} (@${admin.username}) signed in`,
    });
    const token = signToken(admin);
    res.json({
      success: true,
      token,
      expiresAt: getSessionExpiryIso(),
      admin: mapAuthAdmin(admin),
    });
  }),
];

export const register = [
  body('name').trim().notEmpty().withMessage('Name is required'),
  usernameValidation,
  body('email').trim().isEmail().withMessage('A valid email is required').normalizeEmail(),
  body('phoneNumber').optional().isString(),
  body('password').isLength({ min: 8 }).withMessage('Password must be at least 8 characters'),
  asyncHandler(async (req, res) => {
    const admin = await authService.registerAdmin({
      name: req.body.name,
      username: req.body.username,
      email: req.body.email,
      phoneNumber: req.body.phoneNumber,
      password: req.body.password,
    });
    res.status(201).json({
      success: true,
      message: 'Account created successfully. You can now sign in.',
      admin: mapAuthAdmin(admin),
    });
  }),
];

export const me = asyncHandler(async (req, res) => {
  const user = await adminService.findAdminById(req.admin.adminId);
  if (!user) {
    return res.status(404).json({ success: false, message: 'Profile not found' });
  }
  res.json({
    success: true,
    admin: mapAuthAdmin(user),
    expiresAt: getSessionExpiryIso(),
  });
});
