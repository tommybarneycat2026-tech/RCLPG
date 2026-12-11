import { Router } from "express";
import { validate } from "../middleware/validate.js";
import { authenticate, requireAdministrator, requireAllBranchAccess } from "../middleware/auth.js";
import * as dashboardController from "../controllers/dashboardController.js";

const router = Router();

router.use(authenticate);

// General dashboard metrics, the summary cards and the on-screen Sales Report
// are visible to every authenticated user. Branch scope is enforced by
// resolveExportBranchId: staff assigned to a branch only see that branch.
// Sales Report downloads and the legacy generic export stay admin-only.
router.get("/metrics", dashboardController.getMetrics);
router.get("/summary-cards", ...dashboardController.getSummaryCards, validate);
router.get("/sales-report", ...dashboardController.getSalesReport, validate);
router.get("/daily-metrics", ...dashboardController.getDailyMetrics, validate);
router.get("/utility-report", ...dashboardController.getUtilitySalesReport, validate);
router.get(
  "/export",
  requireAdministrator,
  ...dashboardController.exportReport,
  validate,
);
router.get(
  "/download-sales-report",
  requireAdministrator,
  ...dashboardController.downloadSalesReport,
  validate,
);
router.get(
  "/download-sales-log",
  // "All Branches" staff may download the log too, without income summaries.
  requireAllBranchAccess,
  ...dashboardController.downloadSalesLog,
  validate,
);
router.get(
  "/download-expense-log",
  requireAllBranchAccess,
  ...dashboardController.downloadExpenseLog,
  validate,
);
router.get(
  "/download-credit-log",
  requireAllBranchAccess,
  ...dashboardController.downloadCreditLog,
  validate,
);

export default router;
