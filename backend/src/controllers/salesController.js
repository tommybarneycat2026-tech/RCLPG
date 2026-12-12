import { body, param, query as q } from "express-validator";
import * as salesService from "../services/salesService.js";
import { PRICE_TYPES, PAYMENT_METHODS } from "../utils/constants.js";
import { asyncHandler } from "../middleware/errorHandler.js";
import { broadcastRealtime } from "../utils/realtime.js";
import { isAdministratorRole } from "../utils/roles.js";
import { logAudit, safeLookup, diffChanges, peso, productLabel } from "../utils/auditLog.js";

const SALE_AUDIT_FIELDS = [
  ["customer_name", "Customer"],
  ["brand", "Brand"],
  ["weight_class", "Weight Class"],
  ["product_status", "Product Status"],
  ["sale_quantity", "Quantity"],
  ["price_type", "Price Type"],
  ["unit_price", "Unit Price"],
  ["total_amount", "Total Amount"],
  ["lpg_tank_variant", "Trade-in Tank"],
  ["is_purchased_tank", "Purchased Tank"],
];

const saleSnapshot = (sale) =>
  Object.fromEntries(SALE_AUDIT_FIELDS.map(([key, label]) => [label, sale?.[key] ?? null]));

export const listSales = [
  q("search").optional().isString(),
  q("page").optional().isInt({ min: 1 }),
  q("limit").optional().isInt({ min: 1, max: 100 }),
  q("todayOnly").optional().isIn(["true", "false"]),
  q("dateFilter").optional({ values: "falsy" }).isISO8601(),
  q("customerName").optional().isString(),
  q("productFilter").optional().isString(),
  q("paymentType").optional().isIn(["all", "fully_paid", "credit", "credit_payment"]),
  asyncHandler(async (req, res) => {
    const result = await salesService.listSales({
      search: req.query.search || "",
      page: Number(req.query.page) || 1,
      limit: Number(req.query.limit) || 10,
      todayOnly: req.query.todayOnly === "true",
      dateFilter: req.query.dateFilter || "",
      customerName: req.query.customerName || "",
      productFilter: req.query.productFilter || "",
      paymentType: req.query.paymentType || "all",
      branchId: req.user?.branchId || null,
    });
    res.json({ success: true, ...result });
  }),
];

export const createSale = [
  body("productId").notEmpty().withMessage("Product is required"),
  body("quantity").isInt({ min: 1 }).withMessage("Quantity must be at least 1"),
  body("unitPrice")
    .isFloat({ min: 0 })
    .withMessage("Unit price must be positive"),
  body("priceType").isIn(PRICE_TYPES).withMessage("Invalid price type"),
  body("paymentMethod")
    .optional()
    .isIn(PAYMENT_METHODS)
    .withMessage("Invalid payment method"),
  body("initialPayment")
    .optional()
    .isFloat({ min: 0 })
    .withMessage("Initial payment cannot be negative"),
  // Only required when the selected product is a Filled Tank (exchange
  // sale). Empty Cylinder products are sold directly with no trade-in, so
  // this is validated conditionally inside salesService instead.
  body("lpgTankVariant").optional({ values: "falsy" }).trim().isString(),
  body("purchaseTank").optional().isBoolean(),
  body("is_purchased_tank").optional().isBoolean(),
  body("emptyTankProductId").optional({ values: "falsy" }).isString(),
  body("customerId").optional({ values: "falsy" }).isUUID(),
  body("customer_type_id").optional({ values: "falsy" }).isUUID().withMessage("Invalid customer type"),
  body("walkIn").optional().isBoolean(),
  // Walk-in customers may leave the name blank.
  body("customerName").custom((value, { req }) => {
    if (req.body.customerId || req.body.walkIn === true) return true;
    if (!String(value ?? "").trim()) throw new Error("Customer name is required");
    return true;
  }),
  asyncHandler(async (req, res) => {
    const sale = await salesService.createSale({
      walkIn: req.body.walkIn === true,
      customerId: req.body.customerId,
      customerName: req.body.customerName,
      location: req.body.location,
      phoneNumber: req.body.phoneNumber,
      provinceCode: req.body.provinceCode,
      municipalityCode: req.body.municipalityCode,
      barangayCode: req.body.barangayCode,
      streetAddress: req.body.streetAddress,
      customerTypeId: req.body.customer_type_id,
      productId: req.body.productId,
      quantity: req.body.quantity,
      unitPrice: req.body.unitPrice,
      priceType: req.body.priceType,
      paymentMethod: req.body.paymentMethod || "Fully Paid",
      initialPayment: req.body.initialPayment,
      lpgTankVariant: req.body.lpgTankVariant,
      purchaseTank: req.body.is_purchased_tank ?? req.body.purchaseTank ?? false,
      is_purchased_tank: req.body.is_purchased_tank ?? req.body.purchaseTank ?? false,
      emptyTankProductId: req.body.emptyTankProductId,
      // Administrators and "All Branches" staff choose the sale's branch;
      // staff assigned to a branch always sell from it.
      branchId: isAdministratorRole(req.admin?.role) || req.user?.allBranchAccess
        ? (req.body.branchId || req.user?.branchId || null)
        : (req.user?.branchId || null),
    });
    logAudit(req, {
      module: "LPG Sale",
      action: "Create",
      entityId: sale?.sale_id,
      branchId: sale?.branch_id,
      description: `Recorded LPG sale to ${sale?.customer_name || "customer"}: ${sale?.sale_quantity ?? req.body.quantity} x ${productLabel(sale)} — ${peso(sale?.total_amount)} (${req.body.paymentMethod || "Fully Paid"})`,
      details: {
        record: saleSnapshot(sale),
        paymentMethod: req.body.paymentMethod || "Fully Paid",
        initialPayment: req.body.initialPayment ?? null,
      },
    });
    broadcastRealtime("sales:changed", { action: "created", sale });
    broadcastRealtime("inventory:changed", { action: "stock-updated", resource: "sale", sale });
    res.status(201).json({ success: true, data: sale });
  }),
];

export const updateSale = [
  param("saleId").isUUID(),
  body("customerName").notEmpty(),
  body("productId").notEmpty(),
  body("quantity").isInt({ min: 1 }),
  body("unitPrice").isFloat({ min: 0 }),
  body("priceType").isIn(PRICE_TYPES),
  body("lpgTankVariant").optional({ values: "falsy" }).trim().isString(),
  body("purchaseTank").optional().isBoolean(),
  body("is_purchased_tank").optional().isBoolean(),
  body("emptyTankProductId").optional({ values: "falsy" }).isString(),
  asyncHandler(async (req, res) => {
    const before = await safeLookup(() => salesService.getSaleById(req.params.saleId));
    const sale = await salesService.updateSale(req.params.saleId, {
      customerName: req.body.customerName,
      location: req.body.location,
      phoneNumber: req.body.phoneNumber,
      provinceCode: req.body.provinceCode,
      municipalityCode: req.body.municipalityCode,
      barangayCode: req.body.barangayCode,
      streetAddress: req.body.streetAddress,
      productId: req.body.productId,
      quantity: req.body.quantity,
      unitPrice: req.body.unitPrice,
      priceType: req.body.priceType,
      lpgTankVariant: req.body.lpgTankVariant,
      purchaseTank: req.body.is_purchased_tank ?? req.body.purchaseTank ?? false,
      is_purchased_tank: req.body.is_purchased_tank ?? req.body.purchaseTank ?? false,
      emptyTankProductId: req.body.emptyTankProductId,
    },
    // Staff may only override sales in their own branch; administrators are
    // not branch-restricted here.
    isAdministratorRole(req.admin?.role) ? null : (req.user?.branchId || null));
    logAudit(req, {
      module: "LPG Sale",
      action: "Update",
      entityId: req.params.saleId,
      branchId: sale?.branch_id,
      description: `Overrode LPG sale of ${sale?.customer_name || "customer"}: ${sale?.sale_quantity} x ${productLabel(sale)} — ${peso(sale?.total_amount)}`,
      details: { changes: diffChanges(before, sale, SALE_AUDIT_FIELDS) },
    });
    broadcastRealtime("sales:changed", { action: "updated", sale });
    broadcastRealtime("inventory:changed", { action: "stock-updated", resource: "sale", sale });
    res.json({ success: true, data: sale });
  }),
];

export const deleteSale = [
  param("saleId").isUUID(),
  asyncHandler(async (req, res) => {
    const before = await safeLookup(() => salesService.getSaleById(req.params.saleId));
    const result = await salesService.deleteSale(req.params.saleId);
    logAudit(req, {
      module: "LPG Sale",
      action: "Delete",
      entityId: req.params.saleId,
      branchId: before?.branch_id,
      description: before
        ? `Deleted LPG sale of ${before.customer_name}: ${before.sale_quantity} x ${productLabel(before)} — ${peso(before.total_amount)}`
        : `Deleted LPG sale ${req.params.saleId}`,
      details: before ? { deletedRecord: saleSnapshot(before) } : null,
    });
    broadcastRealtime("sales:changed", { action: "deleted", sale: result });
    broadcastRealtime("inventory:changed", { action: "stock-updated", resource: "sale", sale: result });
    res.json({ success: true, data: result });
  }),
];
