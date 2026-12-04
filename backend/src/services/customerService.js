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
    `SELECT customer_id, name, location, phone_number, is_archived, archived_at, created_at
     FROM customers
     WHERE ($1 = '' OR name ILIKE $2 OR location ILIKE $2 OR phone_number ILIKE $2)
     ${archiveClause}
     ${branchClause}
     ORDER BY name ASC`,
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
  { name, location, phoneNumber, customerId },
  client = null,
) {
  if (customerId) {
    const existing = await getCustomerById(customerId, client);
    if (!existing) throw new AppError('Customer not found', 404);
    return existing;
  }
  return createCustomer({ name, location, phoneNumber }, client);
}
