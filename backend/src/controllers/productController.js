import { body, param, query as q } from "express-validator";
import * as productService from "../services/productService.js";
import { PRODUCT_STATUSES, PRODUCT_WEIGHT_CLASSES } from "../utils/constants.js";
import { asyncHandler } from "../middleware/errorHandler.js";
import { isAdministratorRole } from "../utils/roles.js";
import { broadcastRealtime } from "../utils/realtime.js";
import { validate } from "../middleware/validate.js";
import { logAudit, safeLookup, diffChanges, peso, productLabel } from "../utils/auditLog.js";

const PRODUCT_AUDIT_FIELDS = [
  ["brand", "Brand"],
  ["weight_class", "Weight Class"],
  ["status", "Status"],
  ["is_tradeable", "Tradeable"],
  ["stock_quantity", "Stock"],
  ["regular_retail", "Regular Retail"],
  ["wholesale_price", "Wholesale Price"],
  ["initial_price", "Initial Price"],
];

const productSnapshot = (product) =>
  Object.fromEntries(PRODUCT_AUDIT_FIELDS.map(([key, label]) => [label, product?.[key] ?? null]));

export const listProducts = [
  q("search").optional().isString(),
  q("brand").optional({ values: "falsy" }).isString(),
  q("condition").optional({ values: "falsy" }).isIn(["filled", "empty"]),
  q("stockTier").optional({ values: "falsy" }).isIn(["out", "low", "good"]),
  q("includeArchived").optional().isIn(["true", "false"]),
  q("allInstances").optional().isIn(["true", "false"]),
  q("branchId")
    .optional({ values: "falsy" })
    .custom((value) => value === "all" || /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(String(value))),
  asyncHandler(async (req, res) => {
    const isAdmin = isAdministratorRole(req.admin?.role);
    // Administrators and "All Branches" staff may pick a branch ('all' = every
    // branch). Staff assigned to a branch are always scoped to it.
    const canPickBranch = isAdmin || Boolean(req.user?.allBranchAccess);
    const requestedBranchId = canPickBranch && req.query.branchId ? req.query.branchId : null;
    const branchId = requestedBranchId
      ? (requestedBranchId === "all" ? null : requestedBranchId)
      : (!isAdmin ? req.user?.branchId || null : null);
    const products = await productService.listProducts({
      search: req.query.search || "",
      brand: req.query.brand || "",
      condition: req.query.condition || "",
      stockTier: req.query.stockTier || "",
      includeArchived: req.query.includeArchived === "true",
      showAllInstances: req.query.allInstances === "true",
      branchId,
    });

    // Initial (acquisition) price is sensitive cost data — only admins may
    // view it. Staff receive every other product field unchanged.
    const data = isAdmin
      ? products
      : products.map(({ initial_price, ...rest }) => rest);

    res.json({ success: true, data });
  }),
];

export const createProduct = [
  body("brand").trim().notEmpty().withMessage("Brand is required"),
  body("weightClass")
    .custom((value) => value !== "" && value !== null && PRODUCT_WEIGHT_CLASSES.includes(Number(value)))
    .withMessage("Invalid weight class"),
  body("status").isIn(PRODUCT_STATUSES).withMessage("Invalid status"),
  body("isTradeable").optional().isBoolean().withMessage("Please choose whether the product is tradeable"),
  body("stockQuantity")
    .isInt({ min: 0 })
    .withMessage("Stock must be 0 or greater"),
  body("regularRetail")
    .isFloat({ min: 0 })
    .withMessage("Regular retail must be positive"),
  body("wholesalePrice")
    .isFloat({ min: 0 })
    .withMessage("Wholesale price must be positive"),
  body("initialPrice")
    .isFloat({ min: 0 })
    .withMessage("Initial price must be positive"),
  body("branchId").optional({ values: "falsy" }).isUUID(),
  asyncHandler(async (req, res) => {
    const product = await productService.createProduct({
      brand: req.body.brand,
      weightClass: req.body.weightClass,
      status: req.body.status,
      isTradeable: req.body.isTradeable,
      stockQuantity: req.body.stockQuantity,
      regularRetail: req.body.regularRetail,
      wholesalePrice: req.body.wholesalePrice,
      initialPrice: req.body.initialPrice,
    }, req.body.branchId || req.user?.branchId || null);
    logAudit(req, {
      module: "LPG Inventory",
      action: "Create",
      entityId: product?.product_id,
      branchId: product?.branch_id,
      description: `Added LPG product ${productLabel(product)} — stock ${product?.stock_quantity}, retail ${peso(product?.regular_retail)}`,
      details: { record: productSnapshot(product) },
    });
    broadcastRealtime("inventory:changed", { action: "created", resource: "product", product });
    res.status(201).json({ success: true, data: product });
  }),
];

export const updateProduct = [
  param("productId").notEmpty(),
  body("brand").optional().trim().notEmpty(),
  body("weightClass")
    .optional()
    .custom((value) => value !== "" && value !== null && PRODUCT_WEIGHT_CLASSES.includes(Number(value))),
  body("status").optional().isIn(PRODUCT_STATUSES),
  body("isTradeable").optional().isBoolean(),
  body("stockQuantity").optional().isInt({ min: 0 }),
  body("regularRetail").optional().isFloat({ min: 0 }),
  body("wholesalePrice").optional().isFloat({ min: 0 }),
  body("initialPrice").optional().isFloat({ min: 0 }),
  body("branchId").optional({ values: "falsy" }).isUUID(),
  asyncHandler(async (req, res) => {
    const branchId = req.body.branchId || req.user?.branchId || null;
    const before = branchId
      ? await safeLookup(() => productService.getProductById(req.params.productId, null, branchId))
      : null;
    const product = await productService.updateProduct(req.params.productId, {
      brand: req.body.brand,
      weightClass: req.body.weightClass,
      status: req.body.status,
      isTradeable: req.body.isTradeable,
      stockQuantity: req.body.stockQuantity,
      regularRetail: req.body.regularRetail,
      wholesalePrice: req.body.wholesalePrice,
      initialPrice: req.body.initialPrice,
    }, branchId);
    logAudit(req, {
      module: "LPG Inventory",
      action: "Update",
      entityId: req.params.productId,
      branchId: product?.branch_id || branchId,
      description: `Edited LPG product ${productLabel(product)}`,
      details: { changes: diffChanges(before, product, PRODUCT_AUDIT_FIELDS) },
    });
    broadcastRealtime("inventory:changed", { action: "updated", resource: "product", product });
    res.json({ success: true, data: product });
  }),
];

export const addStock = [
  param("productId").notEmpty(),
  body("quantity").isInt({ min: 1 }).withMessage("Quantity must be a whole number of at least 1"),
  body("branchId").optional({ values: "falsy" }).isUUID(),
  validate,
  asyncHandler(async (req, res) => {
    const branchId = req.body.branchId || req.user?.branchId || null;
    const { product, previousStock, addedQuantity } = await productService.addProductStock(
      req.params.productId,
      req.body.quantity,
      branchId,
    );
    logAudit(req, {
      module: "LPG Inventory",
      action: "Add Stock",
      entityId: req.params.productId,
      branchId,
      description: `Added ${addedQuantity} stock to ${productLabel(product)} (${previousStock} → ${product?.stock_quantity})`,
      details: { changes: [{ field: "Stock", from: previousStock, to: product?.stock_quantity }], addedQuantity },
    });
    broadcastRealtime("inventory:changed", { action: "stock-updated", resource: "product", product });
    res.json({ success: true, data: product });
  }),
];

export const transferStock = [
  param("productId").notEmpty(),
  body("quantity").isInt({ min: 1 }).withMessage("Quantity must be a whole number of at least 1"),
  body("fromBranchId").isUUID().withMessage("Select a source branch"),
  body("toBranchId").isUUID().withMessage("Select a destination branch"),
  body("toProductId").optional({ values: "falsy" }).isString().trim().notEmpty(),
  body("fromEmptyProductId").optional({ values: "falsy" }).isString().trim().notEmpty(),
  body("toEmptyProductId").optional({ values: "falsy" }).isString().trim().notEmpty(),
  validate,
  asyncHandler(async (req, res) => {
    const { fromBranchId, toBranchId } = req.body;
    const result = await productService.transferProductStock(
      req.params.productId,
      req.body.quantity,
      fromBranchId,
      toBranchId,
      req.body.toProductId || null,
      {
        fromEmptyProductId: req.body.fromEmptyProductId || null,
        toEmptyProductId: req.body.toEmptyProductId || null,
      },
    );
    const { fromProduct, toProduct, quantity, sourcePreviousStock, destinationPreviousStock, emptyReturn } = result;
    const fromName = fromProduct?.branch_name || "source branch";
    const toName = toProduct?.branch_name || "destination branch";
    const description = `Transferred ${quantity} stock of ${productLabel(fromProduct)} from ${fromName} to ${toName}`;
    const emptyNote = emptyReturn
      ? `; ${emptyReturn.quantity} empty cylinder(s) returned from ${toName} to ${fromName}`
      : "";
    const sourceEmptyChanges = emptyReturn
      ? [{ field: "Empty Cylinder Stock", from: emptyReturn.source.from, to: emptyReturn.source.to }]
      : [];
    const destinationEmptyChanges = emptyReturn
      ? emptyReturn.destination.map((change) => ({ field: "Empty Cylinder Stock", from: change.from, to: change.to }))
      : [];
    logAudit(req, {
      module: "LPG Inventory",
      action: "Transfer Stock",
      entityId: req.params.productId,
      branchId: fromBranchId,
      description: `${description}${emptyNote} (${fromName}: ${sourcePreviousStock} → ${fromProduct?.stock_quantity})`,
      details: {
        changes: [{ field: "Stock", from: sourcePreviousStock, to: fromProduct?.stock_quantity }, ...sourceEmptyChanges],
        transferredQuantity: quantity,
        toBranchId,
        ...(emptyReturn ? { emptyReturn } : {}),
      },
    });
    logAudit(req, {
      module: "LPG Inventory",
      action: "Transfer Stock",
      entityId: toProduct?.product_id,
      branchId: toBranchId,
      description: `${description}${emptyNote} (${toName}: ${destinationPreviousStock} → ${toProduct?.stock_quantity})`,
      details: {
        changes: [{ field: "Stock", from: destinationPreviousStock, to: toProduct?.stock_quantity }, ...destinationEmptyChanges],
        transferredQuantity: quantity,
        fromBranchId,
        ...(emptyReturn ? { emptyReturn } : {}),
      },
    });
    broadcastRealtime("inventory:changed", { action: "stock-transferred", resource: "product", product: toProduct });
    res.json({ success: true, data: { from: fromProduct, to: toProduct, quantity, emptyReturn } });
  }),
];

export const archiveProduct = [
  param("productId").notEmpty(),
  body("branchId").optional({ values: "falsy" }).isUUID(),
  asyncHandler(async (req, res) => {
    const branchId = req.body.branchId || req.user?.branchId || null;
    const product = await productService.archiveProduct(req.params.productId, branchId);
    logAudit(req, {
      module: "LPG Inventory",
      action: "Archive",
      entityId: req.params.productId,
      branchId: product?.branch_id || branchId,
      description: `Archived LPG product ${productLabel(product)}`,
      details: { record: productSnapshot(product) },
    });
    broadcastRealtime("inventory:changed", { action: "archived", resource: "product", product });
    res.json({ success: true, data: product });
  }),
];

export const deleteProduct = [
  param("productId").notEmpty(),
  body("branchId").optional({ values: "falsy" }).isUUID(),
  asyncHandler(async (req, res) => {
    const branchId = req.body.branchId || req.user?.branchId || null;
    const before = await safeLookup(() =>
      productService.getProductById(req.params.productId, null, branchId),
    );
    const product = await productService.deleteProduct(req.params.productId, branchId);
    logAudit(req, {
      module: "LPG Inventory",
      action: "Delete",
      entityId: req.params.productId,
      branchId: before?.branch_id || branchId,
      description: `Deleted LPG product ${productLabel(before || product)}`,
      details: { deletedRecord: productSnapshot(before || product) },
    });
    broadcastRealtime("inventory:changed", { action: "deleted", resource: "product", product });
    res.json({ success: true, data: product });
  }),
];

export const weeklySummary = asyncHandler(async (req, res) => {
  const data = await productService.getWeeklyStockSummary(req.user?.branchId || null);
  res.json({ success: true, data });
});

export const brandOverview = asyncHandler(async (req, res) => {
  const data = await productService.getBrandInventoryOverview(req.user?.branchId || null);
  res.json({ success: true, data });
});

export const lowStock = asyncHandler(async (req, res) => {
  const data = await productService.getLowStockProducts(req.user?.branchId || null);
  res.json({ success: true, data });
});
