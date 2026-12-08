# CLAUDE.md

Project-specific instructions for Claude Code and other coding agents working in this repository.

## Project Overview

RCLPG is a multi-branch LPG inventory and sales management portal using a PERN stack:

- React 18 + Vite
- Tailwind CSS
- React Router
- Mantine dependencies for some UI components
- Express 4 REST API
- Node.js ES modules
- PostgreSQL, hosted by Supabase in production
- `pg` connection pool
- JWT authentication
- Socket.IO realtime updates
- ExcelJS and PDFKit for reports

This is a full-stack monorepo with separate frontend and backend packages.

## Repository Structure

- `frontend/` — React and Tailwind application
- `backend/` — Express API and PostgreSQL data access
- `database/migrations/` — SQL migration files
- `README.md` — setup and architecture overview
- `MULTI_BRANCH_HANDOFF.md` — branch migration and scoping notes
- `package.json` — root convenience scripts

Important backend structure:

- `backend/src/routes/` — route definitions
- `backend/src/controllers/` — HTTP validation and request/response handling
- `backend/src/services/` — business logic and SQL queries
- `backend/src/middleware/` — authentication, authorization, validation, and errors
- `backend/src/utils/` — timezone, role, branch, date, token, and realtime helpers

Important frontend structure:

- `frontend/src/pages/` — routed views
- `frontend/src/components/` — reusable UI components
- `frontend/src/context/` — auth and toast state
- `frontend/src/api/client.js` — centralized API calls
- `frontend/src/hooks/` — reusable React hooks
- `frontend/src/utils/` — formatting and table helpers

## Development Commands

Run commands from the repository root unless a command is explicitly scoped to a package.

Install all packages:

```bash
npm run install:all
```

Start development servers:

```bash
npm run dev:backend
npm run dev:frontend
```

Build the frontend:

```bash
npm run build:frontend
```

Backend syntax check:

```bash
node --check backend/src/services/<file>.js
node --check backend/src/controllers/<file>.js
```

Frontend package scripts:

- `npm run dev --prefix frontend`
- `npm run build --prefix frontend`
- `npm run preview --prefix frontend`

Backend package scripts:

- `npm run dev --prefix backend`
- `npm run start --prefix backend`
- `npm run seed --prefix backend`

Do not run git commands unless the user explicitly requests them.

## Environment Variables

Backend requires:

- `DATABASE_URL`
- `JWT_SECRET`

Backend optional variables:

- `PORT` — defaults to `5000`
- `NODE_ENV`
- `CLIENT_URL` — defaults to `http://localhost:5173`
- `SEED_ADMIN_USERNAME`
- `SEED_ADMIN_PASSWORD`
- `SEED_ADMIN_NAME`

Frontend variables:

- `VITE_API_URL` — API base URL; defaults to `/api`
- `VITE_USE_MOCK` — only use for local/mock behavior when supported

Environment variables are build-time for Vite. Never commit `.env` files or secrets.

## Architecture and Coding Rules

- Keep routes thin. Put validation in controllers and business logic/SQL in services.
- Use the existing ES module syntax and semicolon style found in nearby files.
- Use parameterized SQL only; never concatenate user input into queries.
- Validate controller query/body parameters with `express-validator`.
- Keep API responses consistent with `{ success: true, data, pagination }` conventions where applicable.
- Use `asyncHandler` for asynchronous controllers.
- Return `AppError` or the existing error middleware patterns for expected API failures.
- Frontend API calls must go through `frontend/src/api/client.js`.
- Preserve existing toast, modal, authentication, and realtime patterns.
- Do not introduce a different state management framework unless explicitly requested.
- Keep desktop and mobile layouts working; use the existing `useIsMobile` patterns.
- Preserve soft-delete/archive behavior unless a task explicitly requires hard deletion.

## React and Tailwind Rules

- Use function components and React hooks.
- Keep Customer List, Sales Log, Utility Sales, Expenses, and other unrelated views isolated unless the task requests a shared change.
- Separate filter state for each view. Do not reuse Customer List filter state in Sales Log or other views.
- Debounce text searches using `useDebounce` consistently; the existing sales search debounce is 400 ms.
- Reset pages to page 1 whenever their filters change.
- Server-paginated views must use the response `pagination` state instead of client-slicing returned server rows.
- Preserve existing Tailwind utility conventions and rounded-xl border styling.
- Keep table sorting, row detail modals, mobile cards, and pagination behavior intact.
- Avoid changing table columns or modal behavior outside the explicitly requested scope.
- Use responsive classes and test both desktop and mobile layouts.

## Database Rules

- PostgreSQL is the source of truth.
- Use the `pg` pool exported by `backend/src/config/db.js`.
- Preserve raw timestamp values for timestamp-without-time-zone fields.
- Manila time is the application business timezone. Reuse helpers in `backend/src/utils/timezone.js` and frontend date utilities rather than creating ad hoc timezone logic.
- Shared product catalog data belongs in `lpg_products`.
- Branch-specific stock and inventory fields belong in `branch_inventory`.
- Never use catalog inventory fields such as `p.stock_quantity`, `p.health_indicator`, or `p.initial_price`; join `branch_inventory` and alias it consistently as `bi` for branch inventory.
- Use branch context from `sr.branch_id` for sale/transaction branch data.
- Customer branch data belongs to `customers.branch_id`, while sales-log branch names for sale rows should come from `sales_records.branch_id` through `branches`.
- Inventory joins should normally include both branch and product:

```sql
JOIN branch_inventory bi
  ON bi.branch_id = sr.branch_id
 AND bi.product_id = p.product_id
```

For empty-tank joins:

```sql
LEFT JOIN lpg_products empty_p
  ON empty_p.product_id = sr.empty_tank_product_id
LEFT JOIN branch_inventory empty_bi
  ON empty_bi.branch_id = sr.branch_id
 AND empty_bi.product_id = empty_p.product_id
```

## Multi-Branch Rules

- Staff branch scope comes from the authenticated account/`req.user.branchId`.
- Administrators may use selected branch context, but staff must not override branch scope.
- Apply branch filtering consistently to data and count queries.
- Branch placeholders must be numbered after date/search placeholders and must correspond exactly to the values array.
- Keep sales, payment, credit, customer, expense, inventory, report, and export queries branch-scoped.
- Keep branch inventory mutations in `branch_inventory`, not `lpg_products`.
- Preserve tank swaps and sale reversals against the correct branch inventory.
- Never add branch filtering that changes the Customer List, Expenses, or other unrelated views unless explicitly in scope.

## Sales Log Rules

- Sales rows come from `sales_records`.
- Credit payment rows come from `credit_history` joined to `sales_records`.
- The grouped `credit_history` join must classify sales payment options consistently:

```sql
CASE
  WHEN MAX(CASE WHEN payment_option = 'Credit' THEN 1 ELSE 0 END) = 1
    THEN 'Credit'
  ELSE 'Fully Paid'
END
```

- Entry type labels displayed by `getSalesEntrySummary` must remain:
  - `Fully Paid`
  - `Credit`
  - `Credit Payment`
- `paymentType = fully_paid` sales condition: `COALESCE(ch.payment_option, 'Fully Paid') = 'Fully Paid'`
- `paymentType = credit` sales condition: `ch.payment_option = 'Credit'`
- `paymentType = credit_payment` includes only credit payment rows.
- Credit payment data and count queries must both require:
  - `ch.payment_option = 'Credit'`
  - `COALESCE(ch.balance_paid, 0) > 0`
- Sales count and data queries must use the same filters, joins, branch scope, date scope, and payment classification.
- Sales pagination totals must represent the exact combined sales and payment rows.
- For under 100 combined results, the rendered table row count must match `pagination.total`.

## SQL Placeholder Rules

- Keep separate placeholder numbering for separate data/query parameter arrays.
- In sales log queries, `[search, searchPattern]` may occupy `$1` and `$2`.
- Date, customer, product, and branch parameters must be appended in the same order used by the SQL clause.
- Never reuse or shift placeholders accidentally across sales and payment arrays.
- When combining or shifting SQL fragments, verify all `$N` placeholders against the final values array.

## Frontend State and Filtering Rules

- Sales Log search state must remain separate from Customer List search state.
- Sales Log filters may use only:
  - `salesSearchInput`/`salesSearchFilter`
  - `paymentType`
  - `dateFilter`
- A filter change resets the Sales Log page to page 1.
- Customer List state must not be read or modified by Sales Log filter logic.
- Date filtering must be sent to the backend and may retain the existing client date check for loaded rows.
- Search and Payment Type filtering must not be applied as separate client-side filters over only loaded entries.

## Modal and Table Rules

- Desktop table rows should open details on row click.
- Mobile rows may use the existing mobile card detail modal pattern.
- Remove inline row Actions columns when details are available through row clicks unless explicitly requested otherwise.
- Sale detail modals should expose existing Override and Delete behavior to administrators.
- Credit payment detail modals should expose existing payment override/delete behavior.
- Do not modify modal components or table columns outside the requested task.

## Testing

No dedicated automated test suite is currently configured in the root, frontend, or backend packages.

Before completing frontend changes:

```bash
npm run build:frontend
```

Before completing backend JavaScript changes:

```bash
node --check backend/src/services/<changed-file>.js
node --check backend/src/controllers/<changed-file>.js
```

For database or SQL changes, also verify:

- SQL parameter numbering and values ordering
- Count queries match data queries
- Sales/payment totals match rendered table totals
- Branch filtering works for staff and administrators
- Migrations are safe and reversible
- Existing stock, credit, and sale records are not accidentally changed

Recommended manual scenarios:

- Search by customer name, phone, location, brand, weight, or product status
- Combine search with Date and Payment Type filters
- Verify Fully Paid, Credit, and Credit Payment filters show only matching rows
- Clear all Sales Log filters
- Verify Customer List search does not affect Sales Log search
- Verify desktop row clicks open details and mobile cards remain usable
- Verify Override and Delete actions retain existing behavior
- Verify branch names come from the sales record branch
- Verify pagination and filtered totals agree
- Restart the backend after backend service/controller changes

## Database Migration Rules

- Put schema changes in `database/migrations/`.
- Add a rollback/down migration when practical.
- Back up production data before applying migrations.
- Apply migrations once and verify foreign keys, indexes, backfills, and orphaned records.
- Do not run migrations against production unless the user explicitly requests it.

## Change Discipline

- Investigate current files before editing; other agents or users may have made recent changes.
- Make only the requested change and avoid unrelated rewrites.
- Do not modify Customer List, Utility Sales, Expenses, shared modals, or table columns unless the task explicitly requires it.
- Do not change data or run destructive database operations unless requested.
- Preserve existing behavior that is not in scope.
- Validate changes and report the files changed and what changed.
