import pool, { query } from '../config/db.js';
import { AppError } from '../middleware/errorHandler.js';
import { buildExportDateFilter } from '../utils/dateFilters.js';
import { formatWeightLabel } from '../utils/constants.js';

export const PAYMENT_OPTIONS = ['Fully Paid', 'Credit'];

export async function getPaymentHistory(saleId) {
  const result = await query(
    `SELECT credit_id, sales_id, payment_option, balance_paid, date_paid
     FROM credit_history
     WHERE sales_id = $1
     ORDER BY date_paid ASC`,
    [saleId]
  );
  return result.rows;
}

export async function getTotalPaid(saleId, client = null) {
  const runner = client ? client.query.bind(client) : query;
  const result = await runner(
    `SELECT COALESCE(SUM(balance_paid), 0)::numeric AS total_paid
     FROM credit_history
     WHERE sales_id = $1`,
    [saleId]
  );
  return Number(result.rows[0].total_paid);
}

export async function getRemainingCredit(saleId, saleTotal, client = null) {
  const totalPaid = await getTotalPaid(saleId, client);
  return Number((Number(saleTotal) - totalPaid).toFixed(2));
}

export async function createPaymentRecord(
  { saleId, paymentOption, balancePaid, branchId },
  client = null
) {
  const runner = client ? client.query.bind(client) : query;
  const result = branchId
    ? await runner(
        `INSERT INTO credit_history (sales_id, payment_option, balance_paid, branch_id)
         VALUES ($1, $2, $3, $4)
         RETURNING *`,
        [saleId, paymentOption, balancePaid, branchId]
      )
    : await runner(
        `INSERT INTO credit_history (sales_id, payment_option, balance_paid, branch_id)
         SELECT $1, $2, $3, sr.branch_id
         FROM sales_records sr
         WHERE sr.sale_id = $1
         RETURNING *`,
        [saleId, paymentOption, balancePaid]
      );

  if (!result.rows[0]) throw new AppError('Sale not found', 404);
  return result.rows[0];
}

export async function createInitialCreditRecord(
  { saleId, paymentMethod, totalAmount, initialPayment = 0, branchId },
  client
) {
  if (paymentMethod === 'Fully Paid') {
    return createPaymentRecord(
      { saleId, paymentOption: 'Fully Paid', balancePaid: totalAmount, branchId },
      client
    );
  }

  const paid = Number(initialPayment) || 0;

  if (paid < 0) {
    throw new AppError('Initial payment cannot be negative', 400);
  }

  if (paid > totalAmount) {
    throw new AppError('Initial payment cannot exceed sale total', 400);
  }

  return createPaymentRecord(
  {
    saleId,
    paymentOption: 'Credit',
    balancePaid: paid,
    branchId,
  },
  client
);

  return null;
}

export async function createInstallmentPayment(saleId, amount, branchId = null) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    const saleResult = await client.query(
      `SELECT sale_id, total_amount, status, branch_id
       FROM sales_records
       WHERE sale_id = $1
         ${branchId ? 'AND branch_id = $2' : ''}`,
      branchId ? [saleId, branchId] : [saleId]
    );
    const sale = saleResult.rows[0];
    if (!sale) throw new AppError('Sale not found', 404);
    if (['Dropped', 'Archived'].includes(sale.status)) {
      throw new AppError('Cannot add payment to inactive sale', 400);
    }

    const paid = Number(amount);
    if (!paid || paid <= 0) throw new AppError('Payment amount must be greater than zero', 400);

    const remaining = await getRemainingCredit(saleId, sale.total_amount, client);
    if (remaining <= 0) throw new AppError('This sale is already fully paid', 400);
    if (paid > remaining) {
      throw new AppError(`Payment exceeds remaining balance of ${remaining.toFixed(2)}`, 400);
    }

    const record = await createPaymentRecord(
      { saleId, paymentOption: 'Credit', balancePaid: paid, branchId: sale.branch_id },
      client
    );

    await client.query('COMMIT');
    const totalPaid = await getTotalPaid(saleId);
    return {
      record,
      totalPaid,
      remainingCredit: await getRemainingCredit(saleId, sale.total_amount),
    };
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

export async function getPaymentRecordById(creditId) {
  const result = await query(
    `SELECT ch.credit_id, ch.sales_id, ch.payment_option, ch.balance_paid, ch.date_paid,
            sr.branch_id, c.name AS customer_name
     FROM credit_history ch
     JOIN sales_records sr ON sr.sale_id = ch.sales_id
     LEFT JOIN customers c ON c.customer_id = sr.customer_id AND c.branch_id = sr.branch_id
     WHERE ch.credit_id = $1`,
    [creditId],
  );
  return result.rows[0] || null;
}

export async function updatePaymentRecord(creditId, amount, date = null) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    const creditResult = await client.query(
      `SELECT credit_id, sales_id, balance_paid, payment_option, date_paid FROM credit_history WHERE credit_id = $1`,
      [creditId]
    );
    const credit = creditResult.rows[0];
    if (!credit) throw new AppError('Payment record not found', 404);

    const paid = Number(amount);
    if (!Number.isFinite(paid) || paid < 0) {
      throw new AppError('Payment amount cannot be negative', 400);
    }
    if (paid <= 0) {
      throw new AppError('Payment amount must be greater than zero', 400);
    }

    const saleResult = await client.query(
      `SELECT sale_id, total_amount, status FROM sales_records WHERE sale_id = $1`,
      [credit.sales_id]
    );
    const sale = saleResult.rows[0];
    if (!sale) throw new AppError('Sale not found', 404);
    if (['Dropped', 'Archived'].includes(sale.status)) {
      throw new AppError('Cannot update payment for inactive sale', 400);
    }

    const totalPaid = await getTotalPaid(credit.sales_id, client);
    const remaining = Number((Number(sale.total_amount) - totalPaid + Number(credit.balance_paid)).toFixed(2));
    if (paid > remaining) {
      throw new AppError(`Payment exceeds remaining balance of ${remaining.toFixed(2)}`, 400);
    }

    const dateValue = date
      ? (String(date).includes("T") ? new Date(date).toISOString() : `${date}T00:00:00.000+08:00`)
      : null;
    const updated = dateValue
      ? await client.query(
          `UPDATE credit_history
           SET balance_paid = $2,
               date_paid = $3::timestamp
           WHERE credit_id = $1
           RETURNING credit_id, sales_id, payment_option, balance_paid, date_paid`,
          [creditId, paid, new Date(dateValue).toISOString().replace("T", " ").replace("Z", "")],
        )
      : await client.query(
          `UPDATE credit_history
           SET balance_paid = $2
           WHERE credit_id = $1
           RETURNING credit_id, sales_id, payment_option, balance_paid, date_paid`,
          [creditId, paid],
        );

    await client.query('COMMIT');
    return updated.rows[0];
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

export async function deletePaymentRecord(creditId) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    const creditResult = await client.query(
      `SELECT credit_id, sales_id FROM credit_history WHERE credit_id = $1`,
      [creditId]
    );
    const credit = creditResult.rows[0];
    if (!credit) throw new AppError('Payment record not found', 404);

    await client.query(`DELETE FROM credit_history WHERE credit_id = $1`, [creditId]);

    await client.query('COMMIT');
    return { creditId, deleted: true, saleId: credit.sales_id };
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

export function sortCreditRegisterRows(rows) {
  return [...rows].sort((left, right) => {
    const leftIsPaid = String(left.credit_status || '').toLowerCase() === 'paid';
    const rightIsPaid = String(right.credit_status || '').toLowerCase() === 'paid';

    if (leftIsPaid !== rightIsPaid) {
      return leftIsPaid ? 1 : -1;
    }

    const leftDate = Date.parse(left.date_created || 0);
    const rightDate = Date.parse(right.date_created || 0);

    if (Number.isNaN(leftDate) || Number.isNaN(rightDate)) {
      return 0;
    }

    return rightDate - leftDate;
  });
}

export async function getCreditRegister(branchId = null, { period = null, startDate = null, endDate = null } = {}) {
  // Optional export period filter on the sale date. Date placeholders come
  // first; the branch placeholder is numbered after them.
  const dateFilter = period
    ? buildExportDateFilter(period, startDate, endDate, 'sr.date_created')
    : { where: '', params: [], nextIdx: 1 };
  const params = [...dateFilter.params];
  let branchClause = '';
  if (branchId) {
    branchClause = `AND sr.branch_id = $${dateFilter.nextIdx}`;
    params.push(branchId);
  }

  const result = await query(
    `SELECT
       sr.sale_id,
       sr.total_amount,
       sr.sale_quantity,
       sr.price_type,
       sr.date_created,
       sr.branch_id,
       b.name AS branch_name,
       c.customer_id,
       c.name AS customer_name,
       c.phone_number,
       ct.name AS customer_type_name,
       p.brand,
       p.weight_class,
       bi.status AS product_status,
       COALESCE(pay.total_paid, 0)::numeric AS total_paid,
       (sr.total_amount - COALESCE(pay.total_paid, 0))::numeric AS remaining_credit,
       CASE
         WHEN (sr.total_amount - COALESCE(pay.total_paid, 0)) <= 0 THEN 'Paid'
         ELSE 'Not Paid'
       END AS credit_status
     FROM sales_records sr
     JOIN customers c ON c.customer_id = sr.customer_id AND c.branch_id = sr.branch_id
     LEFT JOIN customer_type ct ON ct.customer_type_id = c.customer_type_id
     JOIN lpg_products p ON p.product_id = sr.product_id
     JOIN branch_inventory bi ON bi.branch_id = sr.branch_id AND bi.product_id = p.product_id
     INNER JOIN (
       SELECT sales_id
       FROM credit_history
       WHERE payment_option = 'Credit'
       GROUP BY sales_id
     ) credit_sales ON credit_sales.sales_id = sr.sale_id
     LEFT JOIN (
       SELECT sales_id, SUM(balance_paid) AS total_paid
       FROM credit_history
       GROUP BY sales_id
     ) pay ON pay.sales_id = sr.sale_id
     JOIN branches b ON b.branch_id = sr.branch_id
     WHERE sr.status IN ('Active', 'Finished')
       ${dateFilter.where}
       ${branchClause}`,
    params,
  );

  return sortCreditRegisterRows(result.rows).map((row) => ({
    ...row,
    total_paid: Number(row.total_paid),
    total_amount: Number(row.total_amount),
    remaining_credit: Number(row.remaining_credit),
    product_details: `${row.brand} - ${formatWeightLabel(row.weight_class)}`,
  }));
}

export async function getCreditSummary(saleId, branchId = null) {
  const result = await query(
    `SELECT
       sr.sale_id,
       sr.total_amount,
       sr.date_created,
       c.name AS customer_name,
       c.phone_number,
       ct.name AS customer_type_name,
       p.brand,
       p.weight_class,
       bi.status AS product_status,
       sr.branch_id,
       b.name AS branch_name
     FROM sales_records sr
     JOIN customers c ON c.customer_id = sr.customer_id AND c.branch_id = sr.branch_id
     JOIN lpg_products p ON p.product_id = sr.product_id
     JOIN branch_inventory bi ON bi.branch_id = sr.branch_id AND bi.product_id = p.product_id
     LEFT JOIN branches b ON b.branch_id = sr.branch_id
     LEFT JOIN customer_type ct ON ct.customer_type_id = c.customer_type_id
     WHERE sr.sale_id = $1
       ${branchId ? 'AND sr.branch_id = $2' : ''}`,
    branchId ? [saleId, branchId] : [saleId]
  );

  const sale = result.rows[0];
  if (!sale) throw new AppError('Sale not found', 404);

  const totalPaid = await getTotalPaid(saleId);
  const remainingCredit = await getRemainingCredit(saleId, sale.total_amount);
  const history = await getPaymentHistory(saleId);

  return {
    sale_id: sale.sale_id,
    branch_id: sale.branch_id,
    branch_name: sale.branch_name,
    customer_name: sale.customer_name,
    customer_type_name: sale.customer_type_name,
    phone_number: sale.phone_number,
    product_details: `${sale.brand} - ${formatWeightLabel(sale.weight_class)}`,
    total_cost: Number(sale.total_amount),
    total_paid: totalPaid,
    remaining_credit: remainingCredit,
    credit_status: remainingCredit <= 0 ? 'Paid' : 'Not Paid',
    payment_history: history.map((h) => ({
      ...h,
      balance_paid: Number(h.balance_paid),
    })),
  };
}

export async function deleteCreditHistoryForSale(saleId, client) {
  const runner = client.query.bind(client);
  await runner(`DELETE FROM credit_history WHERE sales_id = $1`, [saleId]);
}

