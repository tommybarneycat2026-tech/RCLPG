import { query as q } from "express-validator";
import * as auditLogService from "../services/auditLogService.js";
import * as reportService from "../services/reportService.js";
import * as branchService from "../services/branchService.js";
import { asyncHandler, AppError } from "../middleware/errorHandler.js";
import { logAudit, safeLookup } from "../utils/auditLog.js";
import { broadcastRealtime } from "../utils/realtime.js";
import { validate } from "../middleware/validate.js";

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const filterValidators = [
  q("search").optional().isString().isLength({ max: 200 }),
  q("module").optional({ values: "falsy" }).isIn(auditLogService.AUDIT_MODULES),
  q("action").optional({ values: "falsy" }).isIn(auditLogService.AUDIT_ACTIONS),
  q("startDate").optional({ values: "falsy" }).isISO8601(),
  q("endDate").optional({ values: "falsy" }).isISO8601(),
  q("branchId").optional({ values: "falsy" }).custom((value) => value === "all" || UUID_PATTERN.test(String(value))),
];

function readFilters(req) {
  const { startDate, endDate } = req.query;
  if (startDate && endDate && startDate > endDate) {
    throw new AppError("Start date cannot be after end date", 400);
  }
  return {
    search: req.query.search || "",
    module: req.query.module || "",
    action: req.query.action || "",
    startDate: startDate || "",
    endDate: endDate || "",
    branchId: req.query.branchId && req.query.branchId !== "all" ? req.query.branchId : null,
  };
}

async function describeFilters(filters) {
  const parts = [];
  if (filters.search) parts.push(`Search "${filters.search}"`);
  if (filters.module) parts.push(`Module: ${filters.module}`);
  if (filters.action) parts.push(`Action: ${filters.action}`);
  if (filters.branchId) {
    const branch = await safeLookup(() => branchService.getBranchById(filters.branchId));
    parts.push(`Branch: ${branch?.name || filters.branchId}`);
  }
  return parts.join(", ");
}

function describePeriod({ startDate, endDate }) {
  if (startDate && endDate) return startDate === endDate ? startDate : `${startDate} to ${endDate}`;
  if (startDate) return `From ${startDate}`;
  if (endDate) return `Up to ${endDate}`;
  return "All dates";
}

export const listAuditLogs = [
  q("page").optional().isInt({ min: 1 }),
  q("limit").optional().isInt({ min: 1, max: 100 }),
  ...filterValidators,
  validate,
  asyncHandler(async (req, res) => {
    const result = await auditLogService.listAuditLogs({
      page: Number(req.query.page) || 1,
      limit: Number(req.query.limit) || 15,
      ...readFilters(req),
    });
    res.json({ success: true, ...result });
  }),
];

export const getAuditFilterOptions = asyncHandler(async (_req, res) => {
  res.json({
    success: true,
    data: { modules: auditLogService.AUDIT_MODULES, actions: auditLogService.AUDIT_ACTIONS },
  });
});

export const downloadAuditLogs = [
  ...filterValidators,
  validate,
  asyncHandler(async (req, res) => {
    const filters = readFilters(req);
    const [rows, total, filterLabel] = await Promise.all([
      auditLogService.getAuditLogsForExport(filters),
      auditLogService.countAuditLogs(filters),
      describeFilters(filters),
    ]);
    const truncatedNote = total > rows.length ? ` (showing newest ${rows.length} of ${total})` : "";
    const periodLabel = describePeriod(filters);
    const buffer = await reportService.buildAuditLogPdfBuffer(
      rows,
      "RCLPG Audit Logs",
      periodLabel,
      `${filterLabel || "None"}${truncatedNote}`,
      req.user?.name,
    );
    logAudit(req, {
      module: "Report Download",
      action: "Download",
      branchId: filters.branchId,
      description: `Downloaded Audit Logs PDF (${periodLabel}) — ${rows.length} rows`,
      details: { report: "Audit Logs", format: "PDF", rowCount: rows.length, filters: req.query },
    });
    res.setHeader("Content-Type", "application/pdf");
    res.setHeader("Content-Disposition", `attachment; filename="RCLPG_Audit_Logs_${Date.now()}.pdf"`);
    res.send(buffer);
  }),
];

export const countAuditLogs = [
  ...filterValidators,
  validate,
  asyncHandler(async (req, res) => {
    const total = await auditLogService.countAuditLogs(readFilters(req));
    res.json({ success: true, data: { total } });
  }),
];

export const deleteAuditLogs = [
  ...filterValidators,
  validate,
  asyncHandler(async (req, res) => {
    const filters = readFilters(req);
    const deleted = await auditLogService.deleteAuditLogs(filters);
    const filterLabel = await describeFilters(filters);
    // Written after the delete so the record of the deletion always survives it.
    logAudit(req, {
      module: "Audit Log",
      action: "Delete",
      branchId: filters.branchId,
      description: `Deleted ${deleted} audit log${deleted === 1 ? "" : "s"} (${describePeriod(filters)}${filterLabel ? `; ${filterLabel}` : ""})`,
      details: { deletedCount: deleted, filters: req.query },
    });
    broadcastRealtime("audit:changed", { action: "Delete" });
    res.json({ success: true, data: { deleted } });
  }),
];
