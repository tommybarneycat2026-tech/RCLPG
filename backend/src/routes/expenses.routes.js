import { Router } from "express";
import { withValidation } from "../middleware/validate.js";
import { authenticate, requireAdministrator } from "../middleware/auth.js";
import * as expenseController from "../controllers/expenseController.js";

const router = Router();

router.use(authenticate);

// Any authenticated user (staff or admin) may log a new expense and view
// the list. Editing/removing an existing expense is admin-only.
router.get("/", ...withValidation(expenseController.listExpenses));
router.get("/categories", expenseController.getExpenseCategories);
router.get("/names", expenseController.getUniqueExpenseNames);
router.post("/", ...withValidation(expenseController.createExpense));
router.put(
  "/:expensesId",
  requireAdministrator,
  ...withValidation(expenseController.updateExpense)
);
router.delete(
  "/:expensesId",
  requireAdministrator,
  ...withValidation(expenseController.deleteExpense)
);

export default router;
