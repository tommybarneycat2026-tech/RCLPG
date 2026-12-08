import { query as q } from "express-validator";
import * as salesService from "../services/salesService.js";
import * as productService from "../services/productService.js";
import * as reportService from "../services/reportService.js";
import * as creditService from "../services/creditService.js";
import * as expenseService from "../services/expenseService.js";
import * as utilityService from "../services/utilityService.js";
import { asyncHandler } from "../middleware/errorHandler.js";
import { isAdministratorRole } from "../utils/roles.js";
import { resolveExportBranchId } from "../utils/branchScope.js";
import { describeExportPeriod } from "../utils/dateFilters.js";

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const isUuid = (value) => UUID_PATTERN.test(String(value));

export const getMetrics = asyncHandler(async (req, res) => {
  // Brand-level sales distribution now lives inside the Sales Report
  // section (admin-only, filter-aware) instead of the general dashboard
  // metrics payload that every authenticated user (including staff) reads.
  const [salesMetrics, inventoryMetrics, lowStock] = await Promise.all([
    salesService.getDashboardSalesMetrics(req.user?.branchId || null),
    productService.getInventoryMetrics(req.user?.branchId || null),
    productService.getLowStockProducts(req.user?.branchId || null),
  ]);

  res.json({
    success: true,
    data: {
      totalItemsSold: salesMetrics.total_items_sold,
      totalRevenue: Number(salesMetrics.total_revenue),
      totalFilledStock: inventoryMetrics.total_filled,
      totalEmptyStock: inventoryMetrics.total_empty,
      lowStockCount: lowStock.length,
      lowStockProducts: lowStock,
    },
  });
});

export const exportReport = [
  q("format").isIn(["excel", "pdf"]).withMessage("Format must be excel or pdf"),
  q("period")
    .isIn(["current_day", "daily", "monthly", "yearly", "custom"])
    .withMessage("Invalid period"),
  q("startDate").optional().isISO8601(),
  q("endDate").optional().isISO8601(),
  asyncHandler(async (req, res) => {
    const { format, period, startDate, endDate } = req.query;
    const rows = await salesService.getReportRows(period, startDate, endDate, req.user?.branchId || null);

    if (rows.length === 0) {
      return res
        .status(404)
        .json({ success: false, message: "No sales data for selected period" });
    }

    const title = `RCLPG Sales Report - ${period}`;
    const filenameBase = `RCLPG_Sales_${period}_${Date.now()}`;

    if (format === "excel") {
      const buffer = await reportService.buildExcelBuffer(rows, title);
      res.setHeader(
        "Content-Type",
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      );
      res.setHeader(
        "Content-Disposition",
        `attachment; filename="${filenameBase}.xlsx"`,
      );
      return res.send(Buffer.from(buffer));
    }

    const buffer = await reportService.buildPdfBuffer(rows, title);
    res.setHeader("Content-Type", "application/pdf");
    res.setHeader(
      "Content-Disposition",
      `attachment; filename="${filenameBase}.pdf"`,
    );
    return res.send(buffer);
  }),
];

export const getSalesReport = [
  q("quickFilter")
    .optional()
    .isIn(["today", "week", "month", "year", "first_half", "second_half", "custom"]),
  q("startDate").optional().isISO8601(),
  q("endDate").optional().isISO8601(),
  q("branchId").optional({ values: "falsy" }).custom((value) => value === "all" || isUuid(value)),
  asyncHandler(async (req, res) => {
    const data = await salesService.getSalesReport({
      quickFilter: req.query.quickFilter || "month",
      startDate: req.query.startDate,
      endDate: req.query.endDate,
      branchId: resolveExportBranchId(req),
    });
    res.json({ success: true, data });
  }),
];

export const getUtilitySalesReport = [
  q("quickFilter")
    .optional()
    .isIn(["today", "week", "month", "year", "first_half", "second_half", "custom"]),
  q("startDate").optional().isISO8601(),
  q("endDate").optional().isISO8601(),
  q("branchId").optional({ values: "falsy" }).custom((value) => value === "all" || isUuid(value)),
  asyncHandler(async (req, res) => {
    const data = await utilityService.getUtilitySalesReport({
      quickFilter: req.query.quickFilter || "month",
      startDate: req.query.startDate,
      endDate: req.query.endDate,
      branchId: resolveExportBranchId(req),
    });
    res.json({ success: true, data });
  }),
];

export const getDailyMetrics = [
  q("quickFilter")
    .optional()
    .isIn(["today", "week", "month", "year", "first_half", "second_half", "custom"]),
  q("startDate").optional().isISO8601(),
  q("endDate").optional().isISO8601(),
  q("branchId").optional({ values: "falsy" }).custom((value) => value === "all" || isUuid(value)),
  asyncHandler(async (req, res) => {
    const data = await salesService.getDailyMetrics({
      quickFilter: req.query.quickFilter || "month",
      startDate: req.query.startDate,
      endDate: req.query.endDate,
      branchId: resolveExportBranchId(req),
    });
    res.json({ success: true, data });
  }),
];

export const downloadSalesLog = [
  q("period")
    .isIn(["today", "daily", "weekly", "monthly", "first_half", "second_half", "yearly", "single", "custom"]).withMessage("Invalid period"),
  q("startDate").optional().isISO8601(),
  q("branchId").optional({ values: "falsy" }).isString(),
  asyncHandler(async (req, res) => {
    const { period, startDate, endDate, format } = req.query;
    const branchId = resolveExportBranchId(req);

    const exportPeriod = period === 'today' ? 'current_day' : period;
    const rows =
      format === 'pdf' || !format
        ? await salesService.getSalesLogPdfRows(exportPeriod, startDate, endDate, branchId)
        : await salesService.getReportRows(exportPeriod, startDate, endDate, branchId);

    const analytics =
      format === 'pdf' || !format
        ? await salesService.getSalesReportAnalytics(exportPeriod, startDate, endDate, branchId)
        : null;

    const title = 'RCLPG Customer & Sales Log';
    if (format === 'pdf' || !format) {
      const buffer = await reportService.buildSalesLogPdfBuffer(rows, title, req.user?.name, analytics);
      const filenameBase = `RCLPG_Sales_Log_${period}_${Date.now()}`;
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Content-Disposition', `attachment; filename="${filenameBase}.pdf"`);
      return res.send(buffer);
    }

    const buffer = await reportService.buildSalesLogExcelBuffer(rows, title);
    const filenameBase = `RCLPG_Sales_Log_${period}_${Date.now()}`;
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', `attachment; filename="${filenameBase}.xlsx"`);
    return res.send(Buffer.from(buffer));
  }),
];

export const downloadSalesReport = [
  q('period')
    .isIn(['today', 'daily', 'weekly', 'monthly', 'first_half', 'second_half', 'yearly', 'custom'])
    .withMessage('Invalid period'),
  q('startDate').optional().isISO8601(),
  q('endDate').optional().isISO8601(),
  asyncHandler(async (req, res) => {
    const { period, startDate, endDate, format } = req.query;

    if ((period === 'monthly' || period === 'yearly') && !startDate) {
      return res.status(400).json({ success: false, message: 'Reference date is required for this period' });
    }
    if (period === 'custom' && (!startDate || !endDate)) {
      return res.status(400).json({ success: false, message: 'Start and end dates are required for custom range' });
    }

    const analytics = await salesService.getSalesReportAnalytics(period, startDate, endDate, req.user?.branchId || null);

    const periodLabels = {
      today: 'Today',
      monthly: startDate
        ? new Date(startDate).toLocaleDateString('en-PH', { month: 'long', year: 'numeric' })
        : 'Monthly',
      yearly: startDate ? new Date(startDate).getFullYear() : 'Yearly',
      custom: `${startDate} to ${endDate}`,
      first_half: 'First Half',
      second_half: 'Second Half',
      weekly: 'Weekly',
      daily: startDate || 'Daily',
    };

    const title = 'RCLPG Sales Report';
    if (format === 'pdf' || !format) {
      const buffer = await reportService.buildSalesReportPdfBuffer(
        analytics,
        title,
        periodLabels[period] || period,
        req.user?.name,
      );
      const filenameBase = `RCLPG_Sales_Report_${period}_${Date.now()}`;
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Content-Disposition', `attachment; filename="${filenameBase}.pdf"`);
      return res.send(buffer);
    }

    const buffer = await reportService.buildSalesReportExcelBuffer(analytics, title, periodLabels[period] || period);
    const filenameBase = `RCLPG_Sales_Report_${period}_${Date.now()}`;
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', `attachment; filename="${filenameBase}.xlsx"`);
    return res.send(Buffer.from(buffer));
  }),
];

export const downloadCreditLog = [
  q('period')
    .isIn(['daily', 'weekly', 'monthly', 'first_half', 'second_half', 'yearly', 'single', 'custom'])
    .withMessage('Invalid period'),
  q('startDate').optional({ values: 'falsy' }).isISO8601(),
  q('endDate').optional({ values: 'falsy' }).isISO8601(),
  q('branchId').optional({ values: 'falsy' }).isString(),
  asyncHandler(async (req, res) => {
    const { period, startDate, endDate } = req.query;

    if (period === 'single' && !startDate) {
      return res.status(400).json({ success: false, message: 'Date is required for a custom date' });
    }
    if (period === 'custom' && (!startDate || !endDate)) {
      return res.status(400).json({ success: false, message: 'Start and end dates are required for custom range' });
    }

    // "Daily" without a date means today (Manila business date).
    const exportPeriod = period === 'daily' && !startDate ? 'today' : period;
    const branchId = resolveExportBranchId(req);
    const filtered = await creditService.getCreditRegister(branchId, {
      period: exportPeriod,
      startDate: startDate || null,
      endDate: endDate || null,
    });

    const summary = {
      periodLabel: describeExportPeriod(exportPeriod, startDate, endDate),
      totalOutstanding: filtered.reduce((s, r) => s + (r.remaining_credit || 0), 0),
      totalPaid: filtered.reduce((s, r) => s + (r.total_paid || 0), 0),
      totalRemaining: filtered.reduce((s, r) => s + (r.remaining_credit || 0), 0),
      paidAccounts: filtered.filter((r) => r.remaining_credit <= 0).length,
      unpaidAccounts: filtered.filter((r) => r.remaining_credit > 0).length,
    };

    const buffer = await reportService.buildCreditLogPdfBuffer(filtered, 'RCLPG Credit Log Report', summary, req.user?.name);
    const filenameBase = `RCLPG_Credit_Log_${Date.now()}`;
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="${filenameBase}.pdf"`);
    return res.send(buffer);
  }),
];

export const downloadExpenseLog = [
  q('period')
    .isIn(['today', 'daily', 'week', 'weekly', 'month', 'monthly', 'first_half', 'second_half', 'year', 'yearly', 'single', 'custom'])
    .withMessage('Invalid period'),
  q('startDate').optional().isISO8601(),
  q('endDate').optional().isISO8601(),
  q('branchId').optional().isString(),
  q('expense').optional().isString(),
  asyncHandler(async (req, res) => {
    const { period, startDate, endDate, expense } = req.query;

    if (period === 'custom' && (!startDate || !endDate)) {
      return res.status(400).json({ success: false, message: 'Start and end dates are required for custom range' });
    }

    const branchId = isAdministratorRole(req.admin?.role)
      ? (req.query.branchId && req.query.branchId !== 'all' ? req.query.branchId : null)
      : (req.user?.branchId || null);
    const rows = await expenseService.getExpensesForExport(period, startDate, endDate, branchId, expense || '');
    const buffer = await reportService.buildExpenseLogPdfBuffer(rows, 'RCLPG Expense Log', req.user?.name);
    const filenameBase = `RCLPG_Expense_Log_${Date.now()}`;

    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="${filenameBase}.pdf"`);
    return res.send(buffer);
  }),
];
