import { body, param } from 'express-validator';
import * as branchService from '../services/branchService.js';
import { asyncHandler } from '../middleware/errorHandler.js';

export const listBranches = asyncHandler(async (_req,res)=>res.json({success:true,data:await branchService.listBranches()}));
export const createBranch = [
  body('name').trim().notEmpty().withMessage('Branch name is required'),
  body('location').optional().isString(),
  body('status').optional().isIn(['active','inactive']),
  asyncHandler(async(req,res)=>res.status(201).json({success:true,data:await branchService.createBranch(req.body)})),
];
export const updateBranch = [
  param('branchId').isUUID(),
  body('name').optional().trim().notEmpty(),
  body('location').optional().isString(),
  body('status').optional().isIn(['active','inactive']),
  asyncHandler(async(req,res)=>res.json({success:true,data:await branchService.updateBranch(req.params.branchId,req.body)})),
];
export const deactivateBranch = [param('branchId').isUUID(),asyncHandler(async(req,res)=>res.json({success:true,data:await branchService.deactivateBranch(req.params.branchId)}))];
