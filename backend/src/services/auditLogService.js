import { query } from "../config/db.js";
import { sqlManilaDate } from "../utils/timezone.js";

export const AUDIT_MODULES = [
  "LPG Sale",
  "Utility Sale",
  "Customer",
  "Expense",
  "Credit Payment",
  "LPG Inventory",
  "Utility Inventory",
  "Brand",
  "Report Download",
  "Staff Account",
  "Branch",
  "Sign-in",
  "Audit Log",
];

export const AUDIT_ACTIONS = [
  "Create",
  "Update",
  "Delete",
  "Archive",
  "Add Stock",
  "Transfer Stock",
  "Download",
  "Sign In",
  "Failed Sign In",
];

/** Maximum rows written to one audit log PDF. */
export const AUDIT_EXPORT_LIMIT = 10000;

export async function createAuditLog({
  actorId = null,
  actorName = null,
  actorUsername = null,
  actorRole = null,
  branchId = null,
  module,
  action,
  entityId = null,
  description,
  details = null,
  ipAddress = null,
}) {
  const result = await query(
    `INSERT INTO audit_logs
      (actor_id, actor_name, actor_username, actor_role, branch_id, module, action, entity_id, description, details, ip_address)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
     RETURNING audit_id`,
    [
      actorId,
      actorName,
      actorUsername,
      actorRole,
      branchId,
      module,
      action,
      entityId == null ? null : String(entityId),
      description,
      details == null ? null : JSON.stringify(details),
      ipAddress,
    ],
  );
  return result.rows[0];
}

/**
 * Shared WHERE clause for listing, exporting, and deleting audit logs, so all
 * three always act on exactly the same rows. Placeholders start at $1.
 */
function buildAuditFilter({ search = "", module = "", action = "", branchId = null, startDate = "", endDate = "" } = {}) {
  const conditions = [];
  const params = [];

  if (search.trim()) {
    params.push(`%${search.trim()}%`);
    const p = `$${params.length}`;
    conditions.push(
      `(al.description ILIKE ${p} OR al.actor_name ILIKE ${p} OR al.actor_username ILIKE ${p} OR al.module ILIKE ${p})`,
    );
  }
  if (module) {
    params.push(module);
    conditions.push(`al.module = $${params.length}`);
  }
  if (action) {
    params.push(action);
    conditions.push(`al.action = $${params.length}`);
  }
  if (startDate) {
    params.push(startDate);
    conditions.push(`${sqlManilaDate("al.created_at")} >= $${params.length}::date`);
  }
  if (endDate) {
    params.push(endDate);
    conditions.push(`${sqlManilaDate("al.created_at")} <= $${params.length}::date`);
  }
  if (branchId) {
    params.push(branchId);
    conditions.push(`al.branch_id = $${params.length}`);
  }

  return {
    whereClause: conditions.length ? `WHERE ${conditions.join(" AND ")}` : "",
    params,
  };
}

const AUDIT_SELECT = `
  SELECT al.audit_id, al.created_at, al.actor_id, al.actor_name, al.actor_username,
         al.actor_role, al.branch_id, b.name AS branch_name, al.module, al.action,
         al.entity_id, al.description, al.details, al.ip_address
  FROM audit_logs al
  LEFT JOIN branches b ON b.branch_id = al.branch_id`;

export async function countAuditLogs(filters = {}) {
  const { whereClause, params } = buildAuditFilter(filters);
  const result = await query(`SELECT COUNT(*)::int AS total FROM audit_logs al ${whereClause}`, params);
  return result.rows[0].total;
}

export async function listAuditLogs({ page = 1, limit = 15, ...filters } = {}) {
  const { whereClause, params } = buildAuditFilter(filters);
  const total = await countAuditLogs(filters);

  const offset = (page - 1) * limit;
  const dataParams = [...params, limit, offset];
  const dataResult = await query(
    `${AUDIT_SELECT}
     ${whereClause}
     ORDER BY al.created_at DESC, al.audit_id DESC
     LIMIT $${dataParams.length - 1} OFFSET $${dataParams.length}`,
    dataParams,
  );

  return {
    data: dataResult.rows,
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.ceil(total / limit) || 1,
    },
  };
}

export async function getAuditLogsForExport(filters = {}) {
  const { whereClause, params } = buildAuditFilter(filters);
  const dataParams = [...params, AUDIT_EXPORT_LIMIT];
  const result = await query(
    `${AUDIT_SELECT}
     ${whereClause}
     ORDER BY al.created_at DESC, al.audit_id DESC
     LIMIT $${dataParams.length}`,
    dataParams,
  );
  return result.rows;
}

/** Permanently delete the audit logs matching the filters. Returns the count. */
export async function deleteAuditLogs(filters = {}) {
  const { whereClause, params } = buildAuditFilter(filters);
  const result = await query(`DELETE FROM audit_logs al ${whereClause}`, params);
  return result.rowCount;
}

/** Retention cleanup: delete logs older than `days` days. Returns the count. */
export async function purgeAuditLogsOlderThan(days) {
  const result = await query(
    `DELETE FROM audit_logs WHERE created_at < NOW() - make_interval(days => $1::int)`,
    [days],
  );
  return result.rowCount;
}
