import { body, param, query as q } from "express-validator";
import { asyncHandler, AppError } from "../middleware/errorHandler.js";
import { broadcastRealtime } from "../utils/realtime.js";
import { EXPORT_PERIODS, describeExportPeriod } from "../utils/dateFilters.js";
import { resolveExportBranchId } from "../utils/branchScope.js";
import * as utilityService from "../services/utilityService.js";
import * as reportService from "../services/reportService.js";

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
  body("utilityId").optional().isUUID(),
  body("name").optional().trim(),
  body("stockQuantity").isInt({ min: 0 }),
  body("originalPrice").isFloat({ min: 0 }),
  body("retailPrice").isFloat({ min: 0 }),
  body("branchId").optional({ values: "falsy" }).isUUID(),
  asyncHandler(async (req, res) => {
    const data = await utilityService.createUtility(req.body, req.body.branchId || req.user?.branchId || null);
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
    const data = await utilityService.updateUtility(req.params.utilityId, req.body, req.body.branchId || req.user?.branchId || null);
    broadcastRealtime("utilities:changed", { action: "updated", utility: data });
    res.json({ success: true, data });
  }),
];

export const archiveUtility = [
  param("utilityId").isUUID(),
  asyncHandler(async (req, res) => {
    const data = await utilityService.archiveUtility(req.params.utilityId, req.user?.branchId || null);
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
  q("period").isIn(EXPORT_PERIODS).withMessage("Invalid period"),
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
    );
    res.setHeader("Content-Type", "application/pdf");
    res.setHeader("Content-Disposition", `attachment; filename="RCLPG_Utility_Sales_${period}_${Date.now()}.pdf"`);
    res.send(buffer);
  }),
];

export const createUtilitySale = [
  body("utilityId").isUUID(),
  body("quantity").isInt({ min: 1 }),
  body("unitPrice").isFloat({ min: 0 }),
  body("customerId").optional().isUUID(),
  body("customerName").optional().trim(),
  body("branchId").optional({ values: "falsy" }).isUUID(),
  asyncHandler(async (req, res) => {
    const data = await utilityService.createUtilitySale(req.body, req.body.branchId || req.user?.branchId || null);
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
  body("customerId").optional().isUUID(),
  body("customerName").optional().trim(),
  body("branchId").optional({ values: "falsy" }).isUUID(),
  asyncHandler(async (req, res) => {
    const data = await utilityService.updateUtilitySale(req.params.utilitySaleId, req.body, req.body.branchId || req.user?.branchId || null);
    broadcastRealtime("utility_sales:changed", { action: "updated", sale: data });
    broadcastRealtime("utilities:changed", { action: "stock-updated", utilityId: data.utility_id });
    res.json({ success: true, data });
  }),
];

export const deleteUtilitySale = [
  param("utilitySaleId").isUUID(),
  asyncHandler(async (req, res) => {
    const data = await utilityService.deleteUtilitySale(req.params.utilitySaleId, req.user?.branchId || null);
    broadcastRealtime("utility_sales:changed", { action: "deleted", sale: data });
    broadcastRealtime("utilities:changed", { action: "stock-restored" });
    res.json({ success: true, data });
  }),
];
