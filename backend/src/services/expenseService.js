import { query } from "../config/db.js";
import { AppError } from "../middleware/errorHandler.js";
import { DEFAULT_EXPENSE_CATEGORIES } from "../utils/constants.js";
import {
  buildReportDateFilter,
  buildExportDateFilter,
} from "../utils/dateFilters.js";
import { SQL_TODAY, getManilaTodayISO } from "../utils/timezone.js";

export { DEFAULT_EXPENSE_CATEGORIES };

export async function createExpense({ expenses, amount, date, branchId }) {
  const trimmed = expenses?.trim();
  if (!trimmed) {
    throw new AppError("Expense category is required", 400);
  }
  if (amount == null || Number(amount) < 0) {
    throw new AppError("Amount must be a non-negative number", 400);
  }
  if (!branchId) {
    throw new AppError("Select a specific branch before adding an expense", 400);
  }

  const expenseDate = date || getManilaTodayISO();

  const result = await query(
    `INSERT INTO expenses (expenses, amount, date, branch_id)
     VALUES ($1, $2, $3, $4)
     RETURNING expenses_id, expenses, amount, date, branch_id`,
    [trimmed, Number(amount).toFixed(2), expenseDate, branchId],
  );

  return result.rows[0];
}

export async function getExpenseById(expensesId) {
  const result = await query(
    `SELECT expenses_id, expenses, amount, date, branch_id FROM expenses WHERE expenses_id = $1`,
    [expensesId],
  );
  return result.rows[0] || null;
}

export async function updateExpense(expensesId, { expenses, amount, date, branchId }) {
  const existing = await getExpenseById(expensesId);
  if (!existing) throw new AppError("Expense not found", 404);

  const trimmed = expenses?.trim();
  if (expenses !== undefined && !trimmed) {
    throw new AppError("Expense category is required", 400);
  }
  if (amount !== undefined && (amount == null || Number(amount) < 0)) {
    throw new AppError("Amount must be a non-negative number", 400);
  }

  const result = await query(
    `UPDATE expenses
     SET expenses = COALESCE($2, expenses),
         amount = COALESCE($3, amount),
         date = COALESCE($4, date),
         branch_id = COALESCE($5, branch_id)
     WHERE expenses_id = $1
     RETURNING expenses_id, expenses, amount, date, branch_id`,
    [
      expensesId,
      trimmed ?? null,
      amount != null ? Number(amount).toFixed(2) : null,
      date ?? null,
      branchId ?? null,
    ],
  );
  return result.rows[0];
}

export async function deleteExpense(expensesId) {
  const result = await query(
    `DELETE FROM expenses WHERE expenses_id = $1 RETURNING expenses_id, expenses, amount, date`,
    [expensesId],
  );
  if (!result.rows[0]) throw new AppError("Expense not found", 404);
  return result.rows[0];
}

export async function listExpenses({
  todayOnly = false,
  quickFilter = "today",
  startDate = "",
  endDate = "",
  page = 1,
  limit = 10,
  branchId = null,
  expense = "",
} = {}) {
  const offset = (page - 1) * limit;
  const params = [];
  let dateClause = "";
  let branchClause = "";
  let expenseClause = '';

  if (todayOnly) {
    dateClause = `WHERE e.date = ${SQL_TODAY}`;
  } else {
    const { where, params: filterParams } = buildReportDateFilter(
      quickFilter,
      startDate,
      endDate,
      "e.date",
    );
    params.push(...filterParams);
    if (where) {
      dateClause = `WHERE 1=1 ${where}`;
    }
  }

  const trimmedExpense = expense?.trim();
  if (trimmedExpense) {
    expenseClause = ` AND e.expenses = $${params.length + 1}`;
    params.push(trimmedExpense);
  }

  branchClause = branchId ? ` AND e.branch_id = $${params.length + 1}` : '';
  if (branchId) params.push(branchId);
  const countResult = await query(
    `SELECT COUNT(*)::int AS total FROM expenses e ${dateClause}${expenseClause}${branchClause}`,
    params,
  );

  const dataResult = await query(
    `SELECT e.expenses_id, e.expenses, e.amount, e.date,
            e.branch_id, b.name AS branch_name
     FROM expenses e
     LEFT JOIN branches b ON b.branch_id = e.branch_id
     ${dateClause}${expenseClause}${branchClause}
     ORDER BY e.date DESC, e.expenses_id DESC
     LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
    [...params, limit, offset],
  );

  return {
    data: dataResult.rows,
    pagination: {
      page,
      limit,
      total: countResult.rows[0].total,
      totalPages: Math.ceil(countResult.rows[0].total / limit) || 1,
    },
  };
}

export async function getTotalExpenses({
  quickFilter = "month",
  startDate,
  endDate,
  branchId = null,
} = {}) {
  const { where, params } = buildReportDateFilter(
    quickFilter,
    startDate,
    endDate,
    "e.date",
  );
  const queryParams = [...params];
  const branchClause = branchId ? `AND e.branch_id = $${queryParams.length + 1}` : '';
  if (branchId) queryParams.push(branchId);
  const result = await query(
    `SELECT COALESCE(SUM(e.amount), 0)::numeric AS total_expenses
     FROM expenses e
     WHERE 1=1 ${where} ${branchClause}`,
    queryParams,
  );
  return Number(result.rows[0].total_expenses);
}

export async function getDailyExpenseTotals({
  quickFilter = "month",
  startDate,
  endDate,
  branchId = null,
} = {}) {
  const { where, params } = buildReportDateFilter(
    quickFilter,
    startDate,
    endDate,
    "e.date",
  );
  const queryParams = [...params];
  const branchClause = branchId ? `AND e.branch_id = $${queryParams.length + 1}` : '';
  if (branchId) queryParams.push(branchId);
  const result = await query(
    `SELECT e.date, COALESCE(SUM(e.amount), 0)::numeric AS total_expenses
     FROM expenses e
     WHERE 1=1 ${where} ${branchClause}
     GROUP BY e.date
     ORDER BY e.date ASC`,
    queryParams,
  );
  return result.rows.map((row) => ({
    date: row.date,
    totalExpenses: Number(row.total_expenses),
  }));
}

export async function getTotalExpensesForExport(period, startDate, endDate, branchId = null) {
  const { where, params } = buildExportDateFilter(
    period,
    startDate,
    endDate,
    "e.date",
  );
  const queryParams = [...params];
  const branchClause = branchId ? `AND e.branch_id = $${queryParams.length + 1}` : '';
  if (branchId) queryParams.push(branchId);
  const result = await query(
    `SELECT COALESCE(SUM(e.amount), 0)::numeric AS total_expenses
     FROM expenses e
     WHERE 1=1 ${where} ${branchClause}`,
    queryParams,
  );
  return Number(result.rows[0].total_expenses);
}

export async function getDailyExpenseTotalsForExport(
  period,
  startDate,
  endDate,
  branchId = null,
) {
  const { where, params } = buildExportDateFilter(
    period,
    startDate,
    endDate,
    "e.date",
  );
  const queryParams = [...params];
  const branchClause = branchId ? `AND e.branch_id = $${queryParams.length + 1}` : '';
  if (branchId) queryParams.push(branchId);
  const result = await query(
    `SELECT e.date, COALESCE(SUM(e.amount), 0)::numeric AS total_expenses
     FROM expenses e
     WHERE 1=1 ${where} ${branchClause}
     GROUP BY e.date
     ORDER BY e.date ASC`,
    queryParams,
  );
  return result.rows.map((row) => ({
    date: row.date,
    totalExpenses: Number(row.total_expenses),
  }));
}

export async function getExpensesForExport(period, startDate, endDate, branchId = null, expense = '') {
  const { where, params } = buildExportDateFilter(
    period,
    startDate,
    endDate,
    "e.date",
  );
  const queryParams = [...params];
  let expenseClause = '';
  const trimmedExpense = expense?.trim();
  if (trimmedExpense) {
    expenseClause = `AND e.expenses = $${queryParams.length + 1}`;
    queryParams.push(trimmedExpense);
  }
  const branchClause = branchId ? `AND e.branch_id = $${queryParams.length + 1}` : '';
  if (branchId) queryParams.push(branchId);

  const result = await query(
    `SELECT e.expenses_id, e.expenses, e.amount, e.date,
            e.branch_id, b.name AS branch_name
     FROM expenses e
     LEFT JOIN branches b ON b.branch_id = e.branch_id
     WHERE 1=1 ${where} ${branchClause} ${expenseClause}
     ORDER BY e.date DESC, e.expenses_id DESC`,
    queryParams,
  );

  return result.rows.map((row) => ({
    expenses_id: row.expenses_id,
    expenses: row.expenses,
    amount: Number(row.amount),
    date: row.date,
    branch_id: row.branch_id,
    branch_name: row.branch_name,
  }));
}

export async function getUniqueExpenseNames(branchId = null) {
  const params = [];
  const branchClause = branchId ? 'WHERE branch_id = $1' : '';
  if (branchId) params.push(branchId);
  const result = await query(
    `SELECT DISTINCT expenses AS name
     FROM expenses
     ${branchClause}
     ORDER BY expenses ASC`,
    params,
  );
  return result.rows.map((row) => row.name).filter(Boolean);
}
