import { query } from '../config/db.js';
import { AppError } from '../middleware/errorHandler.js';

export async function listBranches() {
  const result = await query(
    `SELECT b.branch_id, b.name, b.location, b.status, b.created_at,
            (SELECT COUNT(*)::int FROM admins a
              WHERE a.branch_id = b.branch_id AND a.status = 'Active') AS staff_count,
            (SELECT COUNT(*)::int FROM customers c
              WHERE c.branch_id = b.branch_id AND c.is_archived = FALSE) AS customer_count
     FROM branches b
     ORDER BY b.name ASC`
  );
  return result.rows;
}

export async function getBranchById(branchId) {
  const result = await query('SELECT branch_id, name, location, status, created_at FROM branches WHERE branch_id=$1', [branchId]);
  return result.rows[0] || null;
}

export async function createBranch({ name, location, status = 'active' }) {
  const trimmed = name?.trim();
  if (!trimmed) throw new AppError('Branch name is required', 400);
  const result = await query(
    `INSERT INTO branches (name, location, status) VALUES ($1,$2,$3)
     RETURNING branch_id, name, location, status, created_at`,
    [trimmed, location?.trim() || null, status]
  );
  return result.rows[0];
}

export async function updateBranch(branchId, fields) {
  const updates=[]; const values=[]; let i=1;
  if (fields.name !== undefined) {
    const name=fields.name.trim(); if (!name) throw new AppError('Branch name is required',400);
    updates.push(`name=$${i++}`); values.push(name);
  }
  if (fields.location !== undefined) { updates.push(`location=$${i++}`); values.push(fields.location?.trim() || null); }
  if (fields.status !== undefined) { updates.push(`status=$${i++}`); values.push(fields.status); }
  if (!updates.length) return getBranchById(branchId);
  values.push(branchId);
  const result=await query(`UPDATE branches SET ${updates.join(', ')} WHERE branch_id=$${i} RETURNING branch_id,name,location,status,created_at`, values);
  if (!result.rows[0]) throw new AppError('Branch not found',404);
  return result.rows[0];
}

export async function deactivateBranch(branchId) {
  const result=await query(`UPDATE branches SET status='inactive' WHERE branch_id=$1 RETURNING branch_id,name,location,status,created_at`,[branchId]);
  if (!result.rows[0]) throw new AppError('Branch not found',404);
  return result.rows[0];
}
