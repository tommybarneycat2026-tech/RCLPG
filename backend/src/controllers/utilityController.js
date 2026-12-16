import { body, param, query as q } from "express-validator";
import { asyncHandler, AppError } from "../middleware/errorHandler.js";
import { broadcastRealtime } from "../utils/realtime.js";
import { validate } from "../middleware/validate.js";
import { EXPORT_PERIODS, describeExportPeriod } from "../utils/dateFilters.js";
import { resolveExportBranchId } from "../utils/branchScope.js";
import { isAdministratorRole } from "../utils/roles.js";
import * as utilityService from "../services/utilityService.js";
import * as reportService from "../services/reportService.js";
import { logAudit, safeLookup, diffChanges, peso } from "../utils/auditLog.js";

const UTILITY_AUDIT_FIELDS = [
  ["name", "Name"],
  ["branch_name", "Branch"],
  ["stock_quantity", "Stock"],
  ["original_price", "Original Price"],
  ["retail_price", "Retail Price"],
];

const UTILITY_SALE_AUDIT_FIELDS = [
  ["customer_name", "Customer"],
  ["utility_name", "Utility"],
  ["sale_quantity", "Quantity"],
  ["unit_price", "Unit Price"],
  ["total_amount", "Total Amount"],
];

const snapshot = (record, fields) =>
  Object.fromEntries(fields.map(([key, label]) => [label, record?.[key] ?? null]));

export const listUtilities = [
  q("search").optional().isString(),
  q("includeArchived").optional().isIn(["true", "false"]),
  q("branchId").optional({ values: "falsy" }).isUUID(),
  asyncHandler(async (req, res) => {
    const data = await utilityService.listUtilities({
      search: req.query.search || "",
      includeArchived: req.query.includeArchived === "true",
      branchId: req.query.branchId || req.user?.branchId || null,
    });
    res.json({ success: true, data });
  }),
];

export const createUtility = [
  body("utilityId").optional({ values: "falsy" }).isUUID(),
  body("name").optional().trim(),
  body("stockQuantity").isInt({ min: 0 }),
  body("originalPrice").isFloat({ min: 0 }),
  body("retailPrice").isFloat({ min: 0 }),
  body("branchId").optional({ values: "falsy" }).isUUID(),
  asyncHandler(async (req, res) => {
    const data = await utilityService.createUtility(req.body, req.body.branchId || req.user?.branchId || null);
    logAudit(req, {
      module: "Utility Inventory",
      action: "Create",
      entityId: data?.utility_id,
      branchId: data?.branch_id,
      description: `Added utility "${data?.name}" — stock ${data?.stock_quantity}, retail ${peso(data?.retail_price)}`,
      details: { record: snapshot(data, UTILITY_AUDIT_FIELDS) },
    });
    broadcastRealtime("utilities:changed", { action: "created", utility: data });
    res.status(201).json({ success: true, data });
  }),
];

export const updateUtility = [
  param("utilityId").isUUID(),
  body("name").optional().trim().notEmpty(),
  body("stockQuantity").optional().isInt({ min: 0 }),
  body("originalPrice").optional().isFloat({ min: 0 }),
  body("retailPrice").optional().isFloat({ min: 0 }),
  body("branchId").optional({ values: "falsy" }).isUUID(),
  body("originalBranchId").optional({ values: "falsy" }).isUUID(),
  asyncHandler(async (req, res) => {
    const before = await safeLookup(() =>
      utilityService.getUtilityById(req.params.utilityId, req.body.originalBranchId || req.body.branchId || req.user?.branchId || null),
    );
    const data = await utilityService.updateUtility(req.params.utilityId, req.body, req.body.branchId || req.user?.branchId || null);
    logAudit(req, {
      module: "Utility Inventory",
      action: "Update",
      entityId: req.params.utilityId,
      branchId: data?.branch_id,
      description: `Edited utility "${data?.name}"`,
      details: { changes: diffChanges(before, data, UTILITY_AUDIT_FIELDS) },
    });
    broadcastRealtime("utilities:changed", { action: "updated", utility: data });
    res.json({ success: true, data });
  }),
];

export const addUtilityStock = [
  param("utilityId").isUUID(),
  body("quantity").isInt({ min: 1 }).withMessage("Quantity must be a whole number of at least 1"),
  body("branchId").optional({ values: "falsy" }).isUUID(),
  validate,
  asyncHandler(async (req, res) => {
    const branchId = req.body.branchId || req.user?.branchId || null;
    const { utility, previousStock, addedQuantity } = await utilityService.addUtilityStock(
      req.params.utilityId,
      req.body.quantity,
      branchId,
    );
    logAudit(req, {
      module: "Utility Inventory",
      action: "Add Stock",
      entityId: req.params.utilityId,
      branchId,
      description: `Added ${addedQuantity} stock to utility "${utility?.name}" (${previousStock} → ${utility?.stock_quantity})`,
      details: { changes: [{ field: "Stock", from: previousStock, to: utility?.stock_quantity }], addedQuantity },
    });
    broadcastRealtime("utilities:changed", { action: "stock-updated", utility });
    res.json({ success: true, data: utility });
  }),
];

export const transferUtilityStock = [
  param("utilityId").isUUID(),
  body("quantity").isInt({ min: 1 }).withMessage("Quantity must be a whole number of at least 1"),
  body("fromBranchId").isUUID().withMessage("Select a source branch"),
  body("toBranchId").isUUID().withMessage("Select a destination branch"),
  validate,
  asyncHandler(async (req, res) => {
    const { fromBranchId, toBranchId } = req.body;
    const { fromUtility, toUtility, quantity, sourcePreviousStock, destinationPreviousStock } =
      await utilityService.transferUtilityStock(req.params.utilityId, req.body.quantity, fromBranchId, toBranchId);
    const fromName = fromUtility?.branch_name || "source branch";
    const toName = toUtility?.branch_name || "destination branch";
    const description = `Transferred ${quantity} stock of utility "${fromUtility?.name}" from ${fromName} to ${toName}`;
    logAudit(req, {
      module: "Utility Inventory",
      action: "Transfer Stock",
      entityId: req.params.utilityId,
      branchId: fromBranchId,
      description: `${description} (${fromName}: ${sourcePreviousStock} → ${fromUtility?.stock_quantity})`,
      details: {
        changes: [{ field: "Stock", from: sourcePreviousStock, to: fromUtility?.stock_quantity }],
        transferredQuantity: quantity,
        toBranchId,
      },
    });
    logAudit(req, {
      module: "Utility Inventory",
      action: "Transfer Stock",
      entityId: req.params.utilityId,
      branchId: toBranchId,
      description: `${description} (${toName}: ${destinationPreviousStock} → ${toUtility?.stock_quantity})`,
      details: {
        changes: [{ field: "Stock", from: destinationPreviousStock, to: toUtility?.stock_quantity }],
        transferredQuantity: quantity,
        fromBranchId,
      },
    });
    broadcastRealtime("utilities:changed", { action: "stock-transferred", utility: toUtility });
    res.json({ success: true, data: { from: fromUtility, to: toUtility, quantity } });
  }),
];

export const archiveUtility = [
  param("utilityId").isUUID(),
  asyncHandler(async (req, res) => {
    const data = await utilityService.archiveUtility(req.params.utilityId, req.user?.branchId || null);
    const archived = await safeLookup(() => utilityService.getUtilityById(req.params.utilityId, data?.branch_id));
    logAudit(req, {
      module: "Utility Inventory",
      action: "Archive",
      entityId: req.params.utilityId,
      branchId: data?.branch_id,
      description: `Archived utility "${archived?.name || req.params.utilityId}"`,
      details: { record: snapshot(archived || data, UTILITY_AUDIT_FIELDS) },
    });
    broadcastRealtime("utilities:changed", { action: "archived", utility: data });
    res.json({ success: true, data });
  }),
];

export const listUtilitySales = [
  q("page").optional().isInt({ min: 1 }),
  q("limit").optional().isInt({ min: 1, max: 100 }),
  q("date").optional({ values: "falsy" }).isISO8601(),
  q("customerName").optional().isString(),
  q("utilityName").optional().isString(),
  asyncHandler(async (req, res) => {
    const result = await utilityService.listUtilitySales({
      page: Number(req.query.page) || 1,
      limit: Number(req.query.limit) || 10,
      date: req.query.date || "",
      customerName: req.query.customerName || "",
      utilityName: req.query.utilityName || "",
      branchId: req.user?.branchId || null,
    });
    res.json({ success: true, ...result });
  }),
];

export const downloadUtilitySales = [
  q("period").isIn(EXPORT_PERIODS).withMessage("Please select a valid report period"),
  q("startDate").optional({ values: "falsy" }).isISO8601(),
  q("endDate").optional({ values: "falsy" }).isISO8601(),
  q("customerName").optional().isString(),
  q("utilityName").optional().isString(),
  q("branchId").optional({ values: "falsy" }).isString(),
  asyncHandler(async (req, res) => {
    const { period, startDate, endDate } = req.query;
    if (period === "single" && !startDate) throw new AppError("A date is required", 400);
    if (period === "custom" && (!startDate || !endDate)) throw new AppError("Start and end dates are required for custom range", 400);
    if (period === "custom" && startDate > endDate) throw new AppError("Start date cannot be after end date", 400);

    const rows = await utilityService.getUtilitySalesForExport({
      period,
      startDate,
      endDate,
      customerName: req.query.customerName || "",
      utilityName: req.query.utilityName || "",
      branchId: resolveExportBranchId(req),
    });
    const buffer = await reportService.buildUtilitySalesPdfBuffer(
      rows,
      "RCLPG Utility Sales",
      describeExportPeriod(period, startDate, endDate),
      req.user?.name,
      "",
      // Summary Totals are shown to administrators only.
      { includeSummaryTotals: isAdministratorRole(req.user?.role) },
    );
    logAudit(req, {
      module: "Report Download",
      action: "Download",
      branchId: resolveExportBranchId(req),
      description: `Downloaded Utility Sales PDF (${describeExportPeriod(period, startDate, endDate)}, ${rows.length} rows)`,
      details: { report: "Utility Sales", format: "PDF", rowCount: rows.length, filters: req.query },
    });
    res.setHeader("Content-Type", "application/pdf");
    res.setHeader("Content-Disposition", `attachment; filename="RCLPG_Utility_Sales_${period}_${Date.now()}.pdf"`);
    res.send(buffer);
  }),
];

export const createUtilitySale = [
  body("utilityId").isUUID(),
  body("quantity").isInt({ min: 1 }),
  body("unitPrice").isFloat({ min: 0 }),
  body("customerId").optional({ values: "falsy" }).isUUID(),
  body("customerName").optional().trim(),
  body("branchId").optional({ values: "falsy" }).isUUID(),
  asyncHandler(async (req, res) => {
    const data = await utilityService.createUtilitySale(req.body, req.body.branchId || req.user?.branchId || null);
    logAudit(req, {
      module: "Utility Sale",
      action: "Create",
      entityId: data?.utility_sale_id,
      branchId: data?.branch_id,
      description: `Recorded utility sale to ${data?.customer_name || "walk-in customer"}: ${data?.sale_quantity} x ${data?.utility_name || "utility"} — ${peso(data?.total_amount)}`,
      details: { record: snapshot(data, UTILITY_SALE_AUDIT_FIELDS) },
    });
    broadcastRealtime("utility_sales:changed", { action: "created", sale: data });
    broadcastRealtime("utilities:changed", { action: "stock-updated", utilityId: data.utility_id });
    res.status(201).json({ success: true, data });
  }),
];

export const updateUtilitySale = [
  param("utilitySaleId").isUUID(),
  body("utilityId").isUUID(),
  body("quantity").isInt({ min: 1 }),
  body("unitPrice").isFloat({ min: 0 }),
  body("customerId").optional({ values: "falsy" }).isUUID(),
  body("customerName").optional().trim(),
  body("branchId").optional({ values: "falsy" }).isUUID(),
  asyncHandler(async (req, res) => {
    const before = await safeLookup(() => utilityService.getUtilitySaleById(req.params.utilitySaleId, null));
    const data = await utilityService.updateUtilitySale(req.params.utilitySaleId, req.body, req.body.branchId || req.user?.branchId || null);
    logAudit(req, {
      module: "Utility Sale",
      action: "Update",
      entityId: req.params.utilitySaleId,
      branchId: data?.branch_id,
      description: `Edited utility sale of ${data?.customer_name || "walk-in customer"}: ${data?.sale_quantity} x ${data?.utility_name || "utility"} — ${peso(data?.total_amount)}`,
      details: { changes: diffChanges(before, data, UTILITY_SALE_AUDIT_FIELDS) },
    });
    broadcastRealtime("utility_sales:changed", { action: "updated", sale: data });
    broadcastRealtime("utilities:changed", { action: "stock-updated", utilityId: data.utility_id });
    res.json({ success: true, data });
  }),
];

export const deleteUtilitySale = [
  param("utilitySaleId").isUUID(),
  asyncHandler(async (req, res) => {
    const before = await safeLookup(() => utilityService.getUtilitySaleById(req.params.utilitySaleId, null));
    const data = await utilityService.deleteUtilitySale(req.params.utilitySaleId, req.user?.branchId || null);
    logAudit(req, {
      module: "Utility Sale",
      action: "Delete",
      entityId: req.params.utilitySaleId,
      branchId: before?.branch_id,
      description: before
        ? `Deleted utility sale of ${before.customer_name || "walk-in customer"}: ${before.sale_quantity} x ${before.utility_name} — ${peso(before.total_amount)}`
        : `Deleted utility sale ${req.params.utilitySaleId}`,
      details: before ? { deletedRecord: snapshot(before, UTILITY_SALE_AUDIT_FIELDS) } : null,
    });
    broadcastRealtime("utility_sales:changed", { action: "deleted", sale: data });
    broadcastRealtime("utilities:changed", { action: "stock-restored" });
    res.json({ success: true, data });
  }),
];
