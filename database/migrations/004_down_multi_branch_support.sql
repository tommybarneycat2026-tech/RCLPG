-- Rollback for 004_add_multi_branch_support.sql
-- Assumes Main Branch is the source branch for restoring catalog fields.

BEGIN;

ALTER TABLE public.credit_history DROP CONSTRAINT IF EXISTS credit_history_branch_sale_fk;
ALTER TABLE public.sales_records DROP CONSTRAINT IF EXISTS sales_records_branch_empty_tank_fk;
ALTER TABLE public.sales_records DROP CONSTRAINT IF EXISTS sales_records_branch_product_fk;
ALTER TABLE public.sales_records DROP CONSTRAINT IF EXISTS sales_records_branch_customer_fk;
ALTER TABLE public.sales_records DROP CONSTRAINT IF EXISTS sales_records_branch_sale_unique;
ALTER TABLE public.customers DROP CONSTRAINT IF EXISTS customers_branch_customer_unique;
ALTER TABLE public.credit_history DROP CONSTRAINT IF EXISTS credit_history_branch_fk;
ALTER TABLE public.expenses DROP CONSTRAINT IF EXISTS expenses_branch_fk;
ALTER TABLE public.sales_records DROP CONSTRAINT IF EXISTS sales_records_branch_fk;
ALTER TABLE public.customers DROP CONSTRAINT IF EXISTS customers_branch_fk;
ALTER TABLE public.admins DROP CONSTRAINT IF EXISTS admins_branch_fk;

ALTER TABLE public.lpg_products
  ADD COLUMN IF NOT EXISTS stock_quantity int,
  ADD COLUMN IF NOT EXISTS health_indicator text,
  ADD COLUMN IF NOT EXISTS status text,
  ADD COLUMN IF NOT EXISTS regular_retail numeric,
  ADD COLUMN IF NOT EXISTS wholesale_price numeric,
  ADD COLUMN IF NOT EXISTS initial_price numeric,
  ADD COLUMN IF NOT EXISTS updated_at timestamp,
  ADD COLUMN IF NOT EXISTS is_archived boolean DEFAULT false,
  ADD COLUMN IF NOT EXISTS archived_at timestamp;

DO $$
DECLARE default_branch_id uuid;
BEGIN
  SELECT branch_id INTO default_branch_id FROM public.branches WHERE name='Main Branch' LIMIT 1;

  UPDATE public.lpg_products p SET
    stock_quantity = bi.stock_quantity,
    health_indicator = bi.health_indicator,
    status = bi.status,
    regular_retail = bi.regular_retail,
    wholesale_price = bi.wholesale_price,
    initial_price = bi.initial_price,
    updated_at = bi.updated_at,
    is_archived = bi.is_archived,
    archived_at = bi.archived_at
  FROM public.branch_inventory bi
  WHERE bi.branch_id = default_branch_id AND bi.product_id = p.product_id;

END $$;

DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema='public' AND table_name='credit_history' AND column_name='balance_paid'
  ) THEN
    ALTER TABLE public.credit_history RENAME COLUMN balance_paid TO balence_paid;
  END IF;
END $$;

DROP TABLE IF EXISTS public.branch_inventory;

ALTER TABLE public.customers DROP COLUMN IF EXISTS branch_id;
ALTER TABLE public.sales_records DROP COLUMN IF EXISTS branch_id;
ALTER TABLE public.credit_history DROP COLUMN IF EXISTS branch_id;
ALTER TABLE public.expenses DROP COLUMN IF EXISTS branch_id;
ALTER TABLE public.admins DROP COLUMN IF EXISTS branch_id;

DROP TABLE IF EXISTS public.branches;

COMMIT;
