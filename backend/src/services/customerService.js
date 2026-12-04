import { query } from '../config/db.js';
import { AppError } from '../middleware/errorHandler.js';

export async function listCustomers(search = '', branchId = null) {
  const params = [search, `%${search}%`];
  const branchClause = branchId ? ` AND branch_id = $3` : '';
  if (branchId) params.push(branchId);

  const result = await query(
    `SELECT customer_id, name, location, phone_number, created_at
     FROM customers
     WHERE ($1 = '' OR name ILIKE $2 OR location ILIKE $2 OR phone_number ILIKE $2)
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
    `SELECT customer_id, name, location, phone_number, branch_id, created_at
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
     RETURNING customer_id, name, location, phone_number, branch_id, created_at`,
    [name.trim(), location?.trim() || null, phoneNumber?.trim() || null, branchId],
  );
  return result.rows[0];
}

export async function updateCustomer(customerId, { name, location, phoneNumber }) {
  const result = await query(
    `UPDATE customers
     SET name = $2, location = $3, phone_number = $4
     WHERE customer_id = $1
     RETURNING customer_id, name, location, phone_number, created_at`,
    [customerId, name.trim(), location?.trim() || null, phoneNumber?.trim() || null]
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
