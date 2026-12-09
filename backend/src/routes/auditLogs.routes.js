import { Router } from "express";
import { validate } from "../middleware/validate.js";
import { authenticate, requireAdministrator } from "../middleware/auth.js";
import * as auditLogController from "../controllers/auditLogController.js";

const router = Router();

// Audit history is administrator-only.
router.use(authenticate, requireAdministrator);

router.get("/", ...auditLogController.listAuditLogs, validate);
router.get("/options", auditLogController.getAuditFilterOptions);
router.get("/count", ...auditLogController.countAuditLogs, validate);
router.get("/export", ...auditLogController.downloadAuditLogs, validate);
router.delete("/", ...auditLogController.deleteAuditLogs, validate);

export default router;
