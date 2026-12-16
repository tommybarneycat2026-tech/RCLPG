import pool, { query } from "../config/db.js";
import { AppError } from "../middleware/errorHandler.js";
import { manilaDayStart, manilaDayEnd, sqlManilaDate } from "../utils/timezone.js";
import { buildExportDateFilter, buildReportDateFilter } from "../utils/dateFilters.js";
import * as expenseService from "./expenseService.js";

function normalizeUtility(row) {
  return {
    ...row,
    stock_quantity: Number(row.stock_quantity),
    original_price: Number(row.original_price),
    retail_price: Number(row.retail_price),
  };
}

export async function listUtilities({ search = "", branchId = null, includeArchived = false } = {}) {
  const params = [search, `%${search}%`];
  const branchClause = branchId ? `AND bi.branch_id = $${params.length + 1}` : "";
  if (branchId) params.push(branchId);
  const archivedClause = includeArchived ? "" : "AND bi.is_archived = FALSE";

  const result = await query(
    `SELECT u.utility_id, u.name, bi.branch_id, b.name AS branch_name,
            bi.stock_quantity, bi.original_price, bi.retail_price,
            bi.is_archived, bi.archived_at, bi.created_at, bi.updated_at
     FROM branch_utility_inventory bi
     JOIN utilities u ON u.utility_id = bi.utility_id
     JOIN branches b ON b.branch_id = bi.branch_id
     WHERE ($1 = '' OR u.name ILIKE $2)
       ${archivedClause}
       ${branchClause}
     ORDER BY u.name ASC`,
    params,
  );
  return result.rows.map(normalizeUtility);
}

export async function createUtility({ utilityId = null, name = "", stockQuantity, originalPrice, retailPrice }, branchId) {
  if (!branchId) throw new AppError("Select a specific branch before adding a utility", 400);
  if (!Number.isInteger(Number(stockQuantity)) || Number(stockQuantity) < 0) throw new AppError("Stock must be a whole number of 0 or more", 400);
  if (Number(originalPrice) < 0 || Number(retailPrice) < 0) throw new AppError("Prices cannot be negative", 400);

  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    let resolvedId = utilityId;

    if (!resolvedId) {
      const trimmedName = String(name || "").trim();
      if (!trimmedName) throw new AppError("Utility name is required", 400);
      const existing = await client.query("SELECT utility_id FROM utilities WHERE LOWER(name)=LOWER($1)", [trimmedName]);
      if (existing.rows[0]) resolvedId = existing.rows[0].utility_id;
      else {
        const created = await client.query("INSERT INTO utilities (name) VALUES ($1) RETURNING utility_id", [trimmedName]);
        resolvedId = created.rows[0].utility_id;
      }
    }

    const result = await client.query(
      `INSERT INTO branch_utility_inventory
        (branch_id, utility_id, stock_quantity, original_price, retail_price, updated_at)
       VALUES ($1, $2, $3, $4, $5, NOW())
       ON CONFLICT (branch_id, utility_id)
       DO UPDATE SET stock_quantity = EXCLUDED.stock_quantity,
                     original_price = EXCLUDED.original_price,
                     retail_price = EXCLUDED.retail_price,
                     is_archived = FALSE,
                     archived_at = NULL,
                     updated_at = NOW()
       RETURNING branch_id, utility_id, stock_quantity, original_price, retail_price, is_archived, created_at, updated_at`,
      [branchId, resolvedId, Number(stockQuantity), Number(originalPrice), Number(retailPrice)],
    );

    await client.query("COMMIT");
    const row = await query(
      `SELECT u.utility_id, u.name, bi.branch_id, b.name AS branch_name,
              bi.stock_quantity, bi.original_price, bi.retail_price,
              bi.is_archived, bi.archived_at, bi.created_at, bi.updated_at
       FROM branch_utility_inventory bi
       JOIN utilities u ON u.utility_id = bi.utility_id
       JOIN branches b ON b.branch_id = bi.branch_id
       WHERE bi.branch_id=$1 AND bi.utility_id=$2`,
      [branchId, resolvedId],
    );
    return normalizeUtility(row.rows[0]);
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
}

export async function getUtilityById(utilityId, branchId) {
  if (!branchId) return null;
  const result = await query(
    `SELECT u.utility_id, u.name, bi.branch_id, b.name AS branch_name,
            bi.stock_quantity, bi.original_price, bi.retail_price,
            bi.is_archived, bi.archived_at, bi.created_at, bi.updated_at
     FROM branch_utility_inventory bi JOIN utilities u ON u.utility_id=bi.utility_id
     JOIN branches b ON b.branch_id=bi.branch_id
     WHERE bi.branch_id=$1 AND bi.utility_id=$2`,
    [branchId, utilityId],
  );
  return result.rows[0] ? normalizeUtility(result.rows[0]) : null;
}

// Adds received stock to one branch's utility inventory in a single atomic update.
export async function addUtilityStock(utilityId, quantity, branchId) {
  const amount = Number(quantity);
  if (!Number.isInteger(amount) || amount < 1) throw new AppError("Quantity must be a whole number of at least 1", 400);
  if (!branchId) throw new AppError("Select a specific branch", 400);
  const result = await query(
    `UPDATE branch_utility_inventory
     SET stock_quantity = stock_quantity + $3, updated_at = NOW()
     WHERE branch_id=$1 AND utility_id=$2
     RETURNING stock_quantity - $3 AS previous_stock`,
    [branchId, utilityId, amount],
  );
  if (!result.rows[0]) throw new AppError("Utility not found in this branch", 404);
  const utility = await getUtilityById(utilityId, branchId);
  return { utility, previousStock: Number(result.rows[0].previous_stock), addedQuantity: amount };
}

// Moves utility stock from one branch to another in a single transaction.
// When the destination branch does not stock the utility yet (or archived it),
// it is stocked there with the source branch's prices.
export async function transferUtilityStock(utilityId, quantity, fromBranchId, toBranchId) {
  const amount = Number(quantity);
  if (!Number.isInteger(amount) || amount < 1) throw new AppError("Quantity must be a whole number of at least 1", 400);
  if (!fromBranchId || !toBranchId) throw new AppError("Select both a source and a destination branch", 400);
  if (String(fromBranchId) === String(toBranchId)) throw new AppError("Source and destination branches must be different", 400);

  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const destinationBranch = await client.query("SELECT branch_id FROM branches WHERE branch_id=$1", [toBranchId]);
    if (!destinationBranch.rows[0]) throw new AppError("Destination branch not found", 404);

    const sourceResult = await client.query(
      `SELECT stock_quantity, original_price, retail_price
       FROM branch_utility_inventory
       WHERE branch_id=$1 AND utility_id=$2 AND is_archived=FALSE
       FOR UPDATE`,
      [fromBranchId, utilityId],
    );
    const source = sourceResult.rows[0];
    if (!source) throw new AppError("Utility not found in the source branch", 404);
    const sourcePreviousStock = Number(source.stock_quantity || 0);
    if (sourcePreviousStock < amount) {
      throw new AppError(`Insufficient stock to transfer: only ${sourcePreviousStock} available`, 400);
    }

    const destinationLock = await client.query(
      `SELECT stock_quantity, is_archived FROM branch_utility_inventory
       WHERE branch_id=$1 AND utility_id=$2 FOR UPDATE`,
      [toBranchId, utilityId],
    );
    const destinationRow = destinationLock.rows[0];
    // An archived destination row restarts from zero so stale stock is not revived.
    const destinationPreviousStock = destinationRow && !destinationRow.is_archived
      ? Number(destinationRow.stock_quantity || 0)
      : 0;

    await client.query(
      `UPDATE branch_utility_inventory SET stock_quantity=stock_quantity-$3, updated_at=NOW()
       WHERE branch_id=$1 AND utility_id=$2`,
      [fromBranchId, utilityId, amount],
    );

    if (destinationRow) {
      await client.query(
        `UPDATE branch_utility_inventory
         SET stock_quantity=$3, is_archived=FALSE, archived_at=NULL, updated_at=NOW()
         WHERE branch_id=$1 AND utility_id=$2`,
        [toBranchId, utilityId, destinationPreviousStock + amount],
      );
    } else {
      await client.query(
        `INSERT INTO branch_utility_inventory
          (branch_id, utility_id, stock_quantity, original_price, retail_price, updated_at)
         VALUES ($1, $2, $3, $4, $5, NOW())`,
        [toBranchId, utilityId, amount, Number(source.original_price), Number(source.retail_price)],
      );
    }

    await client.query("COMMIT");
    const [fromUtility, toUtility] = await Promise.all([
      getUtilityById(utilityId, fromBranchId),
      getUtilityById(utilityId, toBranchId),
    ]);
    return { fromUtility, toUtility, quantity: amount, sourcePreviousStock, destinationPreviousStock };
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
}

export async function updateUtility(utilityId, payload, branchId) {
  if (!branchId) throw new AppError("Select a specific branch", 400);
  if (payload.stockQuantity !== undefined && (!Number.isInteger(Number(payload.stockQuantity)) || Number(payload.stockQuantity) < 0)) throw new AppError("Stock must be a whole number of 0 or more", 400);
  if (payload.originalPrice !== undefined && Number(payload.originalPrice) < 0) throw new AppError("Original price cannot be negative", 400);
  if (payload.retailPrice !== undefined && Number(payload.retailPrice) < 0) throw new AppError("Retail price cannot be negative", 400);

  const targetBranchId = payload.branchId || branchId;
  const originalBranchId = payload.originalBranchId || branchId;

  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    if (payload.name !== undefined) {
      const name = String(payload.name).trim();
      if (!name) throw new AppError("Utility name is required", 400);
      await client.query("UPDATE utilities SET name=$2 WHERE utility_id=$1", [utilityId, name]);
    }

    if (targetBranchId !== originalBranchId) {
      const source = await client.query(
        "SELECT stock_quantity, original_price, retail_price FROM branch_utility_inventory WHERE branch_id=$1 AND utility_id=$2",
        [originalBranchId, utilityId],
      );
      if (!source.rows[0]) throw new AppError("Utility not found in the original branch", 404);

      const stockQuantity = payload.stockQuantity === undefined ? source.rows[0].stock_quantity : Number(payload.stockQuantity);
      const originalPrice = payload.originalPrice === undefined ? source.rows[0].original_price : Number(payload.originalPrice);
      const retailPrice = payload.retailPrice === undefined ? source.rows[0].retail_price : Number(payload.retailPrice);

      await client.query(
        `INSERT INTO branch_utility_inventory
          (branch_id, utility_id, stock_quantity, original_price, retail_price, updated_at)
         VALUES ($1, $2, $3, $4, $5, NOW())
         ON CONFLICT (branch_id, utility_id)
         DO UPDATE SET stock_quantity=EXCLUDED.stock_quantity,
                       original_price=EXCLUDED.original_price,
                       retail_price=EXCLUDED.retail_price,
                       is_archived=FALSE,
                       archived_at=NULL,
                       updated_at=NOW()`,

        [targetBranchId, utilityId, stockQuantity, originalPrice, retailPrice],
      );
      await client.query(
        "DELETE FROM branch_utility_inventory WHERE branch_id=$1 AND utility_id=$2",
        [originalBranchId, utilityId],
      );
    } else {
      const result = await client.query(
        `UPDATE branch_utility_inventory
         SET stock_quantity = COALESCE($3, stock_quantity),
             original_price = COALESCE($4, original_price),
             retail_price = COALESCE($5, retail_price),
             updated_at = NOW()
         WHERE branch_id=$1 AND utility_id=$2
         RETURNING *`,
        [targetBranchId, utilityId, payload.stockQuantity === undefined ? null : Number(payload.stockQuantity), payload.originalPrice === undefined ? null : Number(payload.originalPrice), payload.retailPrice === undefined ? null : Number(payload.retailPrice)],
      );
      if (!result.rows[0]) throw new AppError("Utility not found in this branch", 404);
    }

    await client.query("COMMIT");
    const row = await query(
      `SELECT u.utility_id, u.name, bi.branch_id, b.name AS branch_name,
              bi.stock_quantity, bi.original_price, bi.retail_price,
              bi.is_archived, bi.archived_at, bi.created_at, bi.updated_at
       FROM branch_utility_inventory bi JOIN utilities u ON u.utility_id=bi.utility_id
       JOIN branches b ON b.branch_id=bi.branch_id
       WHERE bi.branch_id=$1 AND bi.utility_id=$2`,
      [targetBranchId, utilityId],
    );
    return normalizeUtility(row.rows[0]);
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
}

export async function archiveUtility(utilityId, branchId) {
  if (!branchId) throw new AppError("Select a specific branch", 400);
  const result = await query(
    `UPDATE branch_utility_inventory
     SET is_archived=TRUE, archived_at=NOW(), updated_at=NOW()
     WHERE branch_id=$1 AND utility_id=$2
     RETURNING *`,
    [branchId, utilityId],
  );
  if (!result.rows[0]) throw new AppError("Utility not found in this branch", 404);
  return normalizeUtility(result.rows[0]);
}

export async function listUtilitySales({ page = 1, limit = 10, date = "", customerName = "", utilityName = "", branchId = null } = {}) {
  const params = [];
  let branchClause = "";
  if (branchId) { params.push(branchId); branchClause = `AND us.branch_id = $${params.length}`; }
  let dateClause = "";
  if (date) {
    params.push(manilaDayStart(date), manilaDayEnd(date));
    dateClause = `AND us.date_created >= $${params.length - 1}::timestamp AND us.date_created <= $${params.length}::timestamp`;
  }
  let customerClause = "";
  if (customerName) { params.push(`%${customerName}%`); customerClause = `AND COALESCE(c.name, us.customer_name, '') ILIKE $${params.length}`; }
  let utilityClause = "";
  if (utilityName) { params.push(`%${utilityName}%`); utilityClause = `AND u.name ILIKE $${params.length}`; }
  // Join with spaces so adjacent clauses never fuse (e.g. "$1AND").
  const whereClauses = [branchClause, dateClause, customerClause, utilityClause].filter(Boolean).join(" ");
  const countParams = [...params];
  const count = await query(
    `SELECT COUNT(*)::int AS total FROM utility_sales us
     JOIN utilities u ON u.utility_id=us.utility_id
     LEFT JOIN customers c ON c.customer_id=us.customer_id AND c.branch_id=us.branch_id
     WHERE 1=1 ${whereClauses}`,
    countParams,
  );
  const offset = (page - 1) * limit;
  params.push(limit, offset);
  const result = await query(
    `SELECT us.*, u.name AS utility_name,
            COALESCE(c.name, us.customer_name) AS customer_name,
            c.phone_number, b.name AS branch_name
     FROM utility_sales us
     JOIN utilities u ON u.utility_id=us.utility_id
     JOIN branches b ON b.branch_id=us.branch_id
     LEFT JOIN customers c ON c.customer_id=us.customer_id AND c.branch_id=us.branch_id
     WHERE 1=1 ${whereClauses}
     ORDER BY us.date_created DESC
     LIMIT $${params.length - 1} OFFSET $${params.length}`,
    params,
  );
  const total = count.rows[0].total;
  return {
    data: result.rows.map((row) => ({ ...row, sale_quantity: Number(row.sale_quantity), unit_price: Number(row.unit_price), total_amount: Number(row.total_amount) })),
    pagination: { page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)) },
  };
}

export async function getUtilitySalesForExport({ period, startDate, endDate, customerName = "", utilityName = "", branchId = null } = {}) {
  // Date placeholders come first ($1..), then customer, utility, branch.
  const { where: dateClause, params } = buildExportDateFilter(period, startDate, endDate, "us.date_created");
  let customerClause = "";
  if (customerName) { params.push(`%${customerName}%`); customerClause = `AND COALESCE(c.name, us.customer_name, '') ILIKE $${params.length}`; }
  let utilityClause = "";
  if (utilityName) { params.push(`%${utilityName}%`); utilityClause = `AND u.name ILIKE $${params.length}`; }
  let branchClause = "";
  if (branchId) { params.push(branchId); branchClause = `AND us.branch_id = $${params.length}`; }

  const result = await query(
    `SELECT us.utility_sale_id, us.date_created, us.sale_quantity, us.unit_price, us.total_amount,
            u.name AS utility_name,
            COALESCE(c.name, us.customer_name) AS customer_name,
            ct.name AS customer_type_name,
            b.name AS branch_name
     FROM utility_sales us
     JOIN utilities u ON u.utility_id=us.utility_id
     JOIN branches b ON b.branch_id=us.branch_id
     LEFT JOIN customers c ON c.customer_id=us.customer_id AND c.branch_id=us.branch_id
     LEFT JOIN customer_type ct ON ct.customer_type_id=c.customer_type_id
     WHERE 1=1 ${dateClause} ${customerClause} ${utilityClause} ${branchClause}
     ORDER BY us.date_created DESC`,
    params,
  );
  return result.rows.map((row) => ({ ...row, sale_quantity: Number(row.sale_quantity), unit_price: Number(row.unit_price), total_amount: Number(row.total_amount) }));
}

function formatPeso(value) {
  return new Intl.NumberFormat("en-PH", {
    style: "currency",
    currency: "PHP",
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(Number(value || 0));
}

// Utility units sold for the Dashboard summary cards, using the same date
// filter and branch scope as the Sales Report.
export async function getUtilityUnitsSold({ quickFilter = "month", startDate, endDate, branchId = null } = {}) {
  const { where: dateClause, params } = buildReportDateFilter(quickFilter, startDate, endDate, "us.date_created");
  let branchClause = "";
  if (branchId) { params.push(branchId); branchClause = `AND us.branch_id = $${params.length}`; }
  const result = await query(
    `SELECT COALESCE(SUM(us.sale_quantity), 0)::int AS units_sold
     FROM utility_sales us
     WHERE 1=1 ${dateClause} ${branchClause}`,
    params,
  );
  return Number(result.rows[0]?.units_sold || 0);
}

/**
 * Utility sales summary + daily trend for the Dashboard Sales Report.
 * Cost of goods uses the branch's current utility original price, mirroring
 * how LPG cost uses the current branch_inventory initial price.
 */
export async function getUtilitySalesReport({ quickFilter = "month", startDate, endDate, branchId = null } = {}) {
  // Date placeholders come first ($1..), then branch.
  const { where: dateClause, params } = buildReportDateFilter(quickFilter, startDate, endDate, "us.date_created");
  let branchClause = "";
  if (branchId) { params.push(branchId); branchClause = `AND us.branch_id = $${params.length}`; }

  const baseFrom = `
    FROM utility_sales us
    LEFT JOIN branch_utility_inventory bui
      ON bui.branch_id = us.branch_id
     AND bui.utility_id = us.utility_id
    WHERE 1=1 ${dateClause} ${branchClause}`;

  const [summaryResult, dailyResult, totalExpenses, expenseByDate] = await Promise.all([
    query(
      `SELECT COALESCE(SUM(us.total_amount), 0)::numeric AS revenue,
              COALESCE(SUM(COALESCE(bui.original_price, 0) * us.sale_quantity), 0)::numeric AS cost,
              COALESCE(SUM(us.sale_quantity), 0)::int AS units_sold,
              COUNT(*)::int AS total_orders
       ${baseFrom}`,
      params,
    ),
    query(
      `SELECT ${sqlManilaDate("us.date_created")} AS date,
              COALESCE(SUM(us.total_amount), 0)::numeric AS revenue,
              COALESCE(SUM(COALESCE(bui.original_price, 0) * us.sale_quantity), 0)::numeric AS cost
       ${baseFrom}
       GROUP BY ${sqlManilaDate("us.date_created")}
       ORDER BY ${sqlManilaDate("us.date_created")} ASC`,
      params,
    ),
    expenseService.getTotalExpenses({ quickFilter, startDate, endDate, branchId }),
    expenseService.getDailyExpenseTotals({ quickFilter, startDate, endDate, branchId }),
  ]);

  const row = summaryResult.rows[0];
  const revenue = Number(row.revenue || 0);
  const cost = Number(row.cost || 0);
  const grossProfit = Number((revenue - cost).toFixed(2));
  const netIncome = Number((grossProfit - totalExpenses).toFixed(2));

  const byDate = new Map();
  const entryFor = (date) => {
    const key = String(date);
    if (!byDate.has(key)) byDate.set(key, { date, revenue: 0, cost: 0, totalExpenses: 0 });
    return byDate.get(key);
  };
  dailyResult.rows.forEach((day) => {
    const entry = entryFor(day.date);
    entry.revenue = Number(day.revenue || 0);
    entry.cost = Number(day.cost || 0);
  });
  expenseByDate.forEach((day) => {
    entryFor(day.date).totalExpenses = Number(day.totalExpenses || 0);
  });

  const dailyMetrics = Array.from(byDate.values())
    .sort((a, b) => new Date(a.date) - new Date(b.date))
    .map((day) => {
      const dayGrossProfit = Number((day.revenue - day.cost).toFixed(2));
      return {
        ...day,
        grossProfit: dayGrossProfit,
        netIncome: Number((dayGrossProfit - day.totalExpenses).toFixed(2)),
      };
    });

  return {
    summary: {
      totalSalesRevenue: revenue,
      costOfGoodsSold: cost,
      grossProfit,
      totalExpenses,
      netIncome,
      totalOrders: row.total_orders || 0,
      totalUnitsSold: row.units_sold || 0,
      totalSalesRevenueFormula: `${row.total_orders || 0} utility sale(s), ${row.units_sold || 0} unit(s)`,
      grossProfitFormula: `${formatPeso(revenue)} - ${formatPeso(cost)}`,
      netIncomeFormula: `(${formatPeso(revenue)} - ${formatPeso(cost)}) - ${formatPeso(totalExpenses)}`,
    },
    dailyMetrics,
  };
}

export async function createUtilitySale(payload, branchId) {
  if (!branchId) throw new AppError("Select a specific branch", 400);
  const quantity = Number(payload.quantity);
  const unitPrice = Number(payload.unitPrice);
  if (!Number.isInteger(quantity) || quantity <= 0) throw new AppError("Quantity must be a positive whole number", 400);
  if (!Number.isFinite(unitPrice) || unitPrice < 0) throw new AppError("Unit price cannot be negative", 400);
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const inventory = await client.query(
      `SELECT stock_quantity FROM branch_utility_inventory
       WHERE branch_id=$1 AND utility_id=$2 AND is_archived=FALSE FOR UPDATE`,
      [branchId, payload.utilityId],
    );
    if (!inventory.rows[0]) throw new AppError("Utility is not available in this branch", 404);
    if (Number(inventory.rows[0].stock_quantity) < quantity) throw new AppError("Insufficient utility stock", 400);

    if (payload.customerId) {
      const customer = await client.query("SELECT customer_id FROM customers WHERE branch_id=$1 AND customer_id=$2", [branchId, payload.customerId]);
      if (!customer.rows[0]) throw new AppError("Customer not found in this branch", 404);
    }

    await client.query(
      `UPDATE branch_utility_inventory SET stock_quantity=stock_quantity-$3, updated_at=NOW()
       WHERE branch_id=$1 AND utility_id=$2`,
      [branchId, payload.utilityId, quantity],
    );
    const total = Number((quantity * unitPrice).toFixed(2));
    const inserted = await client.query(
      `INSERT INTO utility_sales
        (branch_id, utility_id, customer_id, customer_name, sale_quantity, unit_price, total_amount)
       VALUES ($1,$2,$3,$4,$5,$6,$7)
       RETURNING *`,
      [branchId, payload.utilityId, payload.customerId || null, payload.customerName?.trim() || null, quantity, unitPrice, total],
    );
    await client.query("COMMIT");
    return getUtilitySaleById(inserted.rows[0].utility_sale_id, branchId);
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
}

export async function getUtilitySaleById(saleId, branchId) {
  const params = [saleId];
  const branchClause = branchId ? `AND us.branch_id=$2` : "";
  if (branchId) params.push(branchId);
  const result = await query(
    `SELECT us.*, u.name AS utility_name, COALESCE(c.name, us.customer_name) AS customer_name,
            c.phone_number, b.name AS branch_name
     FROM utility_sales us JOIN utilities u ON u.utility_id=us.utility_id
     JOIN branches b ON b.branch_id=us.branch_id
     LEFT JOIN customers c ON c.customer_id=us.customer_id AND c.branch_id=us.branch_id
     WHERE us.utility_sale_id=$1 ${branchClause}`, params,
  );
  if (!result.rows[0]) throw new AppError("Utility sale not found", 404);
  return { ...result.rows[0], sale_quantity: Number(result.rows[0].sale_quantity), unit_price: Number(result.rows[0].unit_price), total_amount: Number(result.rows[0].total_amount) };
}

export async function updateUtilitySale(saleId, payload, branchId) {
  if (!branchId) throw new AppError("Select a specific branch", 400);
  const quantity = Number(payload.quantity);
  const unitPrice = Number(payload.unitPrice);
  if (!Number.isInteger(quantity) || quantity <= 0) throw new AppError("Quantity must be a positive whole number", 400);
  if (!Number.isFinite(unitPrice) || unitPrice < 0) throw new AppError("Unit price cannot be negative", 400);
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const existing = await client.query("SELECT * FROM utility_sales WHERE utility_sale_id=$1 FOR UPDATE", [saleId]);
    if (!existing.rows[0]) throw new AppError("Utility sale not found", 404);
    const oldSale = existing.rows[0];

    await client.query(
      `UPDATE branch_utility_inventory SET stock_quantity=stock_quantity+$3, updated_at=NOW()
       WHERE branch_id=$1 AND utility_id=$2`,
      [oldSale.branch_id, oldSale.utility_id, Number(oldSale.sale_quantity)],
    );

    if (payload.customerId) {
      const customer = await client.query("SELECT customer_id FROM customers WHERE branch_id=$1 AND customer_id=$2", [branchId, payload.customerId]);
      if (!customer.rows[0]) throw new AppError("Customer not found in this branch", 404);
    }

    const inventory = await client.query(
      `SELECT stock_quantity FROM branch_utility_inventory
       WHERE branch_id=$1 AND utility_id=$2 AND is_archived=FALSE FOR UPDATE`,
      [branchId, payload.utilityId],
    );
    if (!inventory.rows[0]) throw new AppError("Utility is not available in this branch", 404);
    if (Number(inventory.rows[0].stock_quantity) < quantity) throw new AppError("Insufficient utility stock", 400);

    await client.query(
      `UPDATE branch_utility_inventory SET stock_quantity=stock_quantity-$3, updated_at=NOW()
       WHERE branch_id=$1 AND utility_id=$2`,
      [branchId, payload.utilityId, quantity],
    );
    await client.query(
      `UPDATE utility_sales SET branch_id=$2, utility_id=$3, customer_id=$4, customer_name=$5,
       sale_quantity=$6, unit_price=$7, total_amount=$8, date_updated=NOW()
       WHERE utility_sale_id=$1`,
      [saleId, branchId, payload.utilityId, payload.customerId || null, payload.customerName?.trim() || null, quantity, unitPrice, Number((quantity * unitPrice).toFixed(2))],
    );
    await client.query("COMMIT");
    return getUtilitySaleById(saleId, branchId);
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
}

export async function deleteUtilitySale(saleId, branchId) {
  if (!branchId) throw new AppError("Select a specific branch", 400);
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const existing = await client.query("SELECT * FROM utility_sales WHERE utility_sale_id=$1 AND branch_id=$2 FOR UPDATE", [saleId, branchId]);
    if (!existing.rows[0]) throw new AppError("Utility sale not found", 404);
    const sale = existing.rows[0];
    await client.query(
      `UPDATE branch_utility_inventory SET stock_quantity=stock_quantity+$3, updated_at=NOW()
       WHERE branch_id=$1 AND utility_id=$2`,
      [branchId, sale.utility_id, Number(sale.sale_quantity)],
    );
    await client.query("DELETE FROM utility_sales WHERE utility_sale_id=$1", [saleId]);
    await client.query("COMMIT");
    return { utilitySaleId: saleId, deleted: true };
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
}
