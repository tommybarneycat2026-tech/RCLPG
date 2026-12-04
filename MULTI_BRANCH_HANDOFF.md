# RCLPG Multi-Branch Conversion — Handoff

## Workspace

- Project: `J:\Client Websites\RCLPG\RCLPG`
- Continue in a new chat with this file and the migration file open as context.
- Do not create a git commit or run git push.

## Implemented

### Database

- Created `database/migrations/004_add_multi_branch_support.sql`.
- Creates `branches` and inserts `Main Branch`.
- Adds nullable `branch_id` columns, backfills existing data, sets required columns to `NOT NULL`, and creates branch foreign keys/indexes.
- Creates `branch_inventory` with `(branch_id, product_id)` as its primary key.
- Copies existing catalog inventory values into `branch_inventory` for `Main Branch`.
- Adds the requested composite foreign-key constraints.
- Renames `credit_history.balence_paid` to `balance_paid`.
- Drops moved inventory fields from `lpg_products`.
- Added `database/migrations/004_down_multi_branch_support.sql` as a rollback script.

### Authentication and authorization

- Authentication middleware includes `branch_id` in the session/token context.
- Staff branch scope is derived from the authenticated account.
- Owner/administrator branch selection is intended to use `X-Branch-Id`; staff ignore client branch selection.
- Branch CRUD routes and branch assignment fields were added to account creation/edit flows.

### Frontend

- Added branch switching state and API header support.
- Added branch name display and branch management page.
- Added branch dropdown support to the member creation UI.
- Registered the `/branches` route.

### Backend inventory split

- Product catalog queries join `lpg_products p` with `branch_inventory bi` where inventory fields are needed.
- Product creation creates shared catalog data in `lpg_products` and branch-specific data in `branch_inventory`.
- Brand listing and inventory summaries were converted to use `branch_inventory`.
- Sales and credit product status/price joins were updated to use `branch_inventory`.

## Immediate priority

Fix and verify `getDailyMetrics` in:

- `backend/src/services/salesService.js`
- Called by `backend/src/controllers/dashboardController.js`

The original failure was a missing `FROM` entry for alias `bi` (PostgreSQL 42P01). Every query using `bi.initial_price`, `empty_bi.initial_price`, or `bi.status` must join inventory in that query level:

```sql
JOIN branch_inventory bi
  ON bi.branch_id = sr.branch_id
 AND bi.product_id = p.product_id
```

For empty tanks:

```sql
LEFT JOIN lpg_products empty_p
  ON empty_p.product_id = sr.empty_tank_product_id
LEFT JOIN branch_inventory empty_bi
  ON empty_bi.branch_id = sr.branch_id
 AND empty_bi.product_id = empty_p.product_id
```

## Required remaining work

### Dashboard

- `getDailyMetrics`:
  - `dailySales`
  - `dailyOrders`
  - `cogsByDate`
  - `fullyPaidByDate`
  - `creditPaymentsByDate`
  - `projectedCreditByDate`
  - Expense totals
- Ensure each sales/credit query has both branch filtering and the required inventory join.
- Pass `req.user?.branchId || null` from `dashboardController.js` for all dashboard and report calls.
- Add branch filtering to dashboard sales metrics, sales report, daily metrics, credits, expenses, exports, and report downloads.

### Sales and reports

Review and finish branch scoping in:

- `getDashboardSalesMetrics`
- `getBrandSalesMetrics`
- `getSalesReport`
- `getDailyMetrics`
- `getReportRows`
- `getSalesLogPdfRows`
- `getSalesReportAnalytics`
- `computeSalesSummaryBundle`
- All export/CTE/subquery base fragments

For each date/branch query:

1. Append branch only after date parameters.
2. Create placeholders with `params.length + 1`.
3. Append `branchId` to the values array after date values.
4. Add `AND sr.branch_id = $N` or `AND ch.branch_id = $N` as appropriate.

### Expenses

Update or verify:

- `getTotalExpenses`
- `getDailyExpenseTotals`
- `getTotalExpensesForExport`
- `getDailyExpenseTotalsForExport`
- `getExpensesForExport`

Each query must filter `expenses.branch_id` for staff. The function should accept `branchId` explicitly and add it after date parameters in the values array.

### Credits

Review:

- `backend/src/services/creditService.js`
- `backend/src/controllers/creditController.js`
- `backend/src/controllers/dashboardController.js`

The credit register and credit summary must join `branch_inventory` and filter by `sr.branch_id`/`ch.branch_id` where applicable.

### Whole-backend inventory search

Search every backend file for these lpg catalog mistakes:

- `p.stock_quantity`
- `lp.stock_quantity`
- `p.health_indicator`
- `p.status`
- `p.is_archived`
- `p.archived_at`
- `p.regular_retail`
- `p.wholesale_price`
- `p.initial_price`
- `lp.initial_price`
- `UPDATE lpg_products SET stock_quantity`
- `UPDATE lpg_products SET status`
- `UPDATE lpg_products SET is_archived`

Inventory fields must come from `branch_inventory`; `lpg_products` remains shared catalog data only.

Brand data remains global, and `brands` must remain unchanged.

## Parameter-number checklist

Before each dashboard/report query runs, confirm:

- Date filter parameters occupy `$1...$N`.
- Branch parameter is `$N+1` when branch filtering is enabled.
- Branch placeholder and values array use the same index.
- Union queries shift payment placeholders after sale placeholders.
- Date-only or no-branch variants do not introduce an extra parameter.

## Main files to review

- `database/migrations/004_add_multi_branch_support.sql`
- `database/migrations/004_down_multi_branch_support.sql`
- `backend/src/services/salesService.js`
- `backend/src/services/expenseService.js`
- `backend/src/services/productService.js`
- `backend/src/services/creditService.js`
- `backend/src/services/brandService.js`
- `backend/src/controllers/dashboardController.js`
- `backend/src/controllers/creditController.js`
- `backend/src/controllers/productController.js`
- `backend/src/middleware/auth.js`

## Validation

Already passing:

- Backend JavaScript syntax checks.
- Frontend `npm run build:frontend`.
- VS Code diagnostics at the time of handoff.

Still required:

- Restart the backend after code changes.
- Test staff cannot access sales/customer/credit/expense/inventory records from another branch.
- Test owner/super-admin branch selector and all-branches mode.
- Test new sale stock deduction updates `branch_inventory` for the correct branch.
- Test tank swaps and sale reversals against branch inventory.
- Test daily/dashboard metrics with date filters and branch filters.
- Test expense exports and sales report exports.
- Verify composite foreign keys and no orphaned sales or credit records.

## Manual database review

Before production:

1. Back up the database.
2. Review existing role values, especially owner/super-admin naming.
3. Ensure staff `admins.branch_id` values are assigned correctly.
4. Run the migration once in a transaction or migration environment.
5. Verify `branch_inventory` contains one row per existing product for `Main Branch`.
6. Verify existing sales, customers, credits, expenses, and staff were backfilled to `Main Branch`.
7. Test the rollback script only in a disposable environment before relying on it.
