import { Router } from "express";
import { withValidation } from "../middleware/validate.js";
import { authenticate, requireAdministrator } from "../middleware/auth.js";
import * as productController from "../controllers/productController.js";

const router = Router();

router.use(authenticate);

// Read access is available to every authenticated user (staff have
// read-only access to the Inventory Catalog). Writes are admin-only.
router.get("/", ...withValidation(productController.listProducts));
router.post(
  "/",
  requireAdministrator,
  ...withValidation(productController.createProduct)
);
router.put(
  "/:productId",
  requireAdministrator,
  ...withValidation(productController.updateProduct)
);
router.patch(
  "/:productId/stock",
  requireAdministrator,
  ...productController.addStock,
);
router.post(
  "/:productId/transfer",
  requireAdministrator,
  ...productController.transferStock,
);
router.patch(
  "/:productId/archive",
  requireAdministrator,
  ...withValidation(productController.archiveProduct)
);
router.delete(
  "/:productId",
  requireAdministrator,
  ...withValidation(productController.deleteProduct)
);

// Static endpoints
router.get("/summary/weekly", productController.weeklySummary);
router.get("/summary/brands", productController.brandOverview);
router.get("/alerts/low-stock", productController.lowStock);

export default router;
