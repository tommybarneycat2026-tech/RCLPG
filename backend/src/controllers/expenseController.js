import { body, param, query as q } from "express-validator";
import * as expenseService from "../services/expenseService.js";
import { asyncHandler } from "../middleware/errorHandler.js";
import { broadcastRealtime } from "../utils/realtime.js";
import { isAdministratorRole } from "../utils/roles.js";
import { logAudit, safeLookup, diffChanges, peso } from "../utils/auditLog.js";

const EXPENSE_AUDIT_FIELDS = [
  ["expenses", "Expense"],
  ["amount", "Amount"],
  ["date", "Date"],
  ["branch_id", "Branch"],
];

export const listExpenses = [
  q("todayOnly").optional().isIn(["true", "false"]),
  q("quickFilter").optional().isString(),
  q("startDate").optional({ values: "falsy" }).isISO8601(),
  q("endDate").optional({ values: "falsy" }).isISO8601(),
  q("expense").optional().isString(),
  q("branchId").optional().isString(),
  q("page").optional().isInt({ min: 1 }),
  q("limit").optional().isInt({ min: 1, max: 100 }),
  asyncHandler(async (req, res) => {
    const result = await expenseService.listExpenses({
      todayOnly: req.query.todayOnly === "true",
      quickFilter: req.query.quickFilter || "today",
      startDate: req.query.startDate || "",
      endDate: req.query.endDate || "",
      expense: req.query.expense || "",
      page: Number(req.query.page) || 1,
      limit: Number(req.query.limit) || 10,
      branchId: isAdministratorRole(req.admin?.role)
        ? (req.query.branchId && req.query.branchId !== "all"
          ? req.query.branchId
          : null)
        : (req.user?.branchId || null),
    });
    res.json({ success: true, ...result });
  }),
];

export const createExpense = [
  body("expenses")
    .trim()
    .notEmpty()
    .withMessage("Expense category is required"),
  body("amount")
    .isFloat({ min: 0 })
    .withMessage("Amount must be a non-negative number"),
  body("date").optional({ values: "falsy" }).isISO8601().withMessage("Please enter a valid date"),
  body("branchId").optional({ values: "falsy" }).isUUID().withMessage("Please select a valid branch"),
  asyncHandler(async (req, res) => {
    const expense = await expenseService.createExpense({
      expenses: req.body.expenses,
      amount: req.body.amount,
      // Only administrators may choose the date; staff expenses are always dated today (Manila).
      date: isAdministratorRole(req.admin?.role) ? req.body.date : undefined,
      branchId: isAdministratorRole(req.admin?.role)
        ? (req.body.branchId || null)
        : (req.user?.branchId || null),
    });
    logAudit(req, {
      module: "Expense",
      action: "Create",
      entityId: expense?.expenses_id,
      branchId: expense?.branch_id,
      description: `Recorded expense "${expense?.expenses}" — ${peso(expense?.amount)}`,
      details: { record: { Expense: expense?.expenses, Amount: Number(expense?.amount), Date: expense?.date } },
    });
    broadcastRealtime("expenses:changed", { action: "created", expense });
    res.status(201).json({ success: true, data: expense });
  }),
];

export const updateExpense = [
  param("expensesId").custom((value) => /^\d+$/.test(String(value)) || /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(String(value))).withMessage("This expense could not be found. Please refresh and try again."),
  body("expenses")
    .optional()
    .trim()
    .notEmpty()
    .withMessage("Expense category is required"),
  body("amount")
    .optional()
    .isFloat({ min: 0 })
    .withMessage("Amount must be a non-negative number"),
  body("date").optional({ values: "falsy" }).isISO8601().withMessage("Please enter a valid date"),
  body("branchId").optional({ values: "falsy" }).isUUID().withMessage("Please select a valid branch"),
  asyncHandler(async (req, res) => {
    const before = await safeLookup(() => expenseService.getExpenseById(req.params.expensesId));
    const expense = await expenseService.updateExpense(req.params.expensesId, {
      expenses: req.body.expenses,
      amount: req.body.amount,
      date: req.body.date,
      branchId: isAdministratorRole(req.admin?.role)
        ? (req.body.branchId || null)
        : (req.user?.branchId || null),
    });
    logAudit(req, {
      module: "Expense",
      action: "Update",
      entityId: req.params.expensesId,
      branchId: expense?.branch_id,
      description: `Edited expense "${expense?.expenses}" — ${peso(expense?.amount)}`,
      details: { changes: diffChanges(before, expense, EXPENSE_AUDIT_FIELDS) },
    });
    broadcastRealtime("expenses:changed", { action: "updated", expense });
    res.json({ success: true, data: expense });
  }),
];

export const deleteExpense = [
  param("expensesId").custom((value) => /^\d+$/.test(String(value)) || /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(String(value))).withMessage("This expense could not be found. Please refresh and try again."),
  asyncHandler(async (req, res) => {
    const before = await safeLookup(() => expenseService.getExpenseById(req.params.expensesId));
    const expense = await expenseService.deleteExpense(req.params.expensesId);
    logAudit(req, {
      module: "Expense",
      action: "Delete",
      entityId: req.params.expensesId,
      branchId: before?.branch_id,
      description: `Deleted expense "${expense?.expenses}" — ${peso(expense?.amount)}`,
      details: { deletedRecord: { Expense: expense?.expenses, Amount: Number(expense?.amount), Date: expense?.date } },
    });
    broadcastRealtime("expenses:changed", { action: "deleted", expense });
    res.json({ success: true, data: expense });
  }),
];

export const getExpenseCategories = asyncHandler(async (_req, res) => {
  res.json({ success: true, data: expenseService.DEFAULT_EXPENSE_CATEGORIES });
});

export const getUniqueExpenseNames = asyncHandler(async (req, res) => {
  const branchId = isAdministratorRole(req.admin?.role)
    ? (req.query.branchId && req.query.branchId !== "all"
      ? req.query.branchId
      : null)
    : (req.user?.branchId || null);
  const names = await expenseService.getUniqueExpenseNames(branchId);
  res.json({ success: true, data: names });
});
