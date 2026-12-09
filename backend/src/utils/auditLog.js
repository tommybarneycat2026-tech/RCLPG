import * as auditLogService from "../services/auditLogService.js";
import { broadcastRealtime } from "./realtime.js";

/**
 * Record an audit log entry for the authenticated user on `req`.
 * Fire-and-forget: a logging failure is reported to the console but never
 * fails or delays the action that was already completed.
 */
export function logAudit(req, { module, action, description, entityId = null, branchId, details = null, actor = null }) {
  // `actor` overrides the request user (sign-in requests have no session yet).
  const user = actor || req.user || req.admin || {};
  auditLogService
    .createAuditLog({
      actorId: user.adminId || null,
      actorName: user.name || null,
      actorUsername: user.username || null,
      actorRole: user.role || null,
      branchId: branchId === undefined ? (user.branchId || null) : (branchId || null),
      module,
      action,
      entityId,
      description,
      details,
      ipAddress: req.ip || null,
    })
    .then(() => broadcastRealtime("audit:changed", { module, action }))
    .catch((err) => console.error("Failed to write audit log", err));
}

/** Run a read-only lookup used only for audit context; never throws. */
export async function safeLookup(fn) {
  try {
    return await fn();
  } catch {
    return null;
  }
}

function normalize(value) {
  if (value === null || value === undefined || value === "") return null;
  if (value instanceof Date) return value.toISOString();
  if (typeof value === "number") return value;
  const asNumber = Number(value);
  if (typeof value === "string" && value.trim() !== "" && Number.isFinite(asNumber)) return asNumber;
  return String(value);
}

/**
 * Compare selected fields of a record before and after an edit.
 * fields: array of [key, label]. Returns [{ field, from, to }] for changed fields.
 */
export function diffChanges(before, after, fields) {
  if (!before || !after) return [];
  return fields
    .filter(([key]) => normalize(before[key]) !== normalize(after[key]))
    .map(([key, label]) => ({
      field: label,
      from: before[key] ?? null,
      to: after[key] ?? null,
    }));
}

export function peso(value) {
  return `₱${Number(value || 0).toLocaleString("en-PH", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

export function productLabel(record) {
  if (!record) return "product";
  const weight = record.weight_class != null ? `${Number(record.weight_class)}kg` : "";
  const status = record.product_status || record.status || "";
  return [record.brand, weight, status ? `(${status})` : ""].filter(Boolean).join(" ") || "product";
}
