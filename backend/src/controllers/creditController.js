import { body, param } from 'express-validator';
import * as creditService from '../services/creditService.js';
import { asyncHandler } from '../middleware/errorHandler.js';
import { broadcastRealtime } from '../utils/realtime.js';
import * as salesService from '../services/salesService.js';
import { logAudit, safeLookup, peso, productLabel } from '../utils/auditLog.js';

export const listCreditRegister = asyncHandler(async (req, res) => {
  const data = await creditService.getCreditRegister(req.user?.branchId || null);
  res.json({ success: true, data });
});

export const getCreditSummary = [
  param('saleId').isUUID(),
  asyncHandler(async (req, res) => {
    const data = await creditService.getCreditSummary(req.params.saleId, req.user?.branchId || null);
    res.json({ success: true, data });
  }),
];

export const getPaymentHistory = [
  param('saleId').isUUID(),
  asyncHandler(async (req, res) => {
    const saleId = req.params.saleId;
    const [history, summary] = await Promise.all([
      creditService.getPaymentHistory(saleId),
      creditService.getCreditSummary(saleId, req.user?.branchId || null),
    ]);
    res.json({
      success: true,
      data: {
        history: history.map((h) => ({ ...h, balance_paid: Number(h.balance_paid) })),
        totalPaid: summary.total_paid,
        remainingCredit: summary.remaining_credit,
      },
    });
  }),
];

export const createPayment = [
  param('saleId').isUUID(),
  body('amount').isFloat({ min: 0.01 }).withMessage('Payment amount must be greater than zero'),
  asyncHandler(async (req, res) => {
    const result = await creditService.createInstallmentPayment(
      req.params.saleId,
      req.body.amount,
      req.user?.branchId || null
    );
    const sale = await safeLookup(() => salesService.getSaleById(req.params.saleId));
    logAudit(req, {
      module: 'Credit Payment',
      action: 'Create',
      entityId: result?.record?.credit_id || req.params.saleId,
      branchId: sale?.branch_id,
      description: `Recorded credit settlement of ${peso(req.body.amount)} from ${sale?.customer_name || 'customer'} (${productLabel(sale)}) — remaining ${peso(result?.remainingCredit)}`,
      details: {
        saleId: req.params.saleId,
        amountPaid: Number(req.body.amount),
        totalPaid: result?.totalPaid ?? null,
        remainingCredit: result?.remainingCredit ?? null,
      },
    });
    broadcastRealtime('credits:changed', { action: 'payment-recorded', saleId: req.params.saleId, result });
    broadcastRealtime('sales:changed', { action: 'credit-payment-recorded', saleId: req.params.saleId, result });
    res.status(201).json({ success: true, data: result });
  }),
];

export const updateCreditPayment = [
  param('creditId').isUUID(),
  body('amount').isFloat({ min: 0.01 }).withMessage('Payment amount must be greater than zero'),
  body('date').optional({ values: 'falsy' }).isISO8601().withMessage('Please enter a valid date'),
  asyncHandler(async (req, res) => {
    const before = await safeLookup(() => creditService.getPaymentRecordById(req.params.creditId));
    const result = await creditService.updatePaymentRecord(req.params.creditId, req.body.amount, req.body.date || null);
    const changes = [];
    if (before && Number(before.balance_paid) !== Number(result?.balance_paid)) {
      changes.push({ field: 'Amount Paid', from: Number(before.balance_paid), to: Number(result?.balance_paid) });
    }
    if (before && String(before.date_paid) !== String(result?.date_paid)) {
      changes.push({ field: 'Date Paid', from: before.date_paid, to: result?.date_paid });
    }
    logAudit(req, {
      module: 'Credit Payment',
      action: 'Update',
      entityId: req.params.creditId,
      branchId: before?.branch_id,
      description: `Edited credit payment of ${before?.customer_name || 'customer'}: ${before ? `${peso(before.balance_paid)} → ` : ''}${peso(result?.balance_paid)}`,
      details: { saleId: result?.sales_id || before?.sales_id || null, changes },
    });
    broadcastRealtime('credits:changed', { action: 'payment-updated', creditId: req.params.creditId, result });
    broadcastRealtime('sales:changed', { action: 'credit-payment-updated', creditId: req.params.creditId, result });
    res.json({ success: true, data: result });
  }),
];

export const deleteCreditPayment = [
  param('creditId').isUUID(),
  asyncHandler(async (req, res) => {
    const before = await safeLookup(() => creditService.getPaymentRecordById(req.params.creditId));
    const result = await creditService.deletePaymentRecord(req.params.creditId);
    logAudit(req, {
      module: 'Credit Payment',
      action: 'Delete',
      entityId: req.params.creditId,
      branchId: before?.branch_id,
      description: before
        ? `Deleted credit payment of ${peso(before.balance_paid)} from ${before.customer_name || 'customer'}`
        : `Deleted credit payment ${req.params.creditId}`,
      details: before
        ? { saleId: before.sales_id, deletedRecord: { 'Amount Paid': Number(before.balance_paid), 'Date Paid': before.date_paid } }
        : null,
    });
    broadcastRealtime('credits:changed', { action: 'payment-deleted', creditId: req.params.creditId, result });
    broadcastRealtime('sales:changed', { action: 'credit-payment-deleted', creditId: req.params.creditId, result });
    res.json({ success: true, data: result });
  }),
];
