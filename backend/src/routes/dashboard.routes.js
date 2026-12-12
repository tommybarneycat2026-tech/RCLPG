import { Router } from "express";
import { withValidation } from "../middleware/validate.js";
import { authenticate, requireAdministrator, requireAllBranchAccess } from "../middleware/auth.js";
import * as dashboardController from "../controllers/dashboardController.js";

const router = Router();

router.use(authenticate);

// General dashboard metrics, the summary cards and the on-screen Sales Report
// are visible to every authenticated user. Branch scope is enforced by
// resolveExportBranchId: staff assigned to a branch only see that branch.
// Sales Report downloads and the legacy generic export stay admin-only.
router.get("/metrics", dashboardController.getMetrics);
router.get("/summary-cards", ...withValidation(dashboardController.getSummaryCards));
router.get("/sales-report", ...withValidation(dashboardController.getSalesReport));
router.get("/daily-metrics", ...withValidation(dashboardController.getDailyMetrics));
router.get("/utility-report", ...withValidation(dashboardController.getUtilitySalesReport));
router.get(
  "/export",
  requireAdministrator,
  ...withValidation(dashboardController.exportReport)
);
router.get(
  "/download-sales-report",
  requireAdministrator,
  ...withValidation(dashboardController.downloadSalesReport)
);
router.get(
  "/download-sales-log",
  // "All Branches" staff may download the log too, without income summaries.
  requireAllBranchAccess,
  ...withValidation(dashboardController.downloadSalesLog)
);
router.get(
  "/download-expense-log",
  requireAllBranchAccess,
  ...withValidation(dashboardController.downloadExpenseLog)
);
router.get(
  "/download-credit-log",
  requireAllBranchAccess,
  ...withValidation(dashboardController.downloadCreditLog)
);

export default router;
