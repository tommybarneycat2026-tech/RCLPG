import { env } from "../config/env.js";
import * as auditLogService from "../services/auditLogService.js";
import { broadcastRealtime } from "./realtime.js";

const DAY_MS = 24 * 60 * 60 * 1000;
const STARTUP_DELAY_MS = 60 * 1000;

async function runRetentionCleanup(days) {
  try {
    const deleted = await auditLogService.purgeAuditLogsOlderThan(days);
    if (deleted > 0) {
      await auditLogService.createAuditLog({
        actorName: "System",
        actorRole: "System",
        module: "Audit Log",
        action: "Delete",
        description: `Automatic cleanup deleted ${deleted} audit log${deleted === 1 ? "" : "s"} older than ${days} days`,
        details: { deletedCount: deleted, retentionDays: days },
      });
      broadcastRealtime("audit:changed", { action: "Delete" });
    }
  } catch (err) {
    console.error("Audit log retention cleanup failed", err);
  }
}

/**
 * Deletes audit logs older than AUDIT_LOG_RETENTION_DAYS shortly after the
 * server starts and then once a day. Disabled when the setting is 0.
 */
export function startAuditLogRetention() {
  const days = env.auditLogRetentionDays;
  if (!days) return;
  setTimeout(() => runRetentionCleanup(days), STARTUP_DELAY_MS).unref();
  setInterval(() => runRetentionCleanup(days), DAY_MS).unref();
}
