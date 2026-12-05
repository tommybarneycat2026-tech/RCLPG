import { body, param, query as q } from 'express-validator';
import * as customerService from '../services/customerService.js';
import { asyncHandler } from '../middleware/errorHandler.js';
import { broadcastRealtime } from '../utils/realtime.js';

export const listCustomers = [
  q('search').optional().isString(),
  q('includeArchived').optional().isIn(['true', 'false']),
  asyncHandler(async (req, res) => {
    const includeArchived = req.query.includeArchived === 'true';
    const customers = await customerService.listCustomers(
      req.query.search || '',
      req.user?.branchId || null,
      includeArchived,
    );
    res.json({ success: true, data: customers });
  }),
];

export const updateCustomer = [
  param('customerId').notEmpty(),
  body('name').trim().notEmpty().withMessage('Name is required'),
  body('location').optional({ values: 'falsy' }).trim(),
  body('phoneNumber').optional({ values: 'falsy' }).trim(),
  body('provinceCode').optional({ values: 'falsy' }).isString(),
  body('municipalityCode').optional({ values: 'falsy' }).isString(),
  body('barangayCode').optional({ values: 'falsy' }).isString(),
  body('streetAddress').optional({ values: 'falsy' }).trim().isString(),
  asyncHandler(async (req, res) => {
    const customer = await customerService.updateCustomer(
      req.params.customerId,
      {
        name: req.body.name,
        location: req.body.location,
        phoneNumber: req.body.phoneNumber,
        provinceCode: req.body.provinceCode,
        municipalityCode: req.body.municipalityCode,
        barangayCode: req.body.barangayCode,
        streetAddress: req.body.streetAddress,
      },
      req.user?.branchId || null,
    );
    broadcastRealtime('customers:changed', { action: 'updated', customer });
    res.json({ success: true, data: customer });
  }),
];

export const archiveCustomer = [
  param('customerId').notEmpty(),
  asyncHandler(async (req, res) => {
    const customer = await customerService.archiveCustomer(
      req.params.customerId,
      req.user?.branchId || null,
    );
    broadcastRealtime('customers:changed', { action: 'archived', customer });
    res.json({ success: true, data: customer });
  }),
];

export const getPurchaseInsights = [
  q('page').optional().isInt({ min: 1 }),
  q('limit').optional().isInt({ min: 1, max: 100 }),
  asyncHandler(async (req, res) => {
    const insights = await customerService.getPurchaseInsights({
      page: Number(req.query.page) || 1,
      limit: Number(req.query.limit) || 10,
      branchId: req.user?.branchId || null,
    });
    res.json({ success: true, data: insights });
  }),
];
