import { query } from '../config/db.js';
import { AppError } from '../middleware/errorHandler.js';
import { SQL_TODAY, sqlManilaDate, toManilaDateISO, getManilaTodayISO } from '../utils/timezone.js';
let customerLocationColumnsCache = null;

async function getCustomerLocationColumns(db = { query }) {
  if (customerLocationColumnsCache) return customerLocationColumnsCache;
  const executor = typeof db === 'function' ? db : db?.query?.bind(db);
  if (typeof executor !== 'function') {
    throw new AppError('Something went wrong on our end. Please try again in a moment.', 500);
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

async function validateCustomerType(customerTypeId, db = { query }) {
  if (!customerTypeId) return;
  const executor = typeof db === 'function' ? db : db?.query?.bind(db);
  if (typeof executor !== 'function') {
    throw new AppError('Something went wrong on our end. Please try again in a moment.', 500);
  }
  const result = await executor(
    `SELECT customer_type_id FROM customer_type WHERE customer_type_id = $1`,
    [customerTypeId],
  );
  if (!result.rows[0]) {
    throw new AppError('Selected customer type does not exist', 400);
  }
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

export async function listCustomers(search = '', branchId = null, includeArchived = false, customerTypeId = null) {
  const params = [search, `%${search}%`, includeArchived];
  let typeClause = '';
  if (customerTypeId) {
    params.push(customerTypeId);
    typeClause = `AND c.customer_type_id = $${params.length}`;
  }
  if (branchId) params.push(branchId);
  await getCustomerLocationColumns(query);

  const result = await query(
    `SELECT c.customer_id, c.name, c.location,
            ${customerLocationSelect('c')},
            c.phone_number, c.branch_id, b.name AS branch_name,
            c.customer_type_id, ct.name AS customer_type_name,
            c.is_archived, c.archived_at, c.created_at,
            COALESCE(lpg.total_lpg_bought, 0)::int AS total_lpg_bought,
            lpg.latest_lpg_purchase_date
     FROM customers c
     LEFT JOIN branches b ON b.branch_id = c.branch_id
     LEFT JOIN customer_type ct ON ct.customer_type_id = c.customer_type_id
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
     AND c.is_archived = $3
     ${typeClause}
     ${branchId ? `AND c.branch_id = $${params.length}` : ''}
     ORDER BY c.name ASC`,
    params
  );
  return result.rows;
}

function manilaDaysSince(value) {
  if (!value) return null;
  const from = new Date(`${toManilaDateISO(value)}T00:00:00Z`);
  const today = new Date(`${getManilaTodayISO()}T00:00:00Z`);
  return Math.max(0, Math.round((today - from) / 86400000));
}

const PURCHASE_FILTER_RANGES = {
  '19_below': [null, 19],
  '20_24': [20, 24],
  '25_28': [25, 28],
  '29_30': [29, 30],
  '25_30': [25, 30],
};

/**
 * Customer List rows for the PDF export, filtered by branch, customer
 * (name/location/phone search), location codes and customer type.
 */
export async function getCustomersForExport({
  branchId = null,
  includeArchived = false,
  customerTypeId = null,
  search = '',
  customerId = null,
  provinceCode = '',
  municipalityCode = '',
  barangayCode = '',
  purchaseFilter = 'all',
} = {}) {
  await getCustomerLocationColumns(query);

  // Placeholders: search ($1, $2), archived, then optional type and branch.
  const params = [search, `%${search}%`];
  const searchClause = `AND ($${params.length - 1} = '' OR c.name ILIKE $${params.length} OR c.location ILIKE $${params.length} OR c.phone_number ILIKE $${params.length})`;
  params.push(includeArchived);
  const archivedClause = `AND c.is_archived = $${params.length}`;
  let typeClause = '';
  if (customerTypeId) {
    params.push(customerTypeId);
    typeClause = `AND c.customer_type_id = $${params.length}`;
  }
  let customerClause = '';
  if (customerId) {
    params.push(customerId);
    customerClause = `AND c.customer_id = $${params.length}`;
  }
  let branchClause = '';
  if (branchId) {
    params.push(branchId);
    branchClause = `AND c.branch_id = $${params.length}`;
  }

  const result = await query(
    `SELECT c.customer_id, c.name, c.location,
            ${customerLocationSelect('c')},
            c.phone_number, c.branch_id, b.name AS branch_name,
            ct.name AS customer_type_name,
            c.is_archived, c.created_at,
            COALESCE(lpg.total_lpg_bought, 0)::int AS total_lpg_bought,
            lpg.latest_lpg_purchase_date
     FROM customers c
     LEFT JOIN branches b ON b.branch_id = c.branch_id
     LEFT JOIN customer_type ct ON ct.customer_type_id = c.customer_type_id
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
     WHERE 1=1 ${searchClause} ${archivedClause} ${typeClause} ${customerClause} ${branchClause}
     ORDER BY c.name ASC`,
    params,
  );

  const range = PURCHASE_FILTER_RANGES[purchaseFilter];
  return result.rows.filter((row) => {
    if (provinceCode && row.province_code !== provinceCode) return false;
    if (municipalityCode && row.municipality_code !== municipalityCode) return false;
    if (barangayCode && row.barangay_code !== barangayCode) return false;
    if (range) {
      const days = manilaDaysSince(row.latest_lpg_purchase_date);
      if (days === null) return false;
      if (range[0] !== null && days < range[0]) return false;
      if (days > range[1]) return false;
    }
    return true;
  });
}

export async function getCustomerById(customerId, client = null, branchId = null) {
  const db = client || { query };
  const branchClause = branchId ? ' AND branch_id = $2' : '';
  const params = branchId ? [customerId, branchId] : [customerId];
  await getCustomerLocationColumns(db);
  const result = await db.query(
    `SELECT c.customer_id, c.name, c.location,
            ${customerLocationSelect('c')},
            c.phone_number, c.branch_id, c.customer_type_id,
            ct.name AS customer_type_name,
            c.created_at, c.is_archived, c.archived_at
     FROM customers c
     LEFT JOIN customer_type ct ON ct.customer_type_id = c.customer_type_id
     WHERE c.customer_id = $1${branchClause.replace('branch_id', 'c.branch_id')}`,
    params,
  );
  return result.rows[0] || null;
}

export const WALK_IN_CUSTOMER_NAME = 'Walk-in Customer';

// Shared, detail-less walk-in customer for a branch. Reused by every walk-in
// sale recorded without any customer details so the Customer List does not
// fill up with blank records.
export async function getOrCreateWalkInCustomer(branchId, client = null) {
  if (!branchId) throw new AppError('Select a specific branch before recording a walk-in sale', 400);
  const db = client || { query };
  await getCustomerLocationColumns(db);
  const existing = await db.query(
    `SELECT customer_id, name, location,
            ${customerLocationSelect('')},
            phone_number, branch_id, customer_type_id,
            created_at, is_archived, archived_at
     FROM customers
     WHERE branch_id = $1
       AND name = $2
       AND customer_type_id IS NULL
       AND phone_number IS NULL
       AND location IS NULL
       AND is_archived = FALSE
     ORDER BY created_at ASC
     LIMIT 1`,
    [branchId, WALK_IN_CUSTOMER_NAME],
  );
  if (existing.rows[0]) return { ...existing.rows[0], customer_type_name: null };

  return createCustomer(
    { name: WALK_IN_CUSTOMER_NAME, branchId },
    client,
    { requireCustomerType: false },
  );
}

export async function createCustomer({ name, location, phoneNumber, branchId, provinceCode, municipalityCode, barangayCode, streetAddress, customerTypeId }, client = null, { requireCustomerType = true } = {}) {
  if (!branchId) throw new AppError('Select a specific branch before creating a customer', 400);
  if (requireCustomerType && !customerTypeId) throw new AppError('Customer type is required', 400);
  const db = client || { query };
  await validateCustomerType(customerTypeId, db);
  const resolved = await resolveCustomerLocation({ provinceCode, municipalityCode, barangayCode, streetAddress }, db);
  const finalLocation = resolved ? resolved.location : (location?.trim() || null);
  const availableColumns = await getCustomerLocationColumns(db);
  const columns = ['name', 'location', 'phone_number', 'branch_id', 'customer_type_id'];
  const values = [name.trim(), finalLocation, phoneNumber?.trim() || null, branchId, customerTypeId || null];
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
               phone_number, branch_id, customer_type_id,
               created_at, is_archived, archived_at`,
    values,
  );
  const created = result.rows[0];
  const typeResult = await db.query(
    `SELECT name AS customer_type_name FROM customer_type WHERE customer_type_id = $1`,
    [created.customer_type_id],
  );
  return { ...created, customer_type_name: typeResult.rows[0]?.customer_type_name || null };
}

export async function updateCustomer(customerId, { name, location, phoneNumber, provinceCode, municipalityCode, barangayCode, streetAddress, customerTypeId }, branchId = null, client = null) {
  // When a transaction client is passed (e.g. from a sale override), every
  // query runs inside that transaction so a later failure rolls it back.
  const db = client || { query };
  if (customerTypeId) await validateCustomerType(customerTypeId, db);
  const resolved = await resolveCustomerLocation({ provinceCode, municipalityCode, barangayCode, streetAddress }, db);
  const params = [customerId, name.trim(), phoneNumber?.trim() || null];
  const sets = ['name = $2', 'phone_number = $3'];
  let index = 4;

  if (customerTypeId !== undefined) {
    if (customerTypeId) {
      sets.push(`customer_type_id = $${index++}`);
      params.push(customerTypeId);
    } else {
      sets.push('customer_type_id = NULL');
    }
  }

  const availableColumns = await getCustomerLocationColumns(db);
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

  const result = await db.query(
    `UPDATE customers
     SET ${sets.join(', ')}
     WHERE customer_id = $1${branchClause}
     RETURNING customer_id, name, location,
               ${customerLocationSelect('')},
               phone_number, branch_id, customer_type_id,
               is_archived, archived_at, created_at`,
    params,
  );
  if (!result.rows[0]) throw new AppError('Customer not found', 404);
  const updated = result.rows[0];
  const typeResult = await db.query(
    `SELECT name AS customer_type_name FROM customer_type WHERE customer_type_id = $1`,
    [updated.customer_type_id],
  );
  return { ...updated, customer_type_name: typeResult.rows[0]?.customer_type_name || null };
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
  { name, location, phoneNumber, customerId, branchId, provinceCode, municipalityCode, barangayCode, streetAddress, customerTypeId },
  client = null,
) {
  if (customerId) {
    const existing = await getCustomerById(customerId, client, branchId);
    if (!existing) throw new AppError('Customer not found', 404);
    return existing;
  }
  return createCustomer({ name, location, phoneNumber, branchId, provinceCode, municipalityCode, barangayCode, streetAddress, customerTypeId }, client);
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

async function resolveCustomerLocation({ provinceCode, municipalityCode, barangayCode, streetAddress } = {}, db = { query }) {
  const executor = typeof db === 'function' ? db : db?.query?.bind(db);
  if (typeof executor !== 'function') {
    throw new AppError('Something went wrong on our end. Please try again in a moment.', 500);
  }
  if (!provinceCode && !municipalityCode && !barangayCode && !streetAddress) return null;
  if (!provinceCode || !municipalityCode || !barangayCode) {
    throw new AppError('Province, city / municipality, and barangay are required', 400);
  }

  const result = await executor(
    `SELECT p.name AS province_name, p.kind AS province_kind,
            m.name AS municipality_name, b.name AS barangay_name
     FROM barangays b
     JOIN municipalities m ON m.code = b.municipality_code
     JOIN provinces p ON p.code = m.province_code
     WHERE p.code = $1 AND m.code = $2 AND b.code = $3`,
    [provinceCode, municipalityCode, barangayCode],
  );
  if (!result.rows[0]) throw new AppError('Selected location is invalid', 400);
  const row = result.rows[0];
  const provinceName = row.province_kind === 'ncr' ? 'Metro Manila' : row.province_name;
  return {
    provinceCode,
    municipalityCode,
    barangayCode,
    streetAddress: streetAddress?.trim() || null,
    location: `${row.barangay_name}, ${row.municipality_name}, ${provinceName}${streetAddress?.trim() ? `, ${streetAddress.trim()}` : ''}`,
  };
}

export async function getPurchaseInsights({ page = 1, limit = 10, branchId = null, search = '', provinceCode = '', municipalityCode = '', barangayCode = '', customerTypeId = '', purchaseFilter = 'all' } = {}) {
  await getCustomerLocationColumns({ query });
  const availableLocationColumns = customerLocationColumnsCache || new Set();
  const params = [];
  let filterClauses = '';

  if (branchId) {
    params.push(branchId);
    filterClauses += ` AND c.branch_id = $${params.length}`;
  }
  if (search) {
    params.push(`%${search}%`);
    filterClauses += ` AND (c.name ILIKE $${params.length} OR c.location ILIKE $${params.length} OR c.phone_number ILIKE $${params.length})`;
  }
  if (provinceCode && availableLocationColumns.has('province_code')) {
    params.push(provinceCode);
    filterClauses += ` AND c.province_code = $${params.length}`;
  }
  if (municipalityCode && availableLocationColumns.has('municipality_code')) {
    params.push(municipalityCode);
    filterClauses += ` AND c.municipality_code = $${params.length}`;
  }
  if (barangayCode && availableLocationColumns.has('barangay_code')) {
    params.push(barangayCode);
    filterClauses += ` AND c.barangay_code = $${params.length}`;
  }
  if (customerTypeId) {
    params.push(customerTypeId);
    filterClauses += ` AND c.customer_type_id = $${params.length}`;
  }

  const customerCteParams = [...params];
  const manilaPurchaseDate = sqlManilaDate('c.latest_lpg_purchase_date');
  const manilaToday = SQL_TODAY;
  const customerDaysSince = `${manilaToday} - ${manilaPurchaseDate}`;
  let purchaseRangeClause = '';
  if (purchaseFilter === '25_28') purchaseRangeClause = `AND ${customerDaysSince} BETWEEN 25 AND 28`;
  else if (purchaseFilter === '29_30') purchaseRangeClause = `AND ${customerDaysSince} BETWEEN 29 AND 30`;
  else if (purchaseFilter === '25_30') purchaseRangeClause = `AND ${customerDaysSince} BETWEEN 25 AND 30`;
  else if (purchaseFilter === '20_24') purchaseRangeClause = `AND ${customerDaysSince} BETWEEN 20 AND 24`;
  else if (purchaseFilter === '19_below') purchaseRangeClause = `AND ${customerDaysSince} <= 19`;
  else purchaseRangeClause = `AND ${customerDaysSince} BETWEEN 25 AND 30`;

  const customerCtes = `
    WITH customer_lpg AS (
      SELECT c.customer_id, c.name, c.location, c.branch_id,
             c.phone_number, c.customer_type_id, b.name AS branch_name,
             COALESCE(SUM(sr.sale_quantity), 0)::int AS total_lpg_bought,
             MAX(sr.date_created) AS latest_lpg_purchase_date
      FROM customers c
      LEFT JOIN branches b ON b.branch_id = c.branch_id
      LEFT JOIN sales_records sr ON sr.customer_id = c.customer_id
        AND sr.branch_id = c.branch_id
        AND sr.status IN ('Active', 'Finished')
      WHERE c.is_archived = FALSE ${filterClauses}
      GROUP BY c.customer_id, c.name, c.location, c.branch_id, c.phone_number,
               c.customer_type_id, b.name
    )`;

  const topResult = await query(
    `${customerCtes}
     SELECT customer_id, name, location, branch_id, branch_name, total_lpg_bought, latest_lpg_purchase_date
     FROM customer_lpg
     WHERE total_lpg_bought > 0
     ORDER BY total_lpg_bought DESC, name ASC
     LIMIT 3`,
    customerCteParams,
  );

  const countsResult = await query(
    `${customerCtes},
     aging AS (
       SELECT customer_id,
              CASE
                WHEN latest_lpg_purchase_date IS NULL THEN NULL
                ELSE ${SQL_TODAY} - ${sqlManilaDate('latest_lpg_purchase_date')}
              END AS days_since
       FROM customer_lpg
       WHERE total_lpg_bought > 0
     )
     SELECT
       COUNT(*) FILTER (WHERE days_since BETWEEN 29 AND 30)::int AS near_29_30,
       COUNT(*) FILTER (WHERE days_since BETWEEN 25 AND 28)::int AS near_25_28,
       COUNT(*) FILTER (WHERE days_since BETWEEN 20 AND 24)::int AS early_warning,
       COUNT(*) FILTER (WHERE days_since BETWEEN 31 AND 60)::int AS overdue_31_60,
       COUNT(*) FILTER (WHERE days_since BETWEEN 61 AND 90)::int AS overdue_61_90,
       COUNT(*) FILTER (WHERE days_since >= 91)::int AS overdue_90_plus
     FROM aging`,
    customerCteParams,
  );

  const offset = (page - 1) * limit;
  const alertParams = [...params, limit, offset];
  const limitIndex = params.length + 1;
  const offsetIndex = params.length + 2;
  const alertResult = await query(
    `${customerCtes}
     SELECT c.customer_id, c.name, c.location, c.branch_id, c.branch_name,
            c.phone_number, c.total_lpg_bought, c.latest_lpg_purchase_date,
            GREATEST(0, ${SQL_TODAY} - ${sqlManilaDate('c.latest_lpg_purchase_date')})::int AS days_since,
            GREATEST(0, ${SQL_TODAY} - ${sqlManilaDate('c.latest_lpg_purchase_date')})::int AS days_since_last_purchase
     FROM customer_lpg c
     WHERE c.total_lpg_bought > 0
       AND c.latest_lpg_purchase_date IS NOT NULL
       ${purchaseRangeClause}
     ORDER BY c.latest_lpg_purchase_date ASC
     LIMIT $${limitIndex} OFFSET $${offsetIndex}`,
    alertParams,
  );

  const countParams = [...params];
  const alertCountResult = await query(
    `${customerCtes}
     SELECT COUNT(*)::int AS total
     FROM customer_lpg c
     WHERE c.total_lpg_bought > 0
       AND c.latest_lpg_purchase_date IS NOT NULL
       ${purchaseRangeClause}`,
    countParams,
  );

  const counts = countsResult.rows[0] || {};
  const closeCount = Number(counts.near_29_30 || 0) + Number(counts.near_25_28 || 0);
  const overdueCount = Number(counts.overdue_31_60 || 0) + Number(counts.overdue_61_90 || 0) + Number(counts.overdue_90_plus || 0);
  const total = Number(alertCountResult.rows[0]?.total || 0);

  return {
    top_customers: topResult.rows,
    close_count: closeCount,
    close_breakdown: {
      days_29_30: Number(counts.near_29_30 || 0),
      days_25_28: Number(counts.near_25_28 || 0),
    },
    early_warning_count: Number(counts.early_warning || 0),
    overdue_count: overdueCount,
    overdue_breakdown: {
      days_31_60: Number(counts.overdue_31_60 || 0),
      days_61_90: Number(counts.overdue_61_90 || 0),
      days_90_plus: Number(counts.overdue_90_plus || 0),
    },
    alerts: alertResult.rows,
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / limit)),
    },
  };
}

export async function listCustomerTypes() {
  const result = await query(
    `SELECT customer_type_id, name
     FROM customer_type
     ORDER BY name ASC`,
  );
  return result.rows;
}
