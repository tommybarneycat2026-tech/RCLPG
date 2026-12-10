import { Router } from "express";
import { authenticate, requireAdministrator, requireAllBranchAccess } from "../middleware/auth.js";
import { validate } from "../middleware/validate.js";
import * as utilityController from "../controllers/utilityController.js";

const router = Router();
router.use(authenticate);

router.get("/", ...utilityController.listUtilities, validate);
router.post("/", requireAdministrator, ...utilityController.createUtility, validate);
router.put("/:utilityId", requireAdministrator, ...utilityController.updateUtility, validate);
router.patch("/:utilityId/stock", requireAdministrator, ...utilityController.addUtilityStock);
router.delete("/:utilityId", requireAdministrator, ...utilityController.archiveUtility, validate);

router.get("/sales", ...utilityController.listUtilitySales, validate);
router.get("/sales/export", requireAllBranchAccess, ...utilityController.downloadUtilitySales, validate);
router.post("/sales", ...utilityController.createUtilitySale, validate);
router.put("/sales/:utilitySaleId", requireAdministrator, ...utilityController.updateUtilitySale, validate);
router.delete("/sales/:utilitySaleId", requireAdministrator, ...utilityController.deleteUtilitySale, validate);

export default router;
