import { query } from '../config/db.js';
import { AppError } from '../middleware/errorHandler.js';

export async function listCustomers(search = '', branchId = null, includeArchived = false) {
  const params = [search, `%${search}%`, includeArchived];
  let archiveClause = ' AND is_archived = $3';
  let branchClause = '';
  if (branchId) {
    params.push(branchId);
    branchClause = ` AND branch_id = $4`;
  }

  const result = await query(
    `SELECT c.customer_id, c.name, c.location, c.phone_number, c.branch_id, b.name AS branch_name,
            c.is_archived, c.archived_at, c.created_at,
            COALESCE(lpg.total_lpg_bought, 0)::int AS total_lpg_bought,
            lpg.latest_lpg_purchase_date
     FROM customers c
     LEFT JOIN branches b ON b.branch_id = c.branch_id
     LEFT JOIN (
       SELECT sr.customer_id,
              sr.branch_id,
              COALESCE(SUM(sr.sale_quantity), 0)::int AS total_lpg_bought,
              MAX(sr.date_created) AS latest_lpg_purchase_date
       FROM sales_records sr
       JOIN lpg_products p ON p.product_id = sr.product_id
       WHERE sr.status IN ('Active', 'Finished')
       GROUP BY sr.customer_id, sr.branch_id
     ) lpg ON lpg.customer_id = c.customer_id AND lpg.branch_id = c.branch_id
     WHERE ($1 = '' OR c.name ILIKE $2 OR c.location ILIKE $2 OR c.phone_number ILIKE $2)
     ${includeArchived ? 'AND c.is_archived = $3' : 'AND c.is_archived = $3'}
     ${branchId ? 'AND c.branch_id = $4' : ''}
     ORDER BY c.name ASC`,
    params
  );
  return result.rows;
}

export async function getCustomerById(customerId, client = null, branchId = null) {
  const db = client || { query };
  const branchClause = branchId ? ' AND branch_id = $2' : '';
  const params = branchId ? [customerId, branchId] : [customerId];
  const result = await db.query(
    `SELECT customer_id, name, location, phone_number, branch_id, created_at, is_archived, archived_at
     FROM customers WHERE customer_id = $1${branchClause}`,
    params,
  );
  return result.rows[0] || null;
}

export async function createCustomer({ name, location, phoneNumber, branchId }, client = null) {
  if (!branchId) throw new AppError('Select a specific branch before creating a customer', 400);
  const db = client || { query };
  const result = await db.query(
    `INSERT INTO customers (name, location, phone_number, branch_id)
     VALUES ($1, $2, $3, $4)
     RETURNING customer_id, name, location, phone_number, branch_id, created_at, is_archived, archived_at`,
    [name.trim(), location?.trim() || null, phoneNumber?.trim() || null, branchId],
  );
  return result.rows[0];
}

export async function updateCustomer(customerId, { name, location, phoneNumber }, branchId = null) {
  const params = [customerId, name.trim(), location?.trim() || null, phoneNumber?.trim() || null];
  const branchClause = branchId ? ' AND branch_id = $5' : '';
  if (branchId) params.push(branchId);
  const result = await query(
    `UPDATE customers
     SET name = $2, location = $3, phone_number = $4
     WHERE customer_id = $1${branchClause}
     RETURNING customer_id, name, location, phone_number, is_archived, archived_at, created_at`,
    params
  );
  if (!result.rows[0]) throw new AppError('Customer not found', 404);
  return result.rows[0];
}

export async function updateCustomerLocation(
  customerId,
  location,
  client = null,
) {
  const trimmedLocation = location?.trim() || null;
  const db = client || { query };
  const result = await db.query(
    `UPDATE customers
     SET location = $2
     WHERE customer_id = $1
     RETURNING customer_id, name, location, phone_number, created_at`,
    [customerId, trimmedLocation],
  );
  if (!result.rows[0]) throw new AppError('Customer not found', 404);
  return result.rows[0];
}

export async function archiveCustomer(customerId, branchId = null) {
  const params = [customerId];
  const branchClause = branchId ? ' AND branch_id = $2' : '';
  if (branchId) params.push(branchId);
  const result = await query(
    `UPDATE customers
     SET is_archived = TRUE, archived_at = NOW()
     WHERE customer_id = $1${branchClause}
     RETURNING customer_id, name, location, phone_number, is_archived, archived_at, created_at`,
    params
  );
  if (!result.rows[0]) throw new AppError('Customer not found', 404);
  return result.rows[0];
}

export async function findOrCreateCustomer(
  { name, location, phoneNumber, customerId, branchId },
  client = null,
) {
  if (customerId) {
    const existing = await getCustomerById(customerId, client, branchId);
    if (!existing) throw new AppError('Customer not found', 404);
    return existing;
  }
  return createCustomer({ name, location, phoneNumber, branchId }, client);
}

export const ALERT_START_DAY = 25;
export const ALERT_END_DAY = 30;
export const OVERDUE_FROM_DAY = 31;
export const EARLY_WARNING_START_DAY = 20;
export const EARLY_WARNING_END_DAY = 24;
export const NEAR_29_30_START_DAY = 29;
export const NEAR_25_28_START_DAY = 25;
export const NEAR_25_28_END_DAY = 28;
export const OVERDUE_31_60_END_DAY = 60;
export const OVERDUE_61_90_START_DAY = 61;
export const OVERDUE_61_90_END_DAY = 90;
export const OVERDUE_90_PLUS_START_DAY = 91;

export async function getPurchaseInsights({ page = 1, limit = 10, branchId = null } = {}) {
  const params = [];
  let branchClause = '';
  if (branchId) {
    params.push(branchId);
    branchClause = ' AND c.branch_id = $1';
  }

  const customerCtes = `
    WITH customer_lpg AS (
      SELECT c.customer_id,
             c.name,
             c.location,
             c.phone_number,
             c.branch_id,
             b.name AS branch_name,
             COALESCE(SUM(sr.sale_quantity), 0)::int AS total_lpg_bought,
             MAX(sr.date_created) AS latest_lpg_purchase_date
      FROM customers c
      LEFT JOIN branches b ON b.branch_id = c.branch_id
      JOIN sales_records sr
        ON sr.customer_id = c.customer_id
       AND sr.branch_id = c.branch_id
      JOIN lpg_products p ON p.product_id = sr.product_id
      WHERE c.is_archived = FALSE
        AND sr.status IN ('Active', 'Finished')
        ${branchClause}
      GROUP BY c.customer_id, c.name, c.location, c.phone_number,
               c.branch_id, b.name
    ),
    customer_insights AS (
      SELECT cl.*,
             ((CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Manila')::date
              - latest_lpg_purchase_date::date)::int AS days_since_last_purchase
      FROM customer_lpg cl
    )
  `;

  const topResult = await query(
    `${customerCtes}
     SELECT customer_id, name, location, total_lpg_bought, branch_name
     FROM customer_insights
     WHERE total_lpg_bought > 0
     ORDER BY total_lpg_bought DESC,
              latest_lpg_purchase_date DESC,
              name ASC
     LIMIT 3`,
    params,
  );

  const breakdownResult = await query(
    `${customerCtes}
     SELECT
       COUNT(*) FILTER (
         WHERE days_since_last_purchase BETWEEN ${ALERT_START_DAY} AND ${ALERT_END_DAY}
       )::int AS close_count,
       COUNT(*) FILTER (
         WHERE days_since_last_purchase BETWEEN ${NEAR_29_30_START_DAY} AND ${ALERT_END_DAY}
       )::int AS days_29_30,
       COUNT(*) FILTER (
         WHERE days_since_last_purchase BETWEEN ${NEAR_25_28_START_DAY} AND ${NEAR_25_28_END_DAY}
       )::int AS days_25_28,
       COUNT(*) FILTER (
         WHERE days_since_last_purchase BETWEEN ${EARLY_WARNING_START_DAY} AND ${EARLY_WARNING_END_DAY}
       )::int AS early_warning_count,
       COUNT(*) FILTER (
         WHERE days_since_last_purchase >= ${OVERDUE_FROM_DAY}
       )::int AS overdue_count,
       COUNT(*) FILTER (
         WHERE days_since_last_purchase BETWEEN ${OVERDUE_FROM_DAY} AND ${OVERDUE_31_60_END_DAY}
       )::int AS days_31_60,
       COUNT(*) FILTER (
         WHERE days_since_last_purchase BETWEEN ${OVERDUE_61_90_START_DAY} AND ${OVERDUE_61_90_END_DAY}
       )::int AS days_61_90,
       COUNT(*) FILTER (
         WHERE days_since_last_purchase >= ${OVERDUE_90_PLUS_START_DAY}
       )::int AS days_90_plus
     FROM customer_insights
     -- Invariants: 29-30 + 25-28 = close_count; 31-60 + 61-90 + 90+ = overdue_count.
    `,
    params,
  );

  const countResult = await query(
    `${customerCtes}
     SELECT COUNT(*)::int AS total
     FROM customer_insights
     WHERE days_since_last_purchase BETWEEN ${ALERT_START_DAY} AND ${ALERT_END_DAY}`,
    params,
  );

  const offset = (page - 1) * limit;
  const alertParams = [...params, limit, offset];
  const limitPlaceholder = alertParams.length - 1;
  const offsetPlaceholder = alertParams.length;
  const alertsResult = await query(
    `${customerCtes}
     SELECT customer_id, name, location, phone_number, branch_name,
            total_lpg_bought, latest_lpg_purchase_date, days_since_last_purchase
     FROM customer_insights
     WHERE days_since_last_purchase BETWEEN ${ALERT_START_DAY} AND ${ALERT_END_DAY}
     ORDER BY days_since_last_purchase DESC, name ASC
     LIMIT $${limitPlaceholder} OFFSET $${offsetPlaceholder}`,
    alertParams,
  );

  const total = countResult.rows[0]?.total || 0;

  return {
    top_customers: topResult.rows.map((row) => ({
      ...row,
      total_lpg_bought: Number(row.total_lpg_bought || 0),
    })),
    close_count: breakdownResult.rows[0]?.close_count || 0,
    early_warning_count: breakdownResult.rows[0]?.early_warning_count || 0,
    close_breakdown: {
      days_29_30: breakdownResult.rows[0]?.days_29_30 || 0,
      days_25_28: breakdownResult.rows[0]?.days_25_28 || 0,
    },
    overdue_count: breakdownResult.rows[0]?.overdue_count || 0,
    overdue_breakdown: {
      days_31_60: breakdownResult.rows[0]?.days_31_60 || 0,
      days_61_90: breakdownResult.rows[0]?.days_61_90 || 0,
      days_90_plus: breakdownResult.rows[0]?.days_90_plus || 0,
    },
    alerts: alertsResult.rows.map((row) => ({
      ...row,
      total_lpg_bought: Number(row.total_lpg_bought || 0),
      days_since_last_purchase: Number(row.days_since_last_purchase || 0),
    })),
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.ceil(total / limit) || 1,
    },
  };
}
