import { body, param, query as q } from 'express-validator';
import * as adminService from '../services/adminService.js';
import { asyncHandler } from '../middleware/errorHandler.js';
import { isValidUsername } from '../utils/username.js';
import { broadcastRealtime } from '../utils/realtime.js';
import { logAudit, safeLookup, diffChanges } from '../utils/auditLog.js';

// Passwords are never recorded; a password change is noted separately.
const STAFF_AUDIT_FIELDS = [
  ['name', 'Full Name'],
  ['username', 'Username'],
  ['email', 'Email'],
  ['phoneNumber', 'Phone Number'],
  ['role', 'Role'],
  ['branchId', 'Branch'],
];

function staffChanges(before, after, passwordChanged) {
  const changes = diffChanges(before, after, STAFF_AUDIT_FIELDS);
  if (passwordChanged) changes.push({ field: 'Password', from: '••••••', to: 'changed' });
  return changes;
}

const loadStaff = (adminId) => safeLookup(async () => adminService.mapAdmin(await adminService.findAdminById(adminId)));

const usernameValidation = body('username')
  .optional()
  .trim()
  .notEmpty()
  .withMessage('Username is required')
  .custom((value) => {
    if (!isValidUsername(value)) {
      throw new Error('Username must be 3-30 characters and use letters, numbers, or underscores only');
    }
    return true;
  });

// Profiles without an email send '' when saved; treat blank as not provided.
const emailValidation = body('email')
  .optional({ values: 'falsy' })
  .trim()
  .isEmail()
  .withMessage('A valid email address is required')
  .normalizeEmail();

export const listUsers = [
  q('includeArchived').optional().isIn(['true', 'false']),
  asyncHandler(async (req, res) => {
    const users = await adminService.listAdmins({
      includeArchived: req.query.includeArchived === 'true',
    });
    res.json({ success: true, data: users });
  }),
];

export const getUser = [
  param('adminId').isUUID().withMessage('This user could not be found. Please refresh and try again.'),
  asyncHandler(async (req, res) => {
    const user = await adminService.findAdminById(req.params.adminId);
    if (!user) {
      return res.status(404).json({ success: false, message: 'User not found' });
    }
    res.json({ success: true, data: adminService.mapAdmin(user) });
  }),
];

export const updateOwnProfile = [
  body('name').optional().trim().notEmpty().withMessage('Full name cannot be empty'),
  usernameValidation,
  emailValidation,
  body('phoneNumber').optional({ values: 'falsy' }).isString(),
  body('password').optional().isLength({ min: 8 }).withMessage('Password must be at least 8 characters'),
  body('branchId').optional({ values: 'falsy' }).isUUID().withMessage('Please select a valid branch'),
  asyncHandler(async (req, res) => {
    const before = await loadStaff(req.admin.adminId);
    const updated = await adminService.updateOwnProfile(req.admin.adminId, req.admin.role, {
      name: req.body.name,
      username: req.body.username,
      email: req.body.email,
      phoneNumber: req.body.phoneNumber,
      password: req.body.password,
      branchId: req.body.branchId,
    });
    logAudit(req, {
      module: 'Staff Account',
      action: 'Update',
      entityId: req.admin.adminId,
      branchId: updated?.branchId || null,
      description: `Updated own profile (${updated?.name})`,
      details: { changes: staffChanges(before, updated, Boolean(req.body.password)) },
    });
    broadcastRealtime('auth:updated', { action: 'profile-updated', adminId: req.admin.adminId, admin: updated });
    broadcastRealtime('admin:changed', { action: 'updated', admin: updated });
    res.json({ success: true, data: updated });
  }),
];

export const updateUser = [
  param('adminId').isUUID().withMessage('This user could not be found. Please refresh and try again.'),
  body('name').optional().trim().notEmpty().withMessage('Full name cannot be empty'),
  usernameValidation,
  emailValidation,
  body('phoneNumber').optional({ values: 'falsy' }).isString(),
  body('password').optional().isLength({ min: 8 }).withMessage('Password must be at least 8 characters'),
  body('branchId').optional({ values: 'falsy' }).isUUID().withMessage('Please select a valid branch'),
  asyncHandler(async (req, res) => {
    const before = await loadStaff(req.params.adminId);
    const updated = await adminService.updateAdminById(req.params.adminId, {
      name: req.body.name,
      username: req.body.username,
      email: req.body.email,
      phoneNumber: req.body.phoneNumber,
      password: req.body.password,
      branchId: req.body.branchId,
    });
    logAudit(req, {
      module: 'Staff Account',
      action: 'Update',
      entityId: req.params.adminId,
      branchId: updated?.branchId || null,
      description: `Edited staff account "${updated?.name}" (@${updated?.username})`,
      details: { changes: staffChanges(before, updated, Boolean(req.body.password)) },
    });
    broadcastRealtime('auth:updated', { action: 'profile-updated', adminId: req.params.adminId, admin: updated });
    broadcastRealtime('admin:changed', { action: 'updated', admin: updated });
    res.json({ success: true, data: updated });
  }),
];

export const archiveUser = [
  param('adminId').isUUID().withMessage('This user could not be found. Please refresh and try again.'),
  asyncHandler(async (req, res) => {
    const updated = await adminService.archiveAdmin(req.params.adminId, req.admin.adminId);
    logAudit(req, {
      module: 'Staff Account',
      action: 'Archive',
      entityId: req.params.adminId,
      branchId: updated?.branchId || null,
      description: `Archived staff account "${updated?.name}" (@${updated?.username})`,
    });
    broadcastRealtime('auth:updated', { action: 'archived', adminId: req.params.adminId, admin: updated });
    broadcastRealtime('admin:changed', { action: 'archived', admin: updated });
    res.json({ success: true, data: updated, message: 'User archived successfully' });
  }),
];

export const deleteUser = [
  param('adminId').isUUID().withMessage('This user could not be found. Please refresh and try again.'),
  asyncHandler(async (req, res) => {
    const before = await loadStaff(req.params.adminId);
    const deleted = await adminService.deleteAdmin(req.params.adminId, req.admin.adminId);
    const record = before || deleted;
    logAudit(req, {
      module: 'Staff Account',
      action: 'Delete',
      entityId: req.params.adminId,
      branchId: record?.branchId || null,
      description: `Deleted staff account "${record?.name}" (@${record?.username})`,
      details: { deletedRecord: { 'Full Name': record?.name, Username: record?.username, Role: record?.role } },
    });
    broadcastRealtime('admin:changed', { action: 'deleted', adminId: req.params.adminId, admin: deleted });
    res.json({ success: true, data: deleted, message: 'User deleted successfully' });
  }),
];

export const createUser = [
  body('name').trim().notEmpty().withMessage('Full name is required'),
  body('username').trim().notEmpty().withMessage('Username is required'),
  body('email').trim().isEmail().withMessage('A valid email address is required').normalizeEmail(),
  body('role').trim().notEmpty().withMessage('Role is required'),
  body('password').isLength({ min: 8 }).withMessage('Password must be at least 8 characters'),
  body('branchId').optional({ values: 'falsy' }).isUUID().withMessage('Please select a valid branch'),
  asyncHandler(async (req, res) => {
    const created = await adminService.createAdmin({
      name: req.body.name,
      username: req.body.username,
      email: req.body.email,
      phoneNumber: req.body.phoneNumber,
      role: req.body.role,
      password: req.body.password,
      branchId: req.body.branchId,
    });
    logAudit(req, {
      module: 'Staff Account',
      action: 'Create',
      entityId: created?.adminId,
      branchId: created?.branchId || null,
      description: `Created ${created?.role || 'staff'} account "${created?.name}" (@${created?.username})`,
      details: { record: { 'Full Name': created?.name, Username: created?.username, Email: created?.email, Role: created?.role } },
    });
    broadcastRealtime('admin:changed', { action: 'created', admin: created });
    res.status(201).json({ success: true, data: created, message: 'User created' });
  }),
];

export const getOwnProfile = asyncHandler(async (req, res) => {
  const user = await adminService.findAdminById(req.admin.adminId);
  if (!user) {
    return res.status(404).json({ success: false, message: 'Profile not found' });
  }
  res.json({ success: true, data: adminService.mapAdmin(user) });
});
