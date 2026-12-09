import { body, param } from 'express-validator';
import * as branchService from '../services/branchService.js';
import { asyncHandler } from '../middleware/errorHandler.js';
import { logAudit, safeLookup, diffChanges } from '../utils/auditLog.js';

const BRANCH_AUDIT_FIELDS = [
  ['name', 'Name'],
  ['location', 'Location'],
  ['status', 'Status'],
];

export const listBranches = asyncHandler(async (_req,res)=>res.json({success:true,data:await branchService.listBranches()}));
export const createBranch = [
  body('name').trim().notEmpty().withMessage('Branch name is required'),
  body('location').optional().isString(),
  body('status').optional().isIn(['active','inactive']),
  asyncHandler(async(req,res)=>{
    const branch = await branchService.createBranch(req.body);
    logAudit(req, {
      module: 'Branch',
      action: 'Create',
      entityId: branch?.branch_id,
      branchId: branch?.branch_id,
      description: `Created branch "${branch?.name}"`,
      details: { record: { Name: branch?.name, Location: branch?.location, Status: branch?.status } },
    });
    res.status(201).json({success:true,data:branch});
  }),
];
export const updateBranch = [
  param('branchId').isUUID(),
  body('name').optional().trim().notEmpty(),
  body('location').optional().isString(),
  body('status').optional().isIn(['active','inactive']),
  asyncHandler(async(req,res)=>{
    const before = await safeLookup(() => branchService.getBranchById(req.params.branchId));
    const branch = await branchService.updateBranch(req.params.branchId,req.body);
    logAudit(req, {
      module: 'Branch',
      action: 'Update',
      entityId: req.params.branchId,
      branchId: req.params.branchId,
      description: `Edited branch "${branch?.name}"`,
      details: { changes: diffChanges(before, branch, BRANCH_AUDIT_FIELDS) },
    });
    res.json({success:true,data:branch});
  }),
];
export const deactivateBranch = [
  param('branchId').isUUID(),
  asyncHandler(async(req,res)=>{
    const branch = await branchService.deactivateBranch(req.params.branchId);
    logAudit(req, {
      module: 'Branch',
      action: 'Archive',
      entityId: req.params.branchId,
      branchId: req.params.branchId,
      description: `Deactivated branch "${branch?.name}"`,
    });
    res.json({success:true,data:branch});
  }),
];
