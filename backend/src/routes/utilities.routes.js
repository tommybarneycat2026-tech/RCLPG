import { Router } from "express";
import { authenticate, requireAdministrator, requireAllBranchAccess } from "../middleware/auth.js";
import { withValidation } from "../middleware/validate.js";
import * as utilityController from "../controllers/utilityController.js";

const router = Router();
router.use(authenticate);

router.get("/", ...withValidation(utilityController.listUtilities));
router.post("/", requireAdministrator, ...withValidation(utilityController.createUtility));
router.put("/:utilityId", requireAdministrator, ...withValidation(utilityController.updateUtility));
router.patch("/:utilityId/stock", requireAdministrator, ...utilityController.addUtilityStock);
router.post("/:utilityId/transfer", requireAdministrator, ...utilityController.transferUtilityStock);
router.delete("/:utilityId", requireAdministrator, ...withValidation(utilityController.archiveUtility));

router.get("/sales", ...withValidation(utilityController.listUtilitySales));
router.get("/sales/export", requireAllBranchAccess, ...withValidation(utilityController.downloadUtilitySales));
router.post("/sales", ...withValidation(utilityController.createUtilitySale));
router.put("/sales/:utilitySaleId", requireAdministrator, ...withValidation(utilityController.updateUtilitySale));
router.delete("/sales/:utilitySaleId", requireAdministrator, ...withValidation(utilityController.deleteUtilitySale));

export default router;
