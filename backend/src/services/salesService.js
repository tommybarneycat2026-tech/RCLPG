import pool, { query } from "../config/db.js";
import { AppError } from "../middleware/errorHandler.js";
import { ensureBrand } from "./brandService.js";
import {
  buildReportDateFilter,
  buildExportDateFilter,
} from "../utils/dateFilters.js";
import { SQL_TODAY, sqlManilaDate } from "../utils/timezone.js";
import * as productService from "./productService.js";
import * as customerService from "./customerService.js";
import * as creditService from "./creditService.js";
import * as expenseService from "./expenseService.js";
import {
  buildSalesReportSummary,
  calculateNetIncomeComponents,
} from "./reportSummary.js";
import { getSalesLogBalancePaid } from "../utils/salesLogEntries.js";
import { CANISTER_WEIGHT_CLASS, WEIGHT_CLASSES } from "../utils/constants.js";

function buildDateFilter(period, startDate, endDate, dateColumn = "sr.date_created") {
  return buildExportDateFilter(period, startDate, endDate, dateColumn);
}

function shiftFilterPlaceholders(whereClause, params, offset = 0) {
  if (!whereClause) {
    return { whereClause: "", params };
  }

  const shiftedWhereClause = whereClause.replace(/\$(\d+)/g, (_, index) => `$${Number(index) + offset}`);
  return { whereClause: shiftedWhereClause, params };
}

// Shared helper to compute the sales summary bundle used by both the
// dashboard and export codepaths. Accepts the prepared FROM/WHERE fragments
// and parameters and returns the calculated summary values and the
// already-built `reportSummary` from `buildSalesReportSummary`.
async function computeSalesSummaryBundle({
  saleBaseFrom,
  saleWhere,
  saleParams,
  saleBranchWhere = '',
  paymentWhereForSummary,
  paymentBranchWhere = '',
  summaryParams,
  totalExpenses,
}) {
  const summaryResult = await query(
    `SELECT
       COALESCE(SUM(sr.total_amount), 0)::numeric AS total_gross_revenue,
       COALESCE(SUM(CASE
         WHEN sr.is_purchased_tank THEN (
           (bi.initial_price + COALESCE(empty_bi.initial_price, 0)) * sr.sale_quantity
         )
         ELSE bi.initial_price * sr.sale_quantity
       END), 0)::numeric AS total_cogs,
       COALESCE(SUM(CASE WHEN credit_sales.sales_id IS NULL THEN sr.total_amount ELSE 0 END), 0)::numeric AS total_fully_paid_sales,
       COALESCE(SUM(CASE
         WHEN credit_sales.sales_id IS NULL THEN
           CASE
             WHEN sr.is_purchased_tank THEN ((bi.initial_price + COALESCE(empty_bi.initial_price, 0)) * sr.sale_quantity)
             ELSE bi.initial_price * sr.sale_quantity
           END
         ELSE 0
       END), 0)::numeric AS total_fully_paid_cogs,
       COALESCE(SUM(CASE WHEN credit_sales.sales_id IS NOT NULL AND GREATEST(sr.total_amount - COALESCE(pay.total_paid, 0), 0) <= 0 THEN sr.total_amount ELSE 0 END), 0)::numeric AS fully_paid_credit_sales,
       COALESCE(SUM(CASE
         WHEN credit_sales.sales_id IS NOT NULL AND GREATEST(sr.total_amount - COALESCE(pay.total_paid, 0), 0) <= 0 THEN
           CASE
             WHEN sr.is_purchased_tank THEN ((bi.initial_price + COALESCE(empty_bi.initial_price, 0)) * sr.sale_quantity)
             ELSE bi.initial_price * sr.sale_quantity
           END
         ELSE 0
       END), 0)::numeric AS fully_paid_credit_cogs,
       COALESCE(SUM(CASE WHEN credit_sales.sales_id IS NULL OR GREATEST(sr.total_amount - COALESCE(pay.total_paid, 0), 0) <= 0 THEN sr.total_amount ELSE 0 END), 0)::numeric AS qualified_sales_revenue,
       COALESCE(SUM(CASE
         WHEN credit_sales.sales_id IS NULL OR GREATEST(sr.total_amount - COALESCE(pay.total_paid, 0), 0) <= 0 THEN
           CASE
             WHEN sr.is_purchased_tank THEN ((bi.initial_price + COALESCE(empty_bi.initial_price, 0)) * sr.sale_quantity)
             ELSE bi.initial_price * sr.sale_quantity
           END
         ELSE 0
       END), 0)::numeric AS qualified_cogs,
       COALESCE(SUM(CASE WHEN credit_sales.sales_id IS NOT NULL THEN sr.total_amount ELSE 0 END), 0)::numeric AS projected_credit_sales_revenue,
       COALESCE(SUM(CASE
         WHEN credit_sales.sales_id IS NOT NULL THEN
           CASE
             WHEN sr.is_purchased_tank THEN ((bi.initial_price + COALESCE(empty_bi.initial_price, 0)) * sr.sale_quantity)
             ELSE bi.initial_price * sr.sale_quantity
           END
         ELSE 0
       END), 0)::numeric AS projected_credit_cogs,
       COALESCE(SUM(p.weight_class * sr.sale_quantity), 0)::numeric AS total_volume_kg,
       COUNT(*)::int AS total_orders
     ${saleBaseFrom}`,
    saleParams,
  );

  const creditPaymentSql = `
    SELECT
       COALESCE(SUM(paid_amount),0)::numeric AS actual_credit_sales_revenue
    FROM (
        SELECT
            ch.sales_id,
            SUM(
                CASE
                    WHEN ch.payment_option='Credit'
                    AND COALESCE(ch.balance_paid,0)>0
                    THEN ch.balance_paid
                    ELSE 0
                END
            )::numeric AS paid_amount
        FROM credit_history ch
        JOIN sales_records sr
          ON sr.sale_id = ch.sales_id
        JOIN customers c ON c.customer_id = sr.customer_id AND c.branch_id = sr.branch_id
        LEFT JOIN branches b ON b.branch_id = sr.branch_id
        JOIN lpg_products p ON p.product_id = sr.product_id
        JOIN branch_inventory bi ON bi.branch_id = sr.branch_id AND bi.product_id = p.product_id
        WHERE sr.status IN ('Active','Finished')
          AND ch.payment_option='Credit'
          AND COALESCE(ch.balance_paid,0)>0
          ${paymentWhereForSummary}
          ${paymentBranchWhere}
        GROUP BY ch.sales_id
    ) payment_totals
  `;

  const creditPaymentResult = await query(creditPaymentSql, summaryParams);

  const summary = summaryResult.rows[0];
  const costOfGoodsSold = Number(summary.total_cogs);
  const totalFullyPaidSales = Number(summary.total_fully_paid_sales || 0);
  const totalFullyPaidCostOfGoodsSold = Number(summary.total_fully_paid_cogs || 0);
  const totalOrders = summary.total_orders || 0;

  const creditBalanceResult = await query(
    `SELECT
       COALESCE(SUM(GREATEST(sr.total_amount - COALESCE(pay.total_paid, 0), 0)), 0)::numeric AS total_credit_balance
     FROM sales_records sr
     LEFT JOIN (
       SELECT sales_id, SUM(balance_paid)::numeric AS total_paid
       FROM credit_history
       GROUP BY sales_id
     ) pay ON pay.sales_id = sr.sale_id
     WHERE sr.status IN ('Active', 'Finished')
       ${saleWhere}
       ${saleBranchWhere}
       AND EXISTS (
         SELECT 1
         FROM credit_history ch
         WHERE ch.sales_id = sr.sale_id
           AND ch.payment_option = 'Credit'
       )
       AND GREATEST(sr.total_amount - COALESCE(pay.total_paid, 0), 0) > 0`,
    saleParams,
  );

  const totalCreditBalance = Number(creditBalanceResult.rows[0].total_credit_balance || 0);
  const actualCreditSalesRevenue = Number(creditPaymentResult.rows[0]?.actual_credit_sales_revenue || 0);
  const grossIncome = Number(totalFullyPaidSales || 0) + actualCreditSalesRevenue;

  const reportSummary = buildSalesReportSummary({
    totalRevenue: grossIncome,
    costOfGoodsSold,
    totalExpenses,
    totalOrders,
    totalVolumeKg: Number(summary.total_volume_kg),
    totalFullyPaidSales,
    totalFullyPaidCostOfGoodsSold,
    fullyPaidCreditSalesRevenue: Number(summary.fully_paid_credit_sales || 0),
    fullyPaidCreditCostOfGoodsSold: Number(summary.fully_paid_credit_cogs || 0),
    actualCreditSalesRevenue,
    expectedCreditSalesRevenue: Number(summary.projected_credit_sales_revenue || 0),
    expectedCreditCostOfGoodsSold: Number(summary.projected_credit_cogs || 0),
    qualifiedSalesRevenue: Number(summary.qualified_sales_revenue || 0),
    qualifiedCostOfGoodsSold: Number(summary.qualified_cogs || 0),
    totalCreditBalance,
  });

  return {
    reportSummary,
    summaryRow: summary,
    totalOrders,
    totalVolumeKg: Number(summary.total_volume_kg),
    totalFullyPaidSales,
    totalFullyPaidCostOfGoodsSold,
    costOfGoodsSold,
    totalCreditBalance,
    actualCreditSalesRevenue,
    grossIncome,
  };
}

export async function listSales({
  search = "",
  page = 1,
  limit = 10,
  todayOnly = false,
  period,
  startDate,
  endDate,
  customerName = "",
  productFilter = "",
  dateFilter = "",
  paymentType = "all",
  branchId = null,
} = {}) {
  const offset = (page - 1) * limit;
  const statusFilter = "('Active', 'Finished')";

  const buildDateClause = ({ dateColumn, params, index }) => {
    if (todayOnly) {
      return {
        clause: `AND ${sqlManilaDate(dateColumn)} = ${SQL_TODAY}`,
        params,
        nextIdx: index,
      };
    }

    if (period) {
      const filter = buildDateFilter(period, startDate, endDate, dateColumn);
      params.push(...filter.params);
      return {
        clause: filter.where,
        params,
        nextIdx: filter.nextIdx,
      };
    }

    if (dateFilter) {
      params.push(dateFilter);
      return {
        clause: `AND ${sqlManilaDate(dateColumn)} = $${index}`,
        params,
        nextIdx: index + 1,
      };
    }

    return {
      clause: "",
      params,
      nextIdx: index,
    };
  };

  const salesParams = [search, `%${search}%`];
  let salesIdx = 3;
  const salesDate = buildDateClause({
    dateColumn: "sr.date_created",
    params: salesParams,
    index: salesIdx,
  });
  salesIdx = salesDate.nextIdx;

  let salesCustomerClause = "";
  if (customerName) {
    salesCustomerClause = `AND c.name ILIKE $${salesIdx++}`;
    salesParams.push(`%${customerName}%`);
  }

  let salesProductClause = "";
  if (productFilter) {
    salesProductClause = `AND (p.brand ILIKE $${salesIdx} OR CAST(p.weight_class AS text) ILIKE $${salesIdx} OR bi.status ILIKE $${salesIdx})`;
    salesParams.push(`%${productFilter}%`);
    salesIdx += 1;
  }

  let branchClause = "";
  if (branchId) {
    branchClause = `AND sr.branch_id = $${salesIdx++}`;
    salesParams.push(branchId);
  }

  let salesPaymentClause = "";
  if (paymentType === "fully_paid") {
    salesPaymentClause = `AND COALESCE(ch.payment_option, 'Fully Paid') = 'Fully Paid'`;
  } else if (paymentType === "credit") {
    salesPaymentClause = `AND ch.payment_option = 'Credit'`;
  } else if (paymentType === "credit_payment") {
    salesPaymentClause = `AND FALSE`;
  }

  const salesBaseWhere = `
     WHERE sr.status IN ${statusFilter}
      AND ($1 = '' OR c.name ILIKE $2 OR c.location ILIKE $2 OR c.phone_number ILIKE $2
            OR p.brand ILIKE $2 OR CAST(p.weight_class AS text) ILIKE $2 OR bi.status ILIKE $2)
       ${salesDate.clause}
       ${salesCustomerClause}
       ${salesProductClause}
       ${branchClause}
       ${salesPaymentClause}`;

  const paymentParams = [search, `%${search}%`];
  let paymentIdx = 3;
  const paymentDate = buildDateClause({
    dateColumn: "ch.date_paid",
    params: paymentParams,
    index: paymentIdx,
  });
  paymentIdx = paymentDate.nextIdx;

  let paymentCustomerClause = "";
  if (customerName) {
    paymentCustomerClause = `AND c.name ILIKE $${paymentIdx++}`;
    paymentParams.push(`%${customerName}%`);
  }

  let paymentProductClause = "";
  if (productFilter) {
    paymentProductClause = `AND (p.brand ILIKE $${paymentIdx} OR CAST(p.weight_class AS text) ILIKE $${paymentIdx} OR bi.status ILIKE $${paymentIdx})`;
    paymentParams.push(`%${productFilter}%`);
    paymentIdx += 1;
  }

  let paymentBranchClause = "";
  if (branchId) {
    paymentBranchClause = `AND sr.branch_id = $${paymentIdx++}`;
    paymentParams.push(branchId);
  }

  let includePaymentRows = paymentType === "all" || paymentType === "credit_payment";
  const paymentBaseWhere = `
     WHERE sr.status IN ${statusFilter}
       AND ($1 = '' OR c.name ILIKE $2 OR c.location ILIKE $2 OR c.phone_number ILIKE $2
            OR p.brand ILIKE $2 OR CAST(p.weight_class AS text) ILIKE $2 OR bi.status ILIKE $2
            OR ch.payment_option ILIKE $2 OR CAST(ch.balance_paid AS text) ILIKE $2)
       ${paymentDate.clause}
       ${paymentCustomerClause}
       ${paymentProductClause}
       ${paymentBranchClause}`;

  const salesCountResult = await query(
    `SELECT COUNT(*)::int AS total
     FROM sales_records sr
     JOIN customers c ON c.customer_id = sr.customer_id AND c.branch_id = sr.branch_id
     JOIN lpg_products p ON p.product_id = sr.product_id
     JOIN branch_inventory bi ON bi.branch_id = sr.branch_id AND bi.product_id = p.product_id
     LEFT JOIN (
      SELECT
        sales_id,
        CASE
          WHEN MAX(CASE WHEN payment_option = 'Credit' THEN 1 ELSE 0 END) = 1
            THEN 'Credit'
          ELSE 'Fully Paid'
        END AS payment_option
      FROM credit_history
      GROUP BY sales_id
     ) ch ON ch.sales_id = sr.sale_id
     ${salesBaseWhere}`,
    salesParams,
  );

  const paymentCountResult = includePaymentRows
    ? await query(
        `SELECT COUNT(*)::int AS total
         FROM credit_history ch
         JOIN sales_records sr ON sr.sale_id = ch.sales_id
         JOIN customers c ON c.customer_id = sr.customer_id AND c.branch_id = sr.branch_id
         JOIN lpg_products p ON p.product_id = sr.product_id
         JOIN branch_inventory bi ON bi.branch_id = sr.branch_id AND bi.product_id = p.product_id
         ${paymentBaseWhere}
         AND ch.payment_option = 'Credit'
         AND COALESCE(ch.balance_paid, 0) > 0`,
        paymentParams,
      )
    : { rows: [{ total: 0 }] };

  const salesDataResult = await query(
    `SELECT
      sr.sale_id,
      sr.customer_id,
      sr.product_id,
      sr.status,
      sr.sale_quantity,
      sr.price_type,
      sr.unit_price,
      sr.total_amount,
      sr.lpg_tank_variant,
      sr.is_purchased_tank,
      sr.empty_tank_product_id,
      sr.date_created,
      sr.date_updated,
      c.name AS customer_name,
      c.location,
      c.phone_number,
      ct.name AS customer_type_name,
      b.name AS branch_name,
      p.brand,
      p.weight_class,
      bi.status AS product_status,
      ch.payment_option,
      COALESCE(initial_credit.balance_paid, 0)::numeric AS initial_credit_balance_paid,
      GREATEST(sr.total_amount - COALESCE(pay.total_paid, 0), 0)::numeric AS remaining_balance,
      sr.date_created AS log_date,
      'sale' AS entry_type
    FROM sales_records sr
    JOIN customers c ON c.customer_id = sr.customer_id AND c.branch_id = sr.branch_id
    LEFT JOIN customer_type ct ON ct.customer_type_id = c.customer_type_id
    LEFT JOIN branches b ON b.branch_id = sr.branch_id
    JOIN lpg_products p ON p.product_id = sr.product_id
    JOIN branch_inventory bi ON bi.branch_id = sr.branch_id AND bi.product_id = p.product_id
    LEFT JOIN (
      SELECT
        sales_id,
        CASE
          WHEN MAX(CASE WHEN payment_option = 'Credit' THEN 1 ELSE 0 END) = 1
            THEN 'Credit'
          ELSE 'Fully Paid'
        END AS payment_option
      FROM credit_history
      GROUP BY sales_id
    ) ch ON ch.sales_id = sr.sale_id
    LEFT JOIN (
      SELECT sales_id, SUM(balance_paid)::numeric AS total_paid
      FROM credit_history
      GROUP BY sales_id
    ) pay ON pay.sales_id = sr.sale_id
    LEFT JOIN (
      SELECT sales_id, balance_paid
      FROM (
        SELECT
          sales_id,
          balance_paid,
          ROW_NUMBER() OVER (PARTITION BY sales_id ORDER BY credit_id ASC) AS row_num,
          COUNT(*) OVER (PARTITION BY sales_id) AS credit_count
        FROM credit_history
        WHERE payment_option = 'Credit'
      ) ranked_credit
      WHERE row_num = 1
        AND credit_count = 1
    ) initial_credit ON initial_credit.sales_id = sr.sale_id
    ${salesBaseWhere}
    ORDER BY sr.date_created DESC`,
    salesParams,
  );

  const paymentDataResult = includePaymentRows
    ? await query(
        `SELECT
          ch.credit_id,
          ch.sales_id AS sale_id,
          ch.payment_option,
          ch.balance_paid,
          ch.date_paid,
          sr.customer_id,
          sr.product_id,
          sr.status,
          sr.sale_quantity,
          sr.price_type,
          sr.unit_price,
          sr.total_amount,
          sr.lpg_tank_variant,
          sr.is_purchased_tank,
          sr.empty_tank_product_id,
          sr.date_created,
          sr.date_updated,
          c.name AS customer_name,
          c.location,
          c.phone_number,
          b.name AS branch_name,
          p.brand,
          p.weight_class,
          bi.status AS product_status,
          ch.date_paid AS log_date,
          'payment' AS entry_type
        FROM credit_history ch
        JOIN sales_records sr ON sr.sale_id = ch.sales_id
        JOIN customers c ON c.customer_id = sr.customer_id AND c.branch_id = sr.branch_id
        LEFT JOIN branches b ON b.branch_id = sr.branch_id
        JOIN lpg_products p ON p.product_id = sr.product_id
        JOIN branch_inventory bi ON bi.branch_id = sr.branch_id AND bi.product_id = p.product_id
        ${paymentBaseWhere}
        AND ch.payment_option = 'Credit'
        AND COALESCE(ch.balance_paid, 0) > 0
        ORDER BY ch.date_paid DESC`,
        paymentParams,
      )
    : { rows: [] };

  const customerTypeBySaleId = new Map(
    salesDataResult.rows.map((row) => [row.sale_id, row.customer_type_name || null]),
  );

  const paymentMap = new Map();

  paymentDataResult.rows.forEach((row) => {
    paymentMap.set(row.sale_id, row);
  });

  const combinedRows = [...salesDataResult.rows, ...paymentDataResult.rows]
  
    .map((row) => ({
      ...row,
      customer_type_name: row.customer_type_name || customerTypeBySaleId.get(row.sale_id) || null,
      sale_quantity: row.sale_quantity ? Number(row.sale_quantity) : null,
      unit_price: Number(row.unit_price),
      total_amount: Number(row.total_amount),
      balance_paid: row.entry_type === 'payment'
        ? Number(row.balance_paid || 0)
        : getSalesLogBalancePaid({
            paymentOption: row.payment_option,
            initialCreditBalancePaid: row.initial_credit_balance_paid,
            fallbackBalancePaid: row.balance_paid,
          }),
      weight_class: Number(row.weight_class),
      log_date: row.log_date || row.date_created || row.date_paid,
    }))
    .sort((left, right) => {
      const leftDate = new Date(left.log_date || 0).getTime();
      const rightDate = new Date(right.log_date || 0).getTime();
      if (rightDate !== leftDate) return rightDate - leftDate;
      return String(left.sale_id).localeCompare(String(right.sale_id));
    });
  const pagedRows = combinedRows.slice(offset, offset + limit);

  return {
    data: pagedRows,
    pagination: {
      page,
      limit,
      total: salesCountResult.rows[0].total + paymentCountResult.rows[0].total,
      totalPages: Math.ceil((salesCountResult.rows[0].total + paymentCountResult.rows[0].total) / limit) || 1,
    },
  };
}

export async function getSaleById(saleId) {
  const result = await query(
    `SELECT sr.*, c.name AS customer_name, c.location, c.phone_number,
            p.brand, p.weight_class, bi.status AS product_status,
            empty_p.product_id AS empty_tank_product_id,
            empty_p.brand AS empty_tank_brand,
            empty_p.weight_class AS empty_tank_weight_class
     FROM sales_records sr
     JOIN customers c ON c.customer_id = sr.customer_id AND c.branch_id = sr.branch_id
     JOIN lpg_products p ON p.product_id = sr.product_id
     JOIN branch_inventory bi ON bi.branch_id = sr.branch_id AND bi.product_id = sr.product_id
     LEFT JOIN lpg_products empty_p ON empty_p.product_id = sr.empty_tank_product_id
     LEFT JOIN branch_inventory empty_bi ON empty_bi.branch_id = sr.branch_id AND empty_bi.product_id = empty_p.product_id
     WHERE sr.sale_id = $1`,
    [saleId],
  );
  return result.rows[0] || null;
}

// Applies the inventory effect of a sale for the given product/quantity and
// returns the lpg_tank_variant that should be stored on the sales record.
//
// - Filled Tank products are sold as an exchange: the customer must trade
//   in an empty cylinder (lpgTankVariant), which is swapped into stock.
// - Empty Cylinder products are sold directly (e.g. a brand-new/standalone
//   cylinder) with no trade-in swap, so lpgTankVariant does not apply and
//   the resolved variant is null.
async function applySaleStockEffect(
  {
    productId,
    quantity,
    lpgTankVariant,
    purchaseTank = false,
    emptyTankProductId = null,
    branchId = null,
  },
  client,
) {
  const product = await productService.getProductById(productId, client, branchId);
  if (!product) {
    throw new AppError("Selected product is not stocked in this sale's branch", 400);
  }

  if (product.status === "Filled Tank") {
    // Non-tradeable canisters have no trade-in: only the filled stock is
    // deducted and no lpg_tank_variant is stored, so a reversal simply
    // restores the filled stock.
    if (product.is_tradeable === false) {
      if (quantity > product.stock_quantity) {
        throw new AppError(
          `Insufficient stock. Available: ${product.stock_quantity}, requested: ${quantity}`,
          400,
        );
      }
      await productService.adjustStock(productId, -quantity, client, branchId);
      return null;
    }

    if (purchaseTank) {
      if (quantity > product.stock_quantity) {
        throw new AppError(
          `Insufficient stock. Available: ${product.stock_quantity}, requested: ${quantity}`,
          400,
        );
      }
      await productService.adjustStock(productId, -quantity, client, branchId);

      // The empty tank on a Purchase Tank sale is only a pricing reference:
      // its stock is neither checked nor deducted, only the filled tank is.
      if (emptyTankProductId) {
        const emptyTank = await productService.getProductById(emptyTankProductId, client, branchId);
        if (!emptyTank) {
          throw new AppError("Selected empty tank is unavailable", 400);
        }
      }
      return null;
    }

    if (!lpgTankVariant) {
      throw new AppError("Customer LPG tank brand is required", 400);
    }

    const resolvedVariant = await ensureBrand(lpgTankVariant);
    await productService.executeTankSwap(
      { filledProductId: productId, emptyBrand: resolvedVariant, quantity, branchId },
      client,
    );
    return resolvedVariant;
  }

  if (product.status === "Empty Cylinder") {
    if (quantity > product.stock_quantity) {
      throw new AppError(
        `Insufficient stock. Available: ${product.stock_quantity}, requested: ${quantity}`,
        400,
      );
    }
    await productService.adjustStock(productId, -quantity, client, branchId);
    return null;
  }

  throw new AppError("Selected product has an invalid status", 400);
}

// Reverses whatever inventory effect a previously-saved sale had, using the
// same rule deleteSale already relied on: a swap sale restores via
// reverseTankSwap, a direct sale simply restores the deducted stock.
async function reverseSaleStockEffect(existingSale, client) {
  // Purchase Tank sales never deduct empty tank stock (pricing reference
  // only), so there is no empty tank stock to restore here.
  if (existingSale.lpg_tank_variant) {
    await productService.reverseTankSwap(
      {
        filledProductId: existingSale.product_id,
        emptyBrand: existingSale.lpg_tank_variant,
        quantity: existingSale.sale_quantity,
        branchId: existingSale.branch_id,
      },
      client,
    );
  } else {
    await productService.adjustStock(
      existingSale.product_id,
      existingSale.sale_quantity,
      client,
      existingSale.branch_id,
    );
  }
}

export async function createSale(payload) {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");

    const isPurchasedTank =
      payload.is_purchased_tank ?? payload.purchaseTank ?? false;

    let customer;
    let effectiveBranchId;

    if (payload.customerId) {
      customer = await customerService.getCustomerById(payload.customerId, client, payload.branchId);
      if (!customer) {
        throw new AppError("Selected customer not found in your branch", 404);
      }
      effectiveBranchId = customer.branch_id;
    } else {
      if (!payload.branchId) {
        throw new AppError("Select a specific branch before recording a walk-in sale", 400);
      }
      effectiveBranchId = payload.branchId;
      const hasWalkInDetails = [
        payload.customerName,
        payload.phoneNumber,
        payload.customerTypeId,
        payload.location,
        payload.provinceCode,
      ].some((value) => value != null && String(value).trim() !== '');

      if (payload.walkIn && !hasWalkInDetails) {
        // Walk-in with no details: reuse the branch's shared walk-in record.
        customer = await customerService.getOrCreateWalkInCustomer(effectiveBranchId, client);
      } else {
        // Walk-in customers may leave any field blank, including the type.
        customer = await customerService.createCustomer(
          {
            name: payload.walkIn
              ? (payload.customerName?.trim() || customerService.WALK_IN_CUSTOMER_NAME)
              : payload.customerName,
            location: payload.location,
            phoneNumber: payload.phoneNumber,
            provinceCode: payload.provinceCode,
            municipalityCode: payload.municipalityCode,
            barangayCode: payload.barangayCode,
            streetAddress: payload.streetAddress,
            customerTypeId: payload.customerTypeId,
            branchId: effectiveBranchId,
          },
          client,
          { requireCustomerType: !payload.walkIn },
        );
      }
    }

    const submittedLocation = payload.location?.trim();
    const existingLocation = customer.location || "";
    const locationCodesSent = [payload.provinceCode, payload.municipalityCode, payload.barangayCode]
      .filter((code) => code != null && String(code).trim() !== '').length;

    if (payload.customerId && locationCodesSent > 0) {
      await customerService.updateCustomer(
        customer.customer_id,
        {
          name: customer.name,
          location: payload.location,
          phoneNumber: customer.phone_number,
          provinceCode: payload.provinceCode,
          municipalityCode: payload.municipalityCode,
          barangayCode: payload.barangayCode,
        },
        payload.branchId || effectiveBranchId,
        client,
      );
    } else if (
      payload.customerId &&
      submittedLocation !== existingLocation
    ) {
      await customerService.updateCustomerLocation(
        customer.customer_id,
        submittedLocation,
        client,
      );
    }

    const totalAmount = Number(
      (payload.quantity * payload.unitPrice).toFixed(2),
    );
    const paymentMethod = payload.paymentMethod || "Fully Paid";

    const lpgTankVariant = await applySaleStockEffect(
      {
        productId: payload.productId,
        quantity: payload.quantity,
        lpgTankVariant: payload.lpgTankVariant,
        purchaseTank: isPurchasedTank,
        emptyTankProductId: payload.emptyTankProductId || null,
        branchId: effectiveBranchId,
      },
      client,
    );

    const saleResult = await client.query(
      `INSERT INTO sales_records
        (customer_id, product_id, branch_id, status, sale_quantity, price_type, unit_price, total_amount, lpg_tank_variant, is_purchased_tank, empty_tank_product_id)
       VALUES ($1, $2, $10, 'Active', $3, $4, $5, $6, $7, $8, $9)
       RETURNING *`,
      [
        customer.customer_id,
        payload.productId,
        payload.quantity,
        payload.priceType,
        payload.unitPrice,
        totalAmount,
        lpgTankVariant,
        isPurchasedTank,
        payload.emptyTankProductId || null,
        effectiveBranchId,
      ],
    );

    const saleId = saleResult.rows[0].sale_id;

    await creditService.createInitialCreditRecord(
      {
        saleId,
        paymentMethod,
        totalAmount,
        initialPayment: payload.initialPayment,
        branchId: effectiveBranchId,
      },
      client,
    );

    await client.query("COMMIT");
    return getSaleById(saleId);
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
}

// branchId: when set (staff), the sale must belong to that branch. Null means
// administrator access with no branch restriction.
export async function updateSale(saleId, payload, branchId = null) {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");

    const isPurchasedTank =
      payload.is_purchased_tank ?? payload.purchaseTank ?? false;

    const existing = await getSaleById(saleId);
    // Report another branch's sale as not found rather than revealing it.
    if (!existing || (branchId && String(existing.branch_id) !== String(branchId))) {
      throw new AppError("Sale not found", 404);
    }
    if (["Archived", "Dropped"].includes(existing.status)) {
      throw new AppError("Cannot modify deleted sale", 400);
    }

    await customerService.updateCustomer(
      existing.customer_id,
      {
        name: payload.customerName,
        location: payload.location,
        phoneNumber: payload.phoneNumber,
        provinceCode: payload.provinceCode,
        municipalityCode: payload.municipalityCode,
        barangayCode: payload.barangayCode,
        streetAddress: payload.streetAddress,
      },
      existing.branch_id,
      client,
    );

    const stockEffectChanged =
      payload.productId !== existing.product_id ||
      payload.quantity !== existing.sale_quantity ||
      (payload.lpgTankVariant || null) !== (existing.lpg_tank_variant || null) ||
      Boolean(isPurchasedTank) !== Boolean(existing.is_purchased_tank) ||
      (payload.emptyTankProductId || null) !== (existing.empty_tank_product_id || null);

    let lpgTankVariant = existing.lpg_tank_variant;

    if (stockEffectChanged) {
      await reverseSaleStockEffect(existing, client);
      lpgTankVariant = await applySaleStockEffect(
        {
          productId: payload.productId,
          quantity: payload.quantity,
          lpgTankVariant: payload.lpgTankVariant,
          purchaseTank: isPurchasedTank,
          emptyTankProductId: payload.emptyTankProductId || null,
          // Re-apply stock against the sale's own branch inventory.
          branchId: existing.branch_id,
        },
        client,
      );
    }

    const totalAmount = Number(
      (payload.quantity * payload.unitPrice).toFixed(2),
    );

    await client.query(
      `UPDATE sales_records
       SET product_id = $2,
           sale_quantity = $3,
           price_type = $4,
           unit_price = $5,
           total_amount = $6,
           lpg_tank_variant = $7,
           is_purchased_tank = $8,
           empty_tank_product_id = $9,
           date_updated = NOW()
       WHERE sale_id = $1`,
      [
        saleId,
        payload.productId,
        payload.quantity,
        payload.priceType,
        payload.unitPrice,
        totalAmount,
        lpgTankVariant,
        isPurchasedTank,
        isPurchasedTank ? (payload.emptyTankProductId || null) : null,
      ],
    );

    await client.query("COMMIT");
    return getSaleById(saleId);
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
}

export async function deleteSale(saleId) {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");

    const existing = await getSaleById(saleId);
    if (!existing) throw new AppError("Sale not found", 404);

    await reverseSaleStockEffect(existing, client);

    await creditService.deleteCreditHistoryForSale(saleId, client);
    await client.query(`DELETE FROM sales_records WHERE sale_id = $1`, [
      saleId,
    ]);

    await client.query("COMMIT");
    return { saleId, deleted: true };
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
}

export async function getDashboardSalesMetrics(branchId = null) {
  const result = await query(
    `SELECT
       COALESCE(SUM(sr.sale_quantity), 0)::int AS total_items_sold,
       COALESCE(SUM(pay.total_paid), 0)::numeric AS total_revenue
     FROM sales_records sr
     LEFT JOIN (
       SELECT sales_id, SUM(balance_paid)::numeric AS total_paid
       FROM credit_history
       GROUP BY sales_id
     ) pay ON pay.sales_id = sr.sale_id
     WHERE sr.status IN ('Active', 'Finished')
     ${branchId ? `AND sr.branch_id = $1` : ''}`,
    branchId ? [branchId] : [],
  );
  return result.rows[0];
}

// LPG units sold for the Dashboard summary cards, using the same date filter
// and branch scope as the Sales Report.
export async function getItemsSoldTotal({
  quickFilter = "month",
  startDate,
  endDate,
  branchId = null,
} = {}) {
  const { where, params } = buildReportDateFilter(quickFilter, startDate, endDate, "sr.date_created");
  const queryParams = [...params];
  let branchClause = '';
  if (branchId) {
    queryParams.push(branchId);
    branchClause = `AND sr.branch_id = $${queryParams.length}`;
  }
  const result = await query(
    `SELECT COALESCE(SUM(sr.sale_quantity), 0)::int AS total_items_sold
     FROM sales_records sr
     WHERE sr.status IN ('Active', 'Finished')
     ${where}
     ${branchClause}`,
    queryParams,
  );
  return Number(result.rows[0]?.total_items_sold || 0);
}

// Brand-level sold-units distribution. Accepts the same quickFilter/date
// range as getSalesReport so it responds to the report's active filter
// instead of always reflecting all-time totals.
export async function getBrandSalesMetrics({
  quickFilter = "month",
  startDate,
  endDate,
  branchId = null,
} = {}) {
  const { where, params } = buildReportDateFilter(
    quickFilter,
    startDate,
    endDate,
    "sr.date_created",
  );
  const queryParams = [...params];
  const branchClause = branchId ? `AND sr.branch_id = $${queryParams.length + 1}` : '';
  if (branchId) queryParams.push(branchId);
  const result = await query(
    `SELECT
       p.brand,
       COALESCE(SUM(sr.sale_quantity), 0)::int AS total_items_sold
     FROM sales_records sr
     JOIN lpg_products p ON p.product_id = sr.product_id
     JOIN branch_inventory bi ON bi.branch_id = sr.branch_id AND bi.product_id = p.product_id
     WHERE sr.status IN ('Active', 'Finished')
     ${where}
     ${branchClause}
     GROUP BY p.brand
     ORDER BY total_items_sold DESC`,
    queryParams,
  );

  const rows = result.rows;
  const grandTotal = rows.reduce((sum, r) => sum + r.total_items_sold, 0) || 1;

  return rows.map((row) => ({
    brand: row.brand,
    total_items_sold: row.total_items_sold,
    percentage: Number(((row.total_items_sold / grandTotal) * 100).toFixed(1)),
  }));
}

export async function getSalesLogPdfRows(period, startDate, endDate, branchId = null) {
  const saleFilter = buildExportDateFilter(period, startDate, endDate, 'sr.date_created');
  const paymentFilter = buildExportDateFilter(period, startDate, endDate, 'ch.date_paid');

  const saleParams = [...saleFilter.params];
  const paymentParams = [...paymentFilter.params];
  let saleBranchWhere = '';
  let paymentBranchWhere = '';
  if (branchId) {
    saleBranchWhere = `AND sr.branch_id = $${saleParams.length + 1}`;
    saleParams.push(branchId);
    paymentBranchWhere = `AND sr.branch_id = $${paymentParams.length + 1}`;
    paymentParams.push(branchId);
  }

  const saleSql = `
    SELECT
      sr.sale_id,
      c.customer_id AS customer_id,
      sr.date_created,
      NULL::timestamp AS date_paid,
      sr.status,
      sr.sale_quantity,
      sr.price_type,
      sr.unit_price,
      sr.total_amount,
      sr.lpg_tank_variant,
      c.name AS customer_name,
      c.location,
      c.phone_number,
      p.brand,
      p.weight_class,
      bi.status AS product_status,
      COALESCE(sale_payment.payment_option, 'Fully Paid') AS payment_option,
      NULL::numeric AS balance_paid,
      'sale' AS entry_type,
      ${sqlManilaDate('sr.date_created')} AS log_date
    FROM sales_records sr
    JOIN customers c ON c.customer_id = sr.customer_id AND c.branch_id = sr.branch_id
    JOIN lpg_products p ON p.product_id = sr.product_id
    JOIN branch_inventory bi ON bi.branch_id = sr.branch_id AND bi.product_id = p.product_id
    LEFT JOIN (
      SELECT sales_id,
        CASE
          WHEN MAX(CASE WHEN payment_option = 'Credit' THEN 1 ELSE 0 END) = 1 THEN 'Credit'
          ELSE 'Fully Paid'
        END AS payment_option
      FROM credit_history
      GROUP BY sales_id
    ) sale_payment ON sale_payment.sales_id = sr.sale_id
    WHERE sr.status IN ('Active', 'Finished', 'Dropped', 'Archived')
      ${saleFilter.where}
      ${saleBranchWhere}
  `;

  const shiftedPayment = shiftFilterPlaceholders(paymentFilter.where, paymentFilter.params, saleParams.length);
  let shiftedPaymentBranchWhere = '';
  if (branchId) {
    shiftedPaymentBranchWhere = `AND sr.branch_id = $${saleParams.length + paymentParams.length}`;
  }
  // Payment placeholders continue after the sale params: date filter, then branch.
  const paymentBaseWhere = `WHERE sr.status IN ('Active', 'Finished', 'Dropped', 'Archived')
      ${shiftedPayment.whereClause}
      ${shiftedPaymentBranchWhere}`;

  const paymentSql = `
    SELECT
      sr.sale_id,
      c.customer_id AS customer_id,
      sr.date_created,
      ch.date_paid,
      sr.status,
      sr.sale_quantity,
      sr.price_type,
      sr.unit_price,
      sr.total_amount,
      sr.lpg_tank_variant,
      c.name AS customer_name,
      c.location,
      c.phone_number,
      p.brand,
      p.weight_class,
      bi.status AS product_status,
      'Credit Payment' AS payment_option,
      ch.balance_paid,
      'payment' AS entry_type,
      ${sqlManilaDate('ch.date_paid')} AS log_date
    FROM credit_history ch
    JOIN sales_records sr ON sr.sale_id = ch.sales_id
    JOIN customers c ON c.customer_id = sr.customer_id AND c.branch_id = sr.branch_id
    LEFT JOIN branches b ON b.branch_id = sr.branch_id
    JOIN lpg_products p ON p.product_id = sr.product_id
    JOIN branch_inventory bi ON bi.branch_id = sr.branch_id AND bi.product_id = p.product_id
    ${paymentBaseWhere}
    AND ch.payment_option = 'Credit'
    AND COALESCE(ch.balance_paid, 0) > 0
  `;

  const result = await query(
    `${saleSql}
     UNION ALL
     ${paymentSql}
     ORDER BY log_date DESC`,
    [...saleParams, ...paymentParams],
  );

  return result.rows;
}

function normalizeExportPeriod(period) {
  if (period === "today") return "current_day";
  return period;
}

export async function getSalesReportAnalytics(period, startDate, endDate, branchId = null) {
  const exportPeriod = normalizeExportPeriod(period);
  const saleFilter = buildDateFilter(
    exportPeriod,
    startDate,
    endDate,
    "sr.date_created",
  );

  const paymentFilter = buildDateFilter(
    exportPeriod,
    startDate,
    endDate,
    "ch.date_paid",
  );
  const saleWhere = saleFilter.where;
  const saleParams = [...saleFilter.params];
  const paymentWhere = paymentFilter.where;
  const paymentParams = [...paymentFilter.params];
  let saleBranchWhere = '';
  let paymentBranchWhere = '';
  if (branchId) {
    saleBranchWhere = `AND sr.branch_id = $${saleParams.length + 1}`;
    saleParams.push(branchId);
    paymentBranchWhere = `AND sr.branch_id = $${paymentParams.length + 1}`;
    paymentParams.push(branchId);
  }
  const paymentWhereForSummary = paymentWhere;
  const summaryParams = [...paymentParams];

  const saleBaseFrom = `
    FROM sales_records sr
    JOIN lpg_products p ON p.product_id = sr.product_id
    JOIN branch_inventory bi ON bi.branch_id = sr.branch_id AND bi.product_id = p.product_id
    LEFT JOIN lpg_products empty_p ON empty_p.product_id = sr.empty_tank_product_id
    LEFT JOIN branch_inventory empty_bi ON empty_bi.branch_id = sr.branch_id AND empty_bi.product_id = empty_p.product_id
    LEFT JOIN (
      SELECT sales_id
      FROM credit_history
      WHERE payment_option = 'Credit'
      GROUP BY sales_id
    ) credit_sales ON credit_sales.sales_id = sr.sale_id
    LEFT JOIN (
      SELECT sales_id, SUM(balance_paid)::numeric AS total_paid
      FROM credit_history
      GROUP BY sales_id
    ) pay ON pay.sales_id = sr.sale_id
    WHERE sr.status IN ('Active', 'Finished')
    ${saleWhere}
    ${saleBranchWhere}`;

  const paymentBaseFrom = `
    FROM credit_history ch
    JOIN sales_records sr ON sr.sale_id = ch.sales_id
    JOIN customers c ON c.customer_id = sr.customer_id AND c.branch_id = sr.branch_id
    LEFT JOIN branches b ON b.branch_id = sr.branch_id
    JOIN lpg_products p ON p.product_id = sr.product_id
    JOIN branch_inventory bi ON bi.branch_id = sr.branch_id AND bi.product_id = p.product_id
    WHERE sr.status IN ('Active', 'Finished')
    ${paymentWhere}
    ${paymentBranchWhere}`;

  const totalExpenses = await expenseService.getTotalExpensesForExport(
    exportPeriod,
    startDate,
    endDate,
    branchId,
  );
  const {
    reportSummary,
    summaryRow,
    totalOrders,
    totalVolumeKg,
    totalFullyPaidSales,
    totalFullyPaidCostOfGoodsSold,
    costOfGoodsSold,
    totalCreditBalance,
    actualCreditSalesRevenue,
    grossIncome,
  } = await computeSalesSummaryBundle({
    saleBaseFrom,
    saleWhere,
    saleParams,
    saleBranchWhere,
    paymentWhereForSummary,
    paymentBranchWhere,
    summaryParams,
    totalExpenses,
  });
  const totalRevenue = grossIncome;

  const dailyPaymentsResult = await query(
    `SELECT
       ${sqlManilaDate("ch.date_paid")} AS date,
       COUNT(*)::int AS orders,
       COALESCE(SUM(ch.balance_paid), 0)::numeric AS gross_income
     ${paymentBaseFrom}
     GROUP BY ${sqlManilaDate("ch.date_paid")}
     ORDER BY ${sqlManilaDate("ch.date_paid")} ASC`,
    paymentParams,
  );

  const cogsByDate = await query(
    `SELECT
       ${sqlManilaDate("sr.date_created")} AS date,
       COALESCE(SUM(CASE
         WHEN sr.is_purchased_tank THEN ((bi.initial_price + COALESCE(empty_bi.initial_price, 0)) * sr.sale_quantity)
         ELSE bi.initial_price * sr.sale_quantity
       END), 0)::numeric AS cogs,
       COALESCE(SUM(p.weight_class * sr.sale_quantity), 0)::numeric AS volume_kg
     ${saleBaseFrom}
     GROUP BY ${sqlManilaDate("sr.date_created")}
     ORDER BY ${sqlManilaDate("sr.date_created")} ASC`,
    saleParams,
  );

  const expenseByDate = await expenseService.getDailyExpenseTotalsForExport(
    exportPeriod,
    startDate,
    endDate,
    branchId,
  );
  const expenseMap = new Map(
    expenseByDate.map((row) => [String(row.date), row.totalExpenses]),
  );

  const paymentMap = new Map(
    dailyPaymentsResult.rows.map((row) => [String(row.date), row]),
  );
  const cogsMap = new Map(
    cogsByDate.rows.map((row) => [String(row.date), row]),
  );

  const allDates = new Set([
    ...dailyPaymentsResult.rows.map((row) => String(row.date)),
    ...cogsByDate.rows.map((row) => String(row.date)),
    ...expenseByDate.map((row) => String(row.date)),
  ]);

  const dailyMetrics = Array.from(allDates)
    .sort((a, b) => new Date(a) - new Date(b))
    .map((date) => {
      const payment = paymentMap.get(date) || { orders: 0, gross_income: 0 };
      const cogs = cogsMap.get(date) || { cogs: 0, volume_kg: 0 };
      const dayExpenses = expenseMap.get(date) || 0;
      const dayGross = Number(payment.gross_income);
      const dayCogs = Number(cogs.cogs);
      return {
        date,
        orders: payment.orders,
        grossIncome: dayGross,
        volumeKg: Number(cogs.volume_kg),
        totalExpenses: dayExpenses,
        netIncome: Number((dayGross - dayCogs - dayExpenses).toFixed(2)),
      };
    });

  expenseByDate.forEach(({ date, totalExpenses: dayExpenses }) => {
    const key = String(date);
    if (!dailyMetrics.find((d) => String(d.date) === key)) {
      dailyMetrics.push({
        date,
        orders: 0,
        grossIncome: 0,
        volumeKg: 0,
        totalExpenses: dayExpenses,
        netIncome: Number((-dayExpenses).toFixed(2)),
      });
    }
  });

  dailyMetrics.sort((a, b) => new Date(a.date) - new Date(b.date));

  const productMixResult = await query(
    `SELECT
       p.weight_class,
       COALESCE(SUM(sr.sale_quantity), 0)::int AS units_sold
     ${saleBaseFrom}
     GROUP BY p.weight_class
     ORDER BY p.weight_class ASC`,
    saleParams,
  );

  const productMixMap = new Map(
    productMixResult.rows.map((row) => [Number(row.weight_class), Number(row.units_sold)]),
  );
  const productMix = [...WEIGHT_CLASSES, CANISTER_WEIGHT_CLASS].map((weightClass) => ({
    weightClass: Number(weightClass),
    unitsSold: productMixMap.get(Number(weightClass)) || 0,
  }));
  const totalUnitsSold = productMix.reduce((sum, item) => sum + item.unitsSold, 0);

  const brandResult = await query(
    `SELECT
       p.brand,
       COALESCE(SUM(sr.sale_quantity), 0)::int AS units_sold
     ${saleBaseFrom}
     GROUP BY p.brand
     ORDER BY units_sold DESC`,
    saleParams,
  );

  const customerTypeResult = await query(
    `SELECT
       CASE WHEN sr.price_type = 'Wholesale' THEN 'Retail Price' ELSE 'Consumer Price' END AS customer_type,
       COUNT(*)::int AS order_count
     ${saleBaseFrom}
     GROUP BY 1`,
    saleParams,
  );

  return {
    summary: reportSummary,
    dailyMetrics,
    productMix,
    totalUnitsSold,
    productsByBrand: brandResult.rows.map((row) => ({
      brand: row.brand,
      unitsSold: row.units_sold,
    })),
    customerType: customerTypeResult.rows.map((row) => ({
      label: row.customer_type,
      orders: row.order_count,
    })),
  };
}

export async function getSalesReport({
  quickFilter = "month",
  startDate,
  endDate,
  branchId = null,
} = {}) {
  const saleFilter = buildReportDateFilter(quickFilter, startDate, endDate, "sr.date_created");
  const saleWhere = saleFilter.where;
  const saleParams = [...saleFilter.params];
  let saleBranchWhere = '';
  if (branchId) {
    saleBranchWhere = `AND sr.branch_id = $${saleParams.length + 1}`;
    saleParams.push(branchId);
  }

  // Joins and conditions are kept apart so segment queries can add the
  // customer joins while keeping the exact same row set as the summary.
  const saleJoins = `
    JOIN lpg_products p ON p.product_id = sr.product_id
    JOIN branch_inventory bi ON bi.branch_id = sr.branch_id AND bi.product_id = p.product_id
    LEFT JOIN lpg_products empty_p ON empty_p.product_id = sr.empty_tank_product_id
    LEFT JOIN branch_inventory empty_bi ON empty_bi.branch_id = sr.branch_id AND empty_bi.product_id = empty_p.product_id
    LEFT JOIN (
      SELECT sales_id FROM credit_history WHERE payment_option = 'Credit' GROUP BY sales_id
    ) credit_sales ON credit_sales.sales_id = sr.sale_id
    LEFT JOIN (
      SELECT sales_id, SUM(balance_paid)::numeric AS total_paid FROM credit_history GROUP BY sales_id
    ) pay ON pay.sales_id = sr.sale_id`;
  const saleConditions = `
    WHERE sr.status IN ('Active', 'Finished')
    ${saleWhere}
    ${saleBranchWhere}`;
  const saleBaseFrom = `
    FROM sales_records sr
    ${saleJoins}
    ${saleConditions}`;

  const totalExpenses = await expenseService.getTotalExpenses({ quickFilter, startDate, endDate, branchId });
  const summary = await computeSalesSummaryBundle({
    saleBaseFrom,
    saleWhere,
    saleParams,
    saleBranchWhere,
    paymentWhereForSummary: saleFilter.where.replaceAll('sr.date_created', 'ch.date_paid'),
    paymentBranchWhere: branchId ? `AND sr.branch_id = $${saleParams.length}` : '',
    summaryParams: saleParams,
    totalExpenses,
  });

  const weightMix = await query(`SELECT p.brand, p.weight_class,
      COALESCE(SUM(sr.sale_quantity), 0)::int AS units_sold,
      COALESCE(SUM(sr.total_amount), 0)::numeric AS revenue
    ${saleBaseFrom}
    GROUP BY p.brand, p.weight_class
    ORDER BY p.brand ASC, p.weight_class ASC`, saleParams);

  const brandMetrics = await getBrandSalesMetrics({ quickFilter, startDate, endDate, branchId });

  // Customer Type comes from the customer_type table linked to the sale's
  // customer (customers.customer_type_id), not from the sale's price type.
  const [customerTypeResult, paymentMethodResult] = await Promise.all([
    query(
      `SELECT COALESCE(ct.name, 'Unassigned') AS label,
              COUNT(*)::int AS orders,
              COALESCE(SUM(sr.total_amount), 0)::numeric AS revenue
       FROM sales_records sr
       ${saleJoins}
       LEFT JOIN customers c ON c.customer_id = sr.customer_id
       LEFT JOIN customer_type ct ON ct.customer_type_id = c.customer_type_id
       ${saleConditions}
       GROUP BY COALESCE(ct.name, 'Unassigned')
       ORDER BY revenue DESC, label ASC`,
      saleParams,
    ),
    query(
      `SELECT CASE WHEN credit_sales.sales_id IS NOT NULL THEN 'Credit' ELSE 'Fully Paid' END AS label,
              COUNT(*)::int AS orders,
              COALESCE(SUM(sr.total_amount), 0)::numeric AS revenue
       ${saleBaseFrom}
       GROUP BY 1
       ORDER BY revenue DESC, label ASC`,
      saleParams,
    ),
  ]);

  const toSegments = (rows) => {
    const grandTotal = rows.reduce((sum, row) => sum + Number(row.revenue || 0), 0);
    return rows.map((row) => ({
      label: row.label,
      orders: row.orders,
      revenue: Number(row.revenue || 0),
      percentage: grandTotal > 0
        ? Number(((Number(row.revenue || 0) / grandTotal) * 100).toFixed(1))
        : 0,
    }));
  };

  const productMix = weightMix.rows.map((row) => ({
    brand: row.brand,
    weightClass: Number(row.weight_class),
    unitsSold: row.units_sold,
    revenue: Number(row.revenue),
  }));

  // Always show a Canister bar on the dashboard, even before any canister
  // has been sold in the selected period.
  if (!productMix.some((item) => item.weightClass === CANISTER_WEIGHT_CLASS)) {
    productMix.push({ brand: null, weightClass: CANISTER_WEIGHT_CLASS, unitsSold: 0, revenue: 0 });
  }

  const mixUnitsTotal = productMix.reduce((sum, item) => sum + Number(item.unitsSold || 0), 0);
  productMix.forEach((item) => {
    item.percentage = mixUnitsTotal > 0
      ? Number(((Number(item.unitsSold || 0) / mixUnitsTotal) * 100).toFixed(1))
      : 0;
  });

  return {
    brandMetrics,
    summary: {
      ...summary.reportSummary,
      // Credit payments received in the period (payment date), as counted in
      // Total Sales Revenue.
      totalPaidCredit: summary.actualCreditSalesRevenue,
    },
    productMix,
    customerType: toSegments(customerTypeResult.rows),
    paymentMethod: toSegments(paymentMethodResult.rows),
  };
}

export async function getDailyMetrics({
  quickFilter = "month",
  startDate,
  endDate,
  branchId = null,
} = {}) {
  // Per-day figures use the same definitions as the Sales Report cards:
  //   grossIncome          = fully paid sales (sale date) + credit payments (payment date)
  //   netIncomeFullyPaid   = fully paid sales - their cost of goods
  //   expectedCreditIncome = credit sales - their cost of goods
  //   netIncome            = netIncomeFullyPaid + expectedCreditIncome - expenses
  // Sales and payments use separate placeholder arrays: [date..., branch].
  const saleFilter = buildReportDateFilter(quickFilter, startDate, endDate, "sr.date_created");
  const saleParams = [...saleFilter.params];
  let saleBranchWhere = '';
  if (branchId) {
    saleParams.push(branchId);
    saleBranchWhere = `AND sr.branch_id = $${saleParams.length}`;
  }

  const paymentFilter = buildReportDateFilter(quickFilter, startDate, endDate, "ch.date_paid");
  const paymentParams = [...paymentFilter.params];
  let paymentBranchWhere = '';
  if (branchId) {
    paymentParams.push(branchId);
    paymentBranchWhere = `AND sr.branch_id = $${paymentParams.length}`;
  }

  const costExpr = `CASE
      WHEN sr.is_purchased_tank THEN ((bi.initial_price + COALESCE(empty_bi.initial_price, 0)) * sr.sale_quantity)
      ELSE bi.initial_price * sr.sale_quantity
    END`;

  const [dailySales, dailyPayments, expenseByDate] = await Promise.all([
    query(`SELECT
        ${sqlManilaDate("sr.date_created")}::text AS date,
        COUNT(*)::int AS orders,
        COALESCE(SUM(CASE WHEN credit_sales.sales_id IS NULL THEN sr.total_amount ELSE 0 END), 0)::numeric AS fully_paid_sales,
        COALESCE(SUM(CASE WHEN credit_sales.sales_id IS NULL THEN ${costExpr} ELSE 0 END), 0)::numeric AS fully_paid_cogs,
        COALESCE(SUM(CASE WHEN credit_sales.sales_id IS NOT NULL THEN sr.total_amount ELSE 0 END), 0)::numeric AS credit_sales,
        COALESCE(SUM(CASE WHEN credit_sales.sales_id IS NOT NULL THEN ${costExpr} ELSE 0 END), 0)::numeric AS credit_cogs
      FROM sales_records sr
      JOIN lpg_products p ON p.product_id = sr.product_id
      JOIN branch_inventory bi ON bi.branch_id = sr.branch_id AND bi.product_id = p.product_id
      LEFT JOIN lpg_products empty_p ON empty_p.product_id = sr.empty_tank_product_id
      LEFT JOIN branch_inventory empty_bi ON empty_bi.branch_id = sr.branch_id AND empty_bi.product_id = empty_p.product_id
      LEFT JOIN (
        SELECT sales_id FROM credit_history WHERE payment_option = 'Credit' GROUP BY sales_id
      ) credit_sales ON credit_sales.sales_id = sr.sale_id
      WHERE sr.status IN ('Active', 'Finished')
        ${saleFilter.where}
        ${saleBranchWhere}
      GROUP BY ${sqlManilaDate("sr.date_created")}`, saleParams),
    query(`SELECT
        ${sqlManilaDate("ch.date_paid")}::text AS date,
        COALESCE(SUM(ch.balance_paid), 0)::numeric AS credit_payments
      FROM credit_history ch
      JOIN sales_records sr ON sr.sale_id = ch.sales_id
      JOIN lpg_products p ON p.product_id = sr.product_id
      JOIN branch_inventory bi ON bi.branch_id = sr.branch_id AND bi.product_id = p.product_id
      WHERE sr.status IN ('Active', 'Finished')
        AND ch.payment_option = 'Credit'
        AND COALESCE(ch.balance_paid, 0) > 0
        ${paymentFilter.where}
        ${paymentBranchWhere}
      GROUP BY ${sqlManilaDate("ch.date_paid")}`, paymentParams),
    expenseService.getDailyExpenseTotals({ quickFilter, startDate, endDate, branchId }),
  ]);

  const toDateKey = (value) => {
    if (value instanceof Date) {
      // pg parses DATE columns as local midnight.
      const month = String(value.getMonth() + 1).padStart(2, '0');
      const day = String(value.getDate()).padStart(2, '0');
      return `${value.getFullYear()}-${month}-${day}`;
    }
    return String(value).slice(0, 10);
  };

  const byDate = new Map();
  const entryFor = (date) => {
    const key = toDateKey(date);
    if (!byDate.has(key)) {
      byDate.set(key, {
        date: key,
        orders: 0,
        fullyPaidSales: 0,
        fullyPaidCogs: 0,
        creditSales: 0,
        creditCogs: 0,
        creditPayments: 0,
        totalExpenses: 0,
      });
    }
    return byDate.get(key);
  };

  dailySales.rows.forEach((row) => {
    const entry = entryFor(row.date);
    entry.orders = row.orders;
    entry.fullyPaidSales = Number(row.fully_paid_sales || 0);
    entry.fullyPaidCogs = Number(row.fully_paid_cogs || 0);
    entry.creditSales = Number(row.credit_sales || 0);
    entry.creditCogs = Number(row.credit_cogs || 0);
  });
  dailyPayments.rows.forEach((row) => {
    entryFor(row.date).creditPayments = Number(row.credit_payments || 0);
  });
  expenseByDate.forEach((row) => {
    entryFor(row.date).totalExpenses = Number(row.totalExpenses || 0);
  });

  return Array.from(byDate.values())
    .sort((a, b) => a.date.localeCompare(b.date))
    .map((day) => {
      const netIncomeFullyPaid = Number((day.fullyPaidSales - day.fullyPaidCogs).toFixed(2));
      const expectedCreditIncome = Number((day.creditSales - day.creditCogs).toFixed(2));
      return {
        date: day.date,
        orders: day.orders,
        grossIncome: Number((day.fullyPaidSales + day.creditPayments).toFixed(2)),
        totalExpenses: day.totalExpenses,
        netIncomeFullyPaid,
        expectedCreditIncome,
        netIncome: Number((netIncomeFullyPaid + expectedCreditIncome - day.totalExpenses).toFixed(2)),
      };
    });
}

export async function getReportRows(period, startDate, endDate, branchId = null) {
  const { where, params } = buildDateFilter(period, startDate, endDate);
  const queryParams = [...params];
  const branchWhere = branchId ? `AND sr.branch_id = $${queryParams.length + 1}` : '';
  if (branchId) queryParams.push(branchId);

  const result = await query(`SELECT
      sr.sale_id, sr.date_created, sr.status, sr.sale_quantity, sr.price_type,
      sr.unit_price, sr.total_amount, sr.lpg_tank_variant,
      c.name AS customer_name, c.location, c.phone_number,
      p.brand, p.weight_class, bi.status AS product_status
    FROM sales_records sr
    JOIN customers c ON c.customer_id = sr.customer_id AND c.branch_id = sr.branch_id
    JOIN lpg_products p ON p.product_id = sr.product_id
    JOIN branch_inventory bi ON bi.branch_id = sr.branch_id AND bi.product_id = p.product_id
    WHERE sr.status IN ('Active', 'Finished', 'Dropped', 'Archived')
      ${where}
      ${branchWhere}
    ORDER BY sr.date_created DESC`, queryParams);
  return result.rows;
}

