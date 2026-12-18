import pool, { query } from "../config/db.js";
import { AppError } from "../middleware/errorHandler.js";
import { computeHealthIndicator, formatWeightLabel, isCanisterWeight } from "../utils/constants.js";
import { ensureBrand } from "./brandService.js";

function parseOptionalBoolean(value) {
  if (value === undefined || value === null || value === "") return undefined;
  if (typeof value === "boolean") return value;
  return String(value).toLowerCase() === "true";
}

// Only Canister products may be non-tradeable; every other weight class keeps
// the filled-to-empty tank swap. A non-tradeable Canister only exists as a
// Filled Tank, since no empty is ever traded in for it.
function resolveTradeRules({ weightClass, isTradeable, status }) {
  if (!isCanisterWeight(weightClass)) {
    return { isTradeable: true, status };
  }
  const tradeable = isTradeable === true;
  return { isTradeable: tradeable, status: tradeable ? status : "Filled Tank" };
}

async function generateProductId() {
  const result = await query(
    `SELECT product_id FROM lpg_products ORDER BY product_id DESC LIMIT 1`,
  );
  const last = result.rows[0]?.product_id;
  const nextNum = last ? parseInt(last, 10) + 1 : 1;
  return String(nextNum).padStart(6, "0");
}

function buildStockTierClause(stockTier) {
  if (stockTier === "out") return `AND stock_quantity <= 0`;
  if (stockTier === "low")
    return `AND stock_quantity > 0 AND stock_quantity < 5`;
  if (stockTier === "good") return `AND stock_quantity > 5`;
  return "";
}

function matchesStockTier(product, stockTier) {
  const stockQuantity = Number(product.stock_quantity || 0);
  if (stockTier === "out") return stockQuantity <= 0;
  if (stockTier === "low") return stockQuantity > 0 && stockQuantity < 5;
  if (stockTier === "good") return stockQuantity > 5;
  return true;
}

function normalizeProduct(product) {
  return {
    ...product,
    weight_class: Number(product.weight_class),
    is_tradeable: product.is_tradeable !== false,
    regular_retail: Number(product.regular_retail),
    wholesale_price: Number(product.wholesale_price),
    initial_price: Number(product.initial_price),
  };
}

function selectCanonicalInventoryProducts(products) {
  if (!products.length) return [];

  const groups = new Map();
  products.forEach((product) => {
    const key = `${product.brand}::${product.weight_class}::${product.status}`;
    const bucket = groups.get(key) || [];
    bucket.push(product);
    groups.set(key, bucket);
  });

  const canonicalProducts = [];

  groups.forEach((bucket) => {
    const sorted = [...bucket].sort((left, right) => {
      const leftDate = new Date(left.created_at || 0).getTime();
      const rightDate = new Date(right.created_at || 0).getTime();
      if (leftDate !== rightDate) return leftDate - rightDate;
      return String(left.product_id).localeCompare(String(right.product_id));
    });

    if (sorted.length <= 1) {
      canonicalProducts.push(sorted[0]);
      return;
    }

    let selectedProduct = null;
    for (const candidate of sorted) {
      if (Number(candidate.stock_quantity || 0) > 0) {
        selectedProduct = candidate;
        break;
      }
    }

    if (!selectedProduct) {
      selectedProduct = sorted[sorted.length - 1];
    }

    canonicalProducts.push(selectedProduct);
  });

  return canonicalProducts;
}

export async function listProducts({
  search = "",
  brand = "",
  condition = "",
  stockTier = "",
  includeArchived = false,
  showAllInstances = false,
  branchId = null,
} = {}) {
  const params = [search, `%${search}%`];
  if (brand) params.push(brand);
  if (branchId) params.push(branchId);

  const brandClause = brand ? `AND brand = $3` : "";
  const conditionClause =
    condition === "filled"
      ? `AND status = 'Filled Tank'`
      : condition === "empty"
        ? `AND status = 'Empty Cylinder'`
        : "";
  const archivedClause = includeArchived ? `AND is_archived = TRUE` : `AND is_archived = FALSE`;
  const branchClause = branchId ? `AND bi.branch_id = $${params.length}` : '';

  const result = await query(
    `SELECT p.product_id, p.brand, p.weight_class, p.is_tradeable, bi.branch_id, br.name AS branch_name,
            bi.status, bi.stock_quantity, bi.health_indicator,
            bi.regular_retail, bi.wholesale_price, bi.initial_price,
            bi.is_archived, bi.archived_at, p.created_at, bi.updated_at
     FROM lpg_products p
     JOIN branch_inventory bi ON bi.product_id = p.product_id
     JOIN branches br ON br.branch_id = bi.branch_id
     WHERE ($1 = '' OR p.brand ILIKE $2 OR CAST(p.weight_class AS text) ILIKE $2 OR bi.status ILIKE $2
            OR (p.weight_class = 0 AND 'Canister' ILIKE $2))
       ${brandClause.replace('brand', 'p.brand')}
       ${conditionClause.replaceAll('status', 'bi.status')}
       ${archivedClause.replaceAll('is_archived', 'bi.is_archived')}
       ${branchClause}
     ORDER BY p.created_at ASC, p.product_id ASC`,
    params,
  );

  // Depending on the caller, either return the canonical single product per
  // group (existing behavior) or return every inventory instance. The
  // Inventory Catalog UI requests `showAllInstances=true` to display every
  // active record for a Brand+Weight+Status combination.
  const sourceProducts = showAllInstances ? result.rows : selectCanonicalInventoryProducts(result.rows);

  const visibleProducts = sourceProducts.filter((product) => matchesStockTier(product, stockTier));

  return visibleProducts
    .slice()
    .sort((left, right) => {
      const brandCompare = String(left.brand).localeCompare(String(right.brand));
      if (brandCompare !== 0) return brandCompare;

      const weightCompare = Number(left.weight_class) - Number(right.weight_class);
      if (weightCompare !== 0) return weightCompare;

      const statusRank = left.status === "Filled Tank" ? -1 : 1;
      const otherStatusRank = right.status === "Filled Tank" ? -1 : 1;
      if (statusRank !== otherStatusRank) return statusRank - otherStatusRank;

      // Preserve creation order within identical brand/weight/status groups
      const leftDate = new Date(left.created_at || 0).getTime();
      const rightDate = new Date(right.created_at || 0).getTime();
      if (leftDate !== rightDate) return leftDate - rightDate;

      return String(left.product_id).localeCompare(String(right.product_id));
    })
    .map(normalizeProduct);
}

export async function getProductById(productId, client = null, branchId = null) {
  const runner = client ? client.query.bind(client) : query;
  const result = branchId
    ? await runner(`SELECT p.*, bi.branch_id, br.name AS branch_name,
                           bi.status, bi.stock_quantity, bi.health_indicator,
                           bi.regular_retail, bi.wholesale_price, bi.initial_price,
                           bi.is_archived, bi.archived_at, bi.updated_at
                    FROM lpg_products p
                    JOIN branch_inventory bi
                      ON bi.product_id=p.product_id AND bi.branch_id=$2
                    JOIN branches br ON br.branch_id = bi.branch_id
                    WHERE p.product_id=$1`, [productId, branchId])
    : await runner(`SELECT p.* FROM lpg_products p WHERE p.product_id=$1`, [productId]);
  return result.rows[0] || null;
}

export async function createProduct(data, branchId = null) {
  const health = computeHealthIndicator(data.stockQuantity);
  const brand = await ensureBrand(data.brand);
  const tradeRules = resolveTradeRules({
    weightClass: data.weightClass,
    isTradeable: parseOptionalBoolean(data.isTradeable),
    status: data.status,
  });
  const client = await pool.connect();

  try {
    await client.query("BEGIN");
    const resolvedBranchId = await resolveBranchId(branchId, client);
    const productId = await generateProductId();

    const result = await client.query(
      `INSERT INTO lpg_products (product_id, brand, weight_class, is_tradeable)
       VALUES ($1, $2, $3, $4)
       RETURNING *`,
      [productId, brand, data.weightClass, tradeRules.isTradeable],
    );

    await client.query(
      `INSERT INTO branch_inventory
       (branch_id, product_id, stock_quantity, health_indicator, status,
        regular_retail, wholesale_price, initial_price, is_archived, archived_at, created_at, updated_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,false,NULL,NOW(),NOW())
       ON CONFLICT (branch_id, product_id) DO UPDATE SET
         stock_quantity=EXCLUDED.stock_quantity,
         health_indicator=EXCLUDED.health_indicator,
         status=EXCLUDED.status,
         regular_retail=EXCLUDED.regular_retail,
         wholesale_price=EXCLUDED.wholesale_price,
         initial_price=EXCLUDED.initial_price,
         is_archived=false,
         archived_at=NULL,
         updated_at=NOW()`,
      [resolvedBranchId, productId, data.stockQuantity, health, tradeRules.status,
       data.regularRetail, data.wholesalePrice, data.initialPrice ?? 0],
    );

    await client.query("COMMIT");
    return normalizeProduct({
      ...result.rows[0], branch_id: resolvedBranchId, status: tradeRules.status,
      stock_quantity: data.stockQuantity, health_indicator: health,
      regular_retail: data.regularRetail, wholesale_price: data.wholesalePrice,
      initial_price: data.initialPrice ?? 0, is_archived: false, updated_at: new Date(),
    });
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

export async function updateProduct(productId, data, branchId = null) {
  const resolvedBranchId = await resolveBranchId(branchId);
  const existing = await getProductById(productId, null, resolvedBranchId);
  if (!existing) throw new AppError("Product not found in selected branch", 404);

  const stockQuantity = data.stockQuantity ?? existing.stock_quantity;
  const health = computeHealthIndicator(stockQuantity);
  const brand = data.brand ? await ensureBrand(data.brand) : null;
  const requestedTradeable = parseOptionalBoolean(data.isTradeable);
  const tradeRules = resolveTradeRules({
    weightClass: data.weightClass ?? existing.weight_class,
    isTradeable: requestedTradeable ?? (existing.is_tradeable !== false),
    status: data.status ?? existing.status,
  });

  await query(`UPDATE lpg_products
     SET brand=COALESCE($2,brand), weight_class=COALESCE($3,weight_class), is_tradeable=$4
     WHERE product_id=$1`, [productId, brand, data.weightClass, tradeRules.isTradeable]);

  await query(`INSERT INTO branch_inventory
       (branch_id, product_id, status, stock_quantity, health_indicator,
        regular_retail, wholesale_price, initial_price, is_archived, created_at, updated_at)
       VALUES ($1,$2,COALESCE($3,'Filled Tank'),$4,$5,$6,$7,$8,false,NOW(),NOW())
       ON CONFLICT (branch_id, product_id) DO UPDATE SET
         status=COALESCE($3,branch_inventory.status),
         stock_quantity=$4, health_indicator=$5,
         regular_retail=COALESCE($6,branch_inventory.regular_retail),
         wholesale_price=COALESCE($7,branch_inventory.wholesale_price),
         initial_price=COALESCE($8,branch_inventory.initial_price),
         updated_at=NOW()`,    [resolvedBranchId, productId, tradeRules.status, stockQuantity, health,
     data.regularRetail, data.wholesalePrice, data.initialPrice]);

  return getProductById(productId, null, resolvedBranchId);
}

export async function archiveProduct(productId, branchId = null) {
  const existing = await getProductById(productId);
  if (!existing) throw new AppError("Product not found", 404);

  const resolvedBranchId = await resolveBranchId(branchId);
  const result = await query(`UPDATE branch_inventory
     SET is_archived=TRUE, archived_at=NOW(), updated_at=NOW()
     WHERE branch_id=$1 AND product_id=$2 RETURNING *`, [resolvedBranchId, productId]);
  if (!result.rows[0]) throw new AppError("Product not found in branch", 404);
  return getProductById(productId, null, resolvedBranchId);
}

export async function deleteProduct(productId, branchId = null) {
  const salesCheck = await query(
    `SELECT COUNT(*)::int AS count FROM sales_records WHERE product_id = $1`,
    [productId],
  );
  if (salesCheck.rows[0].count > 0) {
    throw new AppError("Cannot delete product with existing sales records", 400);
  }

  if (branchId) {
    await query(`DELETE FROM branch_inventory WHERE branch_id=$1 AND product_id=$2`, [branchId, productId]);
  }

  const remaining = await query(`SELECT 1 FROM branch_inventory WHERE product_id=$1 LIMIT 1`, [productId]);
  if (remaining.rows[0]) return { product_id: productId };

  const result = await query(`DELETE FROM lpg_products WHERE product_id=$1 RETURNING *`, [productId]);
  if (!result.rows[0]) throw new AppError("Product not found", 404);

  const deletedProduct = result.rows[0];
  if (deletedProduct?.brand) {
    const remainingBrand = await query(`SELECT 1 FROM lpg_products WHERE LOWER(brand)=LOWER($1) LIMIT 1`, [deletedProduct.brand]);
    if (!remainingBrand.rows[0]) await query(`DELETE FROM brands WHERE LOWER(name)=LOWER($1)`, [deletedProduct.brand]);
  }
  return deletedProduct;
}

// Adds received stock to one branch's inventory row. The row is locked first so
// concurrent additions (or sales) cannot overwrite each other.
export async function addProductStock(productId, quantity, branchId) {
  const amount = Number(quantity);
  if (!Number.isInteger(amount) || amount < 1) throw new AppError("Quantity must be a whole number of at least 1", 400);
  if (!branchId) throw new AppError("Select a specific branch", 400);

  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const locked = await client.query(
      `SELECT stock_quantity FROM branch_inventory WHERE branch_id=$1 AND product_id=$2 FOR UPDATE`,
      [branchId, productId],
    );
    if (!locked.rows[0]) throw new AppError("Product not found in this branch", 404);
    const previousStock = Number(locked.rows[0].stock_quantity || 0);
    await adjustStock(productId, amount, client, branchId);
    await client.query("COMMIT");
    const product = await getProductById(productId, null, branchId);
    return { product, previousStock, addedQuantity: amount };
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
}

// Sends empty cylinders back for a filled-tank transfer: the destination branch
// gives up `amount` empties of the same brand and weight and the source branch
// receives them.
// - `toEmptyProductId` picks the destination's empty record that gives them up;
//   when omitted they are taken from its records oldest first.
// - `fromEmptyProductId` picks the source's empty record that receives them;
//   "new" stocks the destination's empty product there as a new record with the
//   destination's prices. When omitted, the source's canonical empty record is
//   used, or a new record when the source has none.
async function returnEmptyTanksForTransfer(
  { brand, weightClass, amount, fromBranchId, toBranchId, fromEmptyProductId = null, toEmptyProductId = null },
  client,
) {
  const label = `${brand} ${formatWeightLabel(weightClass)}`;
  const destinationEmpties = await client.query(
    `SELECT p.product_id, p.created_at, bi.stock_quantity,
            bi.regular_retail, bi.wholesale_price, bi.initial_price
     FROM branch_inventory bi
     JOIN lpg_products p ON p.product_id = bi.product_id
     WHERE bi.branch_id=$1 AND p.brand=$2 AND p.weight_class=$3
       AND bi.status='Empty Cylinder' AND bi.is_archived=FALSE
     ORDER BY p.created_at ASC, p.product_id ASC
     FOR UPDATE OF bi`,
    [toBranchId, brand, weightClass],
  );
  if (!destinationEmpties.rows.length) {
    throw new AppError(`The destination branch has no ${label} empty cylinder record to send back`, 400);
  }
  let givingRows = destinationEmpties.rows;
  if (toEmptyProductId) {
    const chosen = destinationEmpties.rows.find((row) => String(row.product_id) === String(toEmptyProductId));
    if (!chosen) {
      throw new AppError(`The selected empty tank record is not a ${label} empty cylinder in the destination branch`, 400);
    }
    givingRows = [chosen];
  }
  const destinationEmptyTotal = givingRows
    .reduce((sum, row) => sum + Number(row.stock_quantity || 0), 0);
  if (destinationEmptyTotal < amount) {
    throw new AppError(
      `The destination branch has only ${destinationEmptyTotal} ${label} empty cylinder(s) to send back`
        + `${toEmptyProductId ? " in the selected record" : ""}; ${amount} needed`,
      400,
    );
  }

  const destinationChanges = [];
  let remaining = amount;
  for (const row of givingRows) {
    if (remaining <= 0) break;
    const previous = Number(row.stock_quantity || 0);
    const taken = Math.min(previous, remaining);
    if (taken <= 0) continue;
    const next = previous - taken;
    await client.query(
      `UPDATE branch_inventory
       SET stock_quantity=$3, health_indicator=$4, updated_at=NOW()
       WHERE branch_id=$1 AND product_id=$2`,
      [toBranchId, row.product_id, next, computeHealthIndicator(next)],
    );
    destinationChanges.push({ productId: row.product_id, from: previous, to: next });
    remaining -= taken;
  }

  const sourceEmpties = await client.query(
    `SELECT p.product_id, p.created_at, bi.stock_quantity, p.brand, p.weight_class, bi.status
     FROM branch_inventory bi
     JOIN lpg_products p ON p.product_id = bi.product_id
     WHERE bi.branch_id=$1 AND p.brand=$2 AND p.weight_class=$3
       AND bi.status='Empty Cylinder' AND bi.is_archived=FALSE
     ORDER BY p.created_at ASC, p.product_id ASC
     FOR UPDATE OF bi`,
    [fromBranchId, brand, weightClass],
  );
  // The destination record the empties come from seeds a new source record.
  const template = givingRows[0];
  let sourceEmpty;
  if (fromEmptyProductId === "new") {
    if (sourceEmpties.rows.some((row) => String(row.product_id) === String(template.product_id))) {
      throw new AppError("The source branch already has this empty tank record; select it instead", 400);
    }
    sourceEmpty = null;
  } else if (fromEmptyProductId) {
    sourceEmpty = sourceEmpties.rows.find((row) => String(row.product_id) === String(fromEmptyProductId));
    if (!sourceEmpty) {
      throw new AppError(`The selected empty tank record is not a ${label} empty cylinder in the source branch`, 400);
    }
  } else {
    sourceEmpty = selectCanonicalInventoryProducts(sourceEmpties.rows)[0] || null;
  }
  let sourceChange;
  if (sourceEmpty) {
    const previous = Number(sourceEmpty.stock_quantity || 0);
    const next = previous + amount;
    await client.query(
      `UPDATE branch_inventory
       SET stock_quantity=$3, health_indicator=$4, updated_at=NOW()
       WHERE branch_id=$1 AND product_id=$2`,
      [fromBranchId, sourceEmpty.product_id, next, computeHealthIndicator(next)],
    );
    sourceChange = { productId: sourceEmpty.product_id, from: previous, to: next };
  } else {
    const existing = await client.query(
      `SELECT 1 FROM branch_inventory WHERE branch_id=$1 AND product_id=$2 FOR UPDATE`,
      [fromBranchId, template.product_id],
    );
    if (existing.rows[0]) {
      // Reviving an archived record: it starts over from the returned empties.
      await client.query(
        `UPDATE branch_inventory
         SET stock_quantity=$3, health_indicator=$4, status='Empty Cylinder',
             regular_retail=$5, wholesale_price=$6, initial_price=$7,
             is_archived=FALSE, archived_at=NULL, updated_at=NOW()
         WHERE branch_id=$1 AND product_id=$2`,
        [fromBranchId, template.product_id, amount, computeHealthIndicator(amount),
         template.regular_retail, template.wholesale_price, template.initial_price ?? 0],
      );
    } else {
      await client.query(
        `INSERT INTO branch_inventory
         (branch_id, product_id, stock_quantity, health_indicator, status,
          regular_retail, wholesale_price, initial_price, is_archived, archived_at, created_at, updated_at)
         VALUES ($1,$2,$3,$4,'Empty Cylinder',$5,$6,$7,false,NULL,NOW(),NOW())`,
        [fromBranchId, template.product_id, amount, computeHealthIndicator(amount),
         template.regular_retail, template.wholesale_price, template.initial_price ?? 0],
      );
    }
    sourceChange = { productId: template.product_id, from: 0, to: amount };
  }

  return { quantity: amount, source: sourceChange, destination: destinationChanges };
}

// Moves stock of one product from one branch to another in a single
// transaction. For a tradeable Filled Tank, the destination branch also sends
// the same number of empty cylinders (same brand and weight) back to the
// source branch. `toProductId` picks which matching active record (same brand,
// weight and status) in the destination receives the stock; "new" stocks the
// product there as a new record with the source branch's prices. When omitted,
// the destination's canonical matching record is used, or a new record when the
// destination has none. `emptyOptions` ({ fromEmptyProductId, toEmptyProductId })
// picks the empty tank records used for the exchange; see returnEmptyTanksForTransfer.
export async function transferProductStock(
  productId,
  quantity,
  fromBranchId,
  toBranchId,
  toProductId = null,
  { fromEmptyProductId = null, toEmptyProductId = null } = {},
) {
  const amount = Number(quantity);
  if (!Number.isInteger(amount) || amount < 1) throw new AppError("Quantity must be a whole number of at least 1", 400);
  if (!fromBranchId || !toBranchId) throw new AppError("Select both a source and a destination branch", 400);
  if (String(fromBranchId) === String(toBranchId)) throw new AppError("Source and destination branches must be different", 400);

  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await resolveBranchId(fromBranchId, client);
    await resolveBranchId(toBranchId, client);

    const sourceResult = await client.query(
      `SELECT p.brand, p.weight_class, p.is_tradeable, bi.status, bi.stock_quantity, bi.is_archived,
              bi.regular_retail, bi.wholesale_price, bi.initial_price
       FROM branch_inventory bi
       JOIN lpg_products p ON p.product_id = bi.product_id
       WHERE bi.branch_id=$1 AND bi.product_id=$2
       FOR UPDATE OF bi`,
      [fromBranchId, productId],
    );
    const source = sourceResult.rows[0];
    if (!source || source.is_archived) throw new AppError("Product not found in the source branch", 404);
    const sourcePreviousStock = Number(source.stock_quantity || 0);
    if (sourcePreviousStock < amount) {
      throw new AppError(`Insufficient stock to transfer: only ${sourcePreviousStock} available`, 400);
    }

    const candidates = await client.query(
      `SELECT p.product_id, p.brand, p.weight_class, bi.status, bi.stock_quantity, p.created_at
       FROM lpg_products p
       JOIN branch_inventory bi ON bi.product_id = p.product_id
       WHERE bi.branch_id=$1 AND p.brand=$2 AND p.weight_class=$3
         AND bi.status=$4 AND bi.is_archived=FALSE
       ORDER BY p.created_at ASC, p.product_id ASC`,
      [toBranchId, source.brand, source.weight_class, source.status],
    );
    const sameProduct = candidates.rows.find((row) => String(row.product_id) === String(productId));
    let destinationProductId;
    if (toProductId === "new") {
      // A new destination record reuses the source product id; if the destination
      // already holds that product actively, it is one of the records to choose from.
      if (sameProduct) {
        throw new AppError("The destination branch already has this product record; select it instead", 400);
      }
      destinationProductId = productId;
    } else if (toProductId) {
      const chosen = candidates.rows.find((row) => String(row.product_id) === String(toProductId));
      if (!chosen) {
        throw new AppError("The selected destination record does not match this product in the destination branch", 400);
      }
      destinationProductId = chosen.product_id;
    } else {
      destinationProductId = sameProduct?.product_id
        || selectCanonicalInventoryProducts(candidates.rows)[0]?.product_id
        || productId;
    }

    const destinationLock = await client.query(
      `SELECT stock_quantity, is_archived FROM branch_inventory WHERE branch_id=$1 AND product_id=$2 FOR UPDATE`,
      [toBranchId, destinationProductId],
    );
    const destinationRow = destinationLock.rows[0];
    // An archived destination row restarts from zero so stale stock is not revived.
    const destinationPreviousStock = destinationRow && !destinationRow.is_archived
      ? Number(destinationRow.stock_quantity || 0)
      : 0;

    await adjustStock(productId, -amount, client, fromBranchId);

    if (destinationRow && !destinationRow.is_archived) {
      const newStock = destinationPreviousStock + amount;
      await client.query(
        `UPDATE branch_inventory
         SET stock_quantity=$3, health_indicator=$4, updated_at=NOW()
         WHERE branch_id=$1 AND product_id=$2`,
        [toBranchId, destinationProductId, newStock, computeHealthIndicator(newStock)],
      );
    } else if (destinationRow) {
      // Reviving an archived record: it starts over as a new record with the source prices.
      await client.query(
        `UPDATE branch_inventory
         SET stock_quantity=$3, health_indicator=$4, status=$5,
             regular_retail=$6, wholesale_price=$7, initial_price=$8,
             is_archived=FALSE, archived_at=NULL, updated_at=NOW()
         WHERE branch_id=$1 AND product_id=$2`,
        [toBranchId, destinationProductId, amount, computeHealthIndicator(amount), source.status,
         source.regular_retail, source.wholesale_price, source.initial_price ?? 0],
      );
    } else {
      await client.query(
        `INSERT INTO branch_inventory
         (branch_id, product_id, stock_quantity, health_indicator, status,
          regular_retail, wholesale_price, initial_price, is_archived, archived_at, created_at, updated_at)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,false,NULL,NOW(),NOW())`,
        [toBranchId, destinationProductId, amount, computeHealthIndicator(amount), source.status,
         source.regular_retail, source.wholesale_price, source.initial_price ?? 0],
      );
    }

    // Filled tanks go out as an exchange: the receiving branch returns its empties.
    const emptyReturn = source.status === "Filled Tank" && source.is_tradeable !== false
      ? await returnEmptyTanksForTransfer(
        {
          brand: source.brand,
          weightClass: source.weight_class,
          amount,
          fromBranchId,
          toBranchId,
          fromEmptyProductId,
          toEmptyProductId,
        },
        client,
      )
      : null;

    await client.query("COMMIT");
    const [fromProduct, toProduct] = await Promise.all([
      getProductById(productId, null, fromBranchId),
      getProductById(destinationProductId, null, toBranchId),
    ]);
    return {
      fromProduct,
      toProduct,
      quantity: amount,
      sourcePreviousStock,
      destinationPreviousStock,
      emptyReturn,
    };
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
}

export async function adjustStock(productId, delta, client, branchId = null) {
  const runner = client ? client.query.bind(client) : query;
  const product = await getProductById(productId, client, branchId);
  if (!product) throw new AppError("Product not found", 404);
  const newStock = Math.max(0, product.stock_quantity + delta);
  const health = computeHealthIndicator(newStock);
  if (!branchId) throw new AppError("Branch is required for stock adjustment", 400);
  const result = await runner(
    `UPDATE branch_inventory
     SET stock_quantity=$3, health_indicator=$4, updated_at=NOW()
     WHERE branch_id=$1 AND product_id=$2
     RETURNING *`,
    [branchId, productId, newStock, health],
  );
  if (!result.rows[0]) throw new AppError("Product not found in branch", 404);
  return result.rows[0];
}

export async function getWeeklyStockSummary(branchId = null) {
  const params = branchId ? [branchId] : [];
  const branchClause = branchId ? 'AND bi.branch_id = $1' : '';
  const result = await query(
    `SELECT p.weight_class,
            SUM(CASE WHEN bi.status = 'Filled Tank' THEN bi.stock_quantity ELSE 0 END)::int AS filled_stock,
            SUM(CASE WHEN bi.status = 'Empty Cylinder' THEN bi.stock_quantity ELSE 0 END)::int AS empty_stock
     FROM lpg_products p JOIN branch_inventory bi ON bi.product_id=p.product_id
     WHERE bi.is_archived=FALSE ${branchClause}
     GROUP BY p.weight_class ORDER BY p.weight_class ASC`, params,
  );
  return result.rows.map((row) => ({
    weight_class: row.weight_class,
    filled_stock: row.filled_stock,
    empty_stock: row.empty_stock,
    combined_volume: row.filled_stock + row.empty_stock,
  }));
}

export async function getLowStockProducts(branchId = null) {
  const params = branchId ? [branchId] : [];
  const branchClause = branchId ? 'AND bi.branch_id = $1' : '';
  const result = await query(
    `SELECT p.product_id, p.brand, p.weight_class, bi.status, bi.stock_quantity, bi.health_indicator,
            p.created_at, bi.updated_at
     FROM lpg_products p JOIN branch_inventory bi ON bi.product_id=p.product_id
     WHERE bi.is_archived = FALSE ${branchClause}
     ORDER BY p.created_at ASC, p.product_id ASC`, params,
  );

  return selectCanonicalInventoryProducts(result.rows)
    .filter((product) => ["Low Stock", "Out of Stock"].includes(product.health_indicator))
    .sort((left, right) => {
      const healthRank = left.health_indicator === "Out of Stock" ? 0 : 1;
      const otherHealthRank = right.health_indicator === "Out of Stock" ? 0 : 1;
      if (healthRank !== otherHealthRank) return healthRank - otherHealthRank;

      const weightCompare = Number(left.weight_class) - Number(right.weight_class);
      if (weightCompare !== 0) return weightCompare;

      return String(left.brand).localeCompare(String(right.brand));
    })
    .map(normalizeProduct);
}

export async function getInventoryMetrics(branchId = null) {
  const params = branchId ? [branchId] : [];
  const branchClause = branchId ? 'AND bi.branch_id = $1' : '';
  const result = await query(
    `SELECT p.product_id, p.brand, p.weight_class, bi.branch_id, bi.status, bi.stock_quantity, p.created_at
     FROM lpg_products p
     JOIN branch_inventory bi ON bi.product_id=p.product_id
     WHERE bi.is_archived = FALSE ${branchClause}
     ORDER BY p.created_at ASC, p.product_id ASC`, params,
  );

  // Pick canonical products per branch, then sum across branches. Running the
  // canonical selection over every branch at once would keep a single row per
  // brand/weight/status and drop the other branches' stock ("All Branches").
  const rowsByBranch = new Map();
  result.rows.forEach((row) => {
    const key = String(row.branch_id);
    const bucket = rowsByBranch.get(key) || [];
    bucket.push(row);
    rowsByBranch.set(key, bucket);
  });
  const canonicalProducts = Array.from(rowsByBranch.values()).flatMap(
    (branchRows) => selectCanonicalInventoryProducts(branchRows),
  );
  const totals = canonicalProducts.reduce(
    (summary, product) => {
      if (product.status === "Filled Tank") summary.total_filled += Number(product.stock_quantity || 0);
      if (product.status === "Empty Cylinder") summary.total_empty += Number(product.stock_quantity || 0);
      return summary;
    },
    { total_filled: 0, total_empty: 0 },
  );
  return totals;
}

export async function findEmptyProduct(brand, weightClass, client = null, branchId = null) {
  const runner = client ? client.query.bind(client) : query;
  const params = branchId ? [brand, weightClass, branchId] : [brand, weightClass];
  const branchClause = branchId ? 'AND bi.branch_id=$3' : '';
  const result = await runner(
    `SELECT p.*, bi.status, bi.stock_quantity, bi.health_indicator,
            bi.regular_retail, bi.wholesale_price, bi.initial_price,
            bi.is_archived, bi.archived_at, bi.updated_at
     FROM lpg_products p
     JOIN branch_inventory bi ON bi.product_id=p.product_id
     WHERE p.brand=$1 AND p.weight_class=$2
       AND bi.status='Empty Cylinder' AND bi.is_archived=FALSE ${branchClause}
     ORDER BY p.created_at ASC, p.product_id ASC`, params,
  );
  return selectCanonicalInventoryProducts(result.rows)[0] || null;
}

export async function executeTankSwap(
  { filledProductId, emptyBrand, quantity, branchId },
  client,
) {
  const filled = await getProductById(filledProductId, client, branchId);
  if (!filled) throw new AppError("Product not found", 404);
  if (filled.status !== "Filled Tank") {
    throw new AppError("Sale product must be a filled tank", 400);
  }
  if (filled.is_tradeable === false) {
    throw new AppError("This canister is not tradeable and has no tank swap", 400);
  }

  const empty = await findEmptyProduct(emptyBrand, filled.weight_class, client, branchId);
  if (!empty) throw new AppError(`No empty cylinder inventory found for ${emptyBrand} ${formatWeightLabel(filled.weight_class)}`, 400);

  await adjustStock(filledProductId, -quantity, client, branchId);
  await adjustStock(empty.product_id, quantity, client, branchId);

  return { filled, empty };
}

export async function reverseTankSwap(
  { filledProductId, emptyBrand, quantity, branchId },
  client,
) {
  const filled = await getProductById(filledProductId, client, branchId);
  if (!filled) throw new AppError("Product not found", 404);

  const empty = await findEmptyProduct(emptyBrand, filled.weight_class, client, branchId);
  if (!empty) throw new AppError(`Cannot reverse swap: no empty cylinder record for ${emptyBrand} ${formatWeightLabel(filled.weight_class)}`, 400);

  await adjustStock(filledProductId, quantity, client, branchId);
  await adjustStock(empty.product_id, -quantity, client, branchId);

  return { filled, empty };
}

export async function getBrandInventoryOverview(branchId = null) {
  const params = branchId ? [branchId] : [];
  const branchClause = branchId ? 'AND bi.branch_id = $1' : '';
  const result = await query(
    `SELECT p.brand, p.weight_class, bi.status, bi.stock_quantity, p.created_at
     FROM lpg_products p JOIN branch_inventory bi ON bi.product_id=p.product_id
     WHERE bi.is_archived = FALSE ${branchClause}
     ORDER BY p.brand ASC, p.created_at ASC, p.product_id ASC`, params,
  );

  const canonicalProducts = selectCanonicalInventoryProducts(result.rows);
  const grouped = canonicalProducts.reduce((acc, product) => {
    if (!acc[product.brand]) {
      acc[product.brand] = { brand: product.brand, total_filled: 0, total_empty: 0 };
    }

    if (product.status === "Filled Tank") {
      acc[product.brand].total_filled += Number(product.stock_quantity || 0);
    } else if (product.status === "Empty Cylinder") {
      acc[product.brand].total_empty += Number(product.stock_quantity || 0);
    }

    return acc;
  }, {});

  return Object.values(grouped).sort((a, b) => a.brand.localeCompare(b.brand));
}

async function resolveBranchId(branchId, client = null) {
  const runner = client ? client.query.bind(client) : query;
  if (branchId) {
    const result = await runner(`SELECT branch_id FROM branches WHERE branch_id=$1`, [branchId]);
    if (result.rows[0]) return String(result.rows[0].branch_id);
    throw new AppError("Branch not found", 404);
  }

  const result = await runner(
    `SELECT branch_id FROM branches
     WHERE LOWER(name)='main branch'
     ORDER BY created_at ASC LIMIT 1`,
  );
  if (result.rows[0]) return String(result.rows[0].branch_id);

  const fallback = await runner(`SELECT branch_id FROM branches ORDER BY created_at ASC LIMIT 1`);
  if (fallback.rows[0]) return String(fallback.rows[0].branch_id);
  throw new AppError("No branch available for inventory", 400);
}
