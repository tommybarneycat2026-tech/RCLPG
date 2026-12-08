import { body, param, query as q } from 'express-validator';
import * as customerService from '../services/customerService.js';
import * as reportService from '../services/reportService.js';
import { asyncHandler } from '../middleware/errorHandler.js';
import { broadcastRealtime } from '../utils/realtime.js';
import { isAdministratorRole } from '../utils/roles.js';
import { resolveExportBranchId } from '../utils/branchScope.js';

export const listCustomers = [
  q('search').optional().isString(),
  q('includeArchived').optional().isIn(['true', 'false']),
  q('customerTypeId').optional({ values: 'falsy' }).isUUID(),
  q('branchId').optional({ values: 'falsy' }).isString(),
  asyncHandler(async (req, res) => {
    const includeArchived = req.query.includeArchived === 'true';
    const branchId = isAdministratorRole(req.user?.role)
      ? (req.query.branchId && req.query.branchId !== 'all' ? req.query.branchId : null)
      : (req.user?.branchId || null);
    const customers = await customerService.listCustomers(
      req.query.search || '',
      branchId,
      includeArchived,
      req.query.customerTypeId || null,
    );
    res.json({ success: true, data: customers });
  }),
];

export const downloadCustomerList = [
  q('search').optional().isString(),
  q('customerId').optional({ values: 'falsy' }).isString(),
  q('includeArchived').optional().isIn(['true', 'false']),
  q('customerTypeId').optional({ values: 'falsy' }).isUUID(),
  q('branchId').optional({ values: 'falsy' }).isString(),
  q('provinceCode').optional({ values: 'falsy' }).isString(),
  q('municipalityCode').optional({ values: 'falsy' }).isString(),
  q('barangayCode').optional({ values: 'falsy' }).isString(),
  q('purchaseFilter').optional({ values: 'falsy' }).isIn(['all', '19_below', '20_24', '25_28', '29_30', '25_30']),
  q('filterSummary').optional({ values: 'falsy' }).isString().isLength({ max: 300 }),
  asyncHandler(async (req, res) => {
    const branchId = resolveExportBranchId(req);
    const rows = await customerService.getCustomersForExport({
      branchId,
      includeArchived: req.query.includeArchived === 'true',
      customerTypeId: req.query.customerTypeId || null,
      search: req.query.search || '',
      customerId: req.query.customerId || null,
      provinceCode: req.query.provinceCode || '',
      municipalityCode: req.query.municipalityCode || '',
      barangayCode: req.query.barangayCode || '',
      purchaseFilter: req.query.purchaseFilter || 'all',
    });
    const title = req.query.includeArchived === 'true' ? 'RCLPG Customer List (Archived)' : 'RCLPG Customer List';
    const buffer = await reportService.buildCustomerListPdfBuffer(
      rows,
      title,
      req.query.filterSummary || 'All customers',
      req.user?.name,
    );
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="RCLPG_Customer_List_${Date.now()}.pdf"`);
    res.send(buffer);
  }),
];

export const updateCustomer = [
  param('customerId').notEmpty(),
  body('name').trim().notEmpty().withMessage('Name is required'),
  body('customer_type_id').optional({ values: 'falsy' }).isUUID().withMessage('Invalid customer type'),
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
        customerTypeId: req.body.customer_type_id,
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
  q('branchId').optional({ values: 'falsy' }).isString(),
  q('search').optional({ values: 'falsy' }).isString(),
  q('provinceCode').optional({ values: 'falsy' }).isString(),
  q('municipalityCode').optional({ values: 'falsy' }).isString(),
  q('barangayCode').optional({ values: 'falsy' }).isString(),
  q('customerTypeId').optional({ values: 'falsy' }).isUUID(),
  q('purchaseFilter').optional({ values: 'falsy' }).isString(),
  asyncHandler(async (req, res) => {
    const branchId = isAdministratorRole(req.user?.role)
      ? (req.query.branchId && req.query.branchId !== 'all' ? req.query.branchId : null)
      : (req.user?.branchId || null);
    const insights = await customerService.getPurchaseInsights({
      page: Number(req.query.page) || 1,
      limit: Number(req.query.limit) || 10,
      branchId,
      search: req.query.search || '',
      provinceCode: req.query.provinceCode || '',
      municipalityCode: req.query.municipalityCode || '',
      barangayCode: req.query.barangayCode || '',
      customerTypeId: req.query.customerTypeId || '',
      purchaseFilter: req.query.purchaseFilter || 'all',
    });
    res.json({ success: true, data: insights });
  }),
];

export const createCustomer = [
  body('name').trim().notEmpty().withMessage('Name is required'),
  body('customer_type_id').isUUID().withMessage('Customer type is required'),
  body('location').optional({ values: 'falsy' }).trim(),
  body('phoneNumber').optional({ values: 'falsy' }).trim(),
  body('provinceCode').optional({ values: 'falsy' }).isString(),
  body('municipalityCode').optional({ values: 'falsy' }).isString(),
  body('barangayCode').optional({ values: 'falsy' }).isString(),
  body('streetAddress').optional({ values: 'falsy' }).trim().isString(),
  asyncHandler(async (req, res) => {
    const branchId = isAdministratorRole(req.user?.role)
      ? (req.body.branchId || req.user?.branchId || null)
      : (req.user?.branchId || null);
    const customer = await customerService.createCustomer({
      name: req.body.name,
      location: req.body.location,
      phoneNumber: req.body.phoneNumber,
      provinceCode: req.body.provinceCode,
      municipalityCode: req.body.municipalityCode,
      barangayCode: req.body.barangayCode,
      streetAddress: req.body.streetAddress,
      customerTypeId: req.body.customer_type_id,
      branchId,
    });
    broadcastRealtime('customers:changed', { action: 'created', customer });
    res.status(201).json({ success: true, data: customer });
  }),
];

export const listCustomerTypes = asyncHandler(async (_req, res) => {
  const data = await customerService.listCustomerTypes();
  res.json({ success: true, data });
});
