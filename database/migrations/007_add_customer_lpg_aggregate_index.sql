CREATE INDEX IF NOT EXISTS idx_sales_records_branch_customer
  ON public.sales_records (branch_id, customer_id);
