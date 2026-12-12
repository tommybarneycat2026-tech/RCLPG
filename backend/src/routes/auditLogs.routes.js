import { Router } from "express";
import { withValidation } from "../middleware/validate.js";
import { authenticate, requireAdministrator } from "../middleware/auth.js";
import * as auditLogController from "../controllers/auditLogController.js";

const router = Router();

// Audit history is administrator-only.
router.use(authenticate, requireAdministrator);

router.get("/", ...withValidation(auditLogController.listAuditLogs));
router.get("/options", auditLogController.getAuditFilterOptions);
router.get("/count", ...withValidation(auditLogController.countAuditLogs));
router.get("/export", ...withValidation(auditLogController.downloadAuditLogs));
router.delete("/", ...withValidation(auditLogController.deleteAuditLogs));

export default router;
