import { query } from '../config/db.js';
import { AppError } from '../middleware/errorHandler.js';

let customerLocationColumnsCache = null;

async function getCustomerLocationColumns(db = { query }) {
  if (customerLocationColumnsCache) return customerLocationColumnsCache;
  const executor = typeof db === 'function' ? db : db?.query;
  if (typeof executor !== 'function') {
    throw new AppError('Database query executor is unavailable', 500);
  }
  const result = await executor(
    `SELECT column_name
     FROM information_schema.columns
     WHERE table_schema = current_schema()
       AND table_name = 'customers'
       AND column_name IN ('province_code', 'municipality_code', 'barangay_code', 'street_address')`,
  );
  customerLocationColumnsCache = new Set(result.rows.map((row) => row.column_name));
  return customerLocationColumnsCache;
}

function customerLocationSelect(prefix = 'c') {
  return customerLocationColumnsCache
    ? ['province_code', 'municipality_code', 'barangay_code', 'street_address']
        .map((column) => customerLocationColumnsCache.has(column)
          ? `${prefix ? `${prefix}.` : ''}${column}`
          : `NULL AS ${column}`)
        .join(',\n            ')
    : 'NULL AS province_code, NULL AS municipality_code, NULL AS barangay_code, NULL AS street_address';
}

export async function listCustomers(search = '', branchId = null, includeArchived = false) {
  const params = [search, `%${search}%`, includeArchived];
  if (branchId) params.push(branchId);
  await getCustomerLocationColumns(query);

  const result = await query(
    `SELECT c.customer_id, c.name, c.location,
            ${customerLocationSelect('c')},
            c.phone_number, c.branch_id, b.name AS branch_name,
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
  await getCustomerLocationColumns(db);
  const result = await db.query(
    `SELECT customer_id, name, location,
            ${customerLocationSelect('')},
            phone_number, branch_id, created_at, is_archived, archived_at
     FROM customers WHERE customer_id = $1${branchClause}`,
    params,
  );
  return result.rows[0] || null;
}

export async function createCustomer({ name, location, phoneNumber, branchId, provinceCode, municipalityCode, barangayCode, streetAddress }, client = null) {
  if (!branchId) throw new AppError('Select a specific branch before creating a customer', 400);
  const db = client || { query };
  const resolved = await resolveCustomerLocation({ provinceCode, municipalityCode, barangayCode, streetAddress }, db);
  const finalLocation = resolved ? resolved.location : (location?.trim() || null);
  const availableColumns = await getCustomerLocationColumns(db);
  const columns = ['name', 'location', 'phone_number', 'branch_id'];
  const values = [name.trim(), finalLocation, phoneNumber?.trim() || null, branchId];
  if (resolved) {
    if (availableColumns.has('province_code')) { columns.push('province_code'); values.push(resolved.provinceCode); }
    if (availableColumns.has('municipality_code')) { columns.push('municipality_code'); values.push(resolved.municipalityCode); }
    if (availableColumns.has('barangay_code')) { columns.push('barangay_code'); values.push(resolved.barangayCode); }
    if (availableColumns.has('street_address')) { columns.push('street_address'); values.push(resolved.streetAddress); }
  }
  const placeholders = values.map((_, index) => `$${index + 1}`).join(', ');
  const result = await db.query(
    `INSERT INTO customers (${columns.join(', ')})
     VALUES (${placeholders})
     RETURNING customer_id, name, location,
               ${customerLocationSelect('')},
               phone_number, branch_id, created_at, is_archived, archived_at`,
    values,
  );
  return result.rows[0];
}

export async function updateCustomer(customerId, { name, location, phoneNumber, provinceCode, municipalityCode, barangayCode, streetAddress }, branchId = null) {
  const resolved = await resolveCustomerLocation({ provinceCode, municipalityCode, barangayCode, streetAddress });
  const params = [customerId, name.trim(), phoneNumber?.trim() || null];
  const sets = ['name = $2', 'phone_number = $3'];
  let index = 4;

  const availableColumns = await getCustomerLocationColumns({ query });
  if (resolved) {
    sets.push(`location = $${index++}`); params.push(resolved.location);
    if (availableColumns.has('province_code')) { sets.push(`province_code = $${index++}`); params.push(resolved.provinceCode); }
    if (availableColumns.has('municipality_code')) { sets.push(`municipality_code = $${index++}`); params.push(resolved.municipalityCode); }
    if (availableColumns.has('barangay_code')) { sets.push(`barangay_code = $${index++}`); params.push(resolved.barangayCode); }
    if (availableColumns.has('street_address')) { sets.push(`street_address = $${index++}`); params.push(resolved.streetAddress); }
  } else if (location !== undefined) {
    sets.push(`location = $${index++}`); params.push(location?.trim() || null);
  }

  let branchClause = '';
  if (branchId) {
    branchClause = ` AND branch_id = $${index}`;
    params.push(branchId);
  }

  const result = await query(
    `UPDATE customers
     SET ${sets.join(', ')}
     WHERE customer_id = $1${branchClause}
     RETURNING customer_id, name, location,
               ${customerLocationSelect('')},
               phone_number, is_archived, archived_at, created_at`,
    params,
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
  { name, location, phoneNumber, customerId, branchId, provinceCode, municipalityCode, barangayCode, streetAddress },
  client = null,
) {
  if (customerId) {
    const existing = await getCustomerById(customerId, client, branchId);
    if (!existing) throw new AppError('Customer not found', 404);
    return existing;
  }
  return createCustomer({ name, location, phoneNumber, branchId, provinceCode, municipalityCode, barangayCode, streetAddress }, client);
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

export async function resolveCustomerLocation({ provinceCode, municipalityCode, barangayCode, streetAddress }, client = null) {
  const db = client || { query };
  const codes = [provinceCode, municipalityCode, barangayCode]
    .map((code) => code == null ? '' : String(code));
  const sentCount = codes.filter(Boolean).length;
  if (sentCount > 0 && sentCount !== 3) {
    throw new AppError('Province, city/municipality, and barangay are all required', 400);
  }
  if (sentCount === 0) return null;

  const result = await db.query(
    `SELECT p.name AS province_name, p.kind,
            m.name AS municipality_name,
            b.name AS barangay_name
     FROM provinces p
     JOIN municipalities m ON m.province_code = p.code
     JOIN barangays b ON b.municipality_code = m.code
     WHERE p.code = $1 AND m.code = $2 AND b.code = $3`,
    codes,
  );
  if (!result.rows[0]) {
    throw new AppError('The selected barangay, municipality, and province do not belong together', 400);
  }

  const row = result.rows[0];
  const provinceName = row.kind === 'ncr' ? 'Metro Manila' : row.province_name;
  return {
    provinceCode: codes[0],
    municipalityCode: codes[1],
    barangayCode: codes[2],
    streetAddress: streetAddress?.trim() || null,
    location: `${row.barangay_name}, ${row.municipality_name}, ${provinceName}`,
  };
}
