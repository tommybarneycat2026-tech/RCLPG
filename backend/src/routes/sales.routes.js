import { Router } from "express";
import { withValidation } from "../middleware/validate.js";
import { authenticate, requireAdministrator } from "../middleware/auth.js";
import * as salesController from "../controllers/salesController.js";

const router = Router();

router.use(authenticate);

// Listing, creating, and updating sales remain available to any
// authenticated user (staff record/override sales as part of daily
// operations). Deleting a sale permanently removes financial history and
// is restricted to administrators.
router.get("/", ...withValidation(salesController.listSales));
router.post("/", ...withValidation(salesController.createSale));
router.put("/:saleId", ...withValidation(salesController.updateSale));
router.delete(
  "/:saleId",
  requireAdministrator,
  ...withValidation(salesController.deleteSale)
);

export default router;
