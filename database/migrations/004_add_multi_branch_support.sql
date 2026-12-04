-- Multi-branch support for RCLPG Inventory System
-- Safe/forward migration for existing installations.

BEGIN;

CREATE TABLE IF NOT EXISTS public.branches (
  branch_id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL UNIQUE,
  location text,
  status text NOT NULL DEFAULT 'active',
  created_at timestamp DEFAULT now()
);

INSERT INTO public.branches (name, location, status)
VALUES ('Main Branch', NULL, 'active')
ON CONFLICT (name) DO NOTHING;

DO $$
DECLARE
  default_branch_id uuid;
BEGIN
  SELECT branch_id INTO default_branch_id
  FROM public.branches
  WHERE name = 'Main Branch'
  LIMIT 1;

  ALTER TABLE public.customers ADD COLUMN IF NOT EXISTS branch_id uuid;
  ALTER TABLE public.sales_records ADD COLUMN IF NOT EXISTS branch_id uuid;
  ALTER TABLE public.credit_history ADD COLUMN IF NOT EXISTS branch_id uuid;
  ALTER TABLE public.expenses ADD COLUMN IF NOT EXISTS branch_id uuid;
  ALTER TABLE public.admins ADD COLUMN IF NOT EXISTS branch_id uuid;

  UPDATE public.customers SET branch_id = default_branch_id WHERE branch_id IS NULL;
  UPDATE public.sales_records SET branch_id = default_branch_id WHERE branch_id IS NULL;
  UPDATE public.credit_history SET branch_id = default_branch_id WHERE branch_id IS NULL;
  UPDATE public.expenses SET branch_id = default_branch_id WHERE branch_id IS NULL;
  UPDATE public.admins
     SET branch_id = CASE
       WHEN lower(role) IN ('administrator', 'admin', 'owner', 'super-admin', 'superadmin') THEN NULL
       ELSE default_branch_id
     END
   WHERE branch_id IS NULL;
END $$;

ALTER TABLE public.customers
  ALTER COLUMN branch_id SET NOT NULL;
ALTER TABLE public.sales_records
  ALTER COLUMN branch_id SET NOT NULL;
ALTER TABLE public.credit_history
  ALTER COLUMN branch_id SET NOT NULL;
ALTER TABLE public.expenses
  ALTER COLUMN branch_id SET NOT NULL;

ALTER TABLE public.customers
  ADD CONSTRAINT customers_branch_fk FOREIGN KEY (branch_id) REFERENCES public.branches(branch_id);
ALTER TABLE public.sales_records
  ADD CONSTRAINT sales_records_branch_fk FOREIGN KEY (branch_id) REFERENCES public.branches(branch_id);
ALTER TABLE public.credit_history
  ADD CONSTRAINT credit_history_branch_fk FOREIGN KEY (branch_id) REFERENCES public.branches(branch_id);
ALTER TABLE public.expenses
  ADD CONSTRAINT expenses_branch_fk FOREIGN KEY (branch_id) REFERENCES public.branches(branch_id);
ALTER TABLE public.admins
  ADD CONSTRAINT admins_branch_fk FOREIGN KEY (branch_id) REFERENCES public.branches(branch_id);

CREATE TABLE IF NOT EXISTS public.branch_inventory (
  branch_id uuid NOT NULL REFERENCES public.branches(branch_id),
  product_id text NOT NULL,
  stock_quantity int NOT NULL DEFAULT 0,
  health_indicator text,
  status text,
  regular_retail numeric,
  wholesale_price numeric,
  initial_price numeric,
  is_archived boolean NOT NULL DEFAULT false,
  archived_at timestamp,
  created_at timestamp DEFAULT now(),
  updated_at timestamp DEFAULT now(),
  PRIMARY KEY (branch_id, product_id)
);

ALTER TABLE public.branch_inventory
  ADD CONSTRAINT branch_inventory_product_fk
  FOREIGN KEY (product_id) REFERENCES public.lpg_products(product_id);

INSERT INTO public.branch_inventory (
  branch_id, product_id, stock_quantity, health_indicator, status,
  regular_retail, wholesale_price, initial_price, is_archived, archived_at,
  created_at, updated_at
)
SELECT
  b.branch_id, p.product_id,
  COALESCE(p.stock_quantity, 0), p.health_indicator, p.status,
  p.regular_retail, p.wholesale_price, p.initial_price,
  COALESCE(p.is_archived, false), p.archived_at,
  COALESCE(p.created_at, now()), COALESCE(p.updated_at, now())
FROM public.branches b
CROSS JOIN public.lpg_products p
WHERE b.name = 'Main Branch'
ON CONFLICT (branch_id, product_id) DO NOTHING;

DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema='public' AND table_name='credit_history' AND column_name='balence_paid'
  ) THEN
    ALTER TABLE public.credit_history RENAME COLUMN balence_paid TO balance_paid;
  END IF;
END $$;

ALTER TABLE public.customers
  ADD CONSTRAINT customers_branch_customer_unique UNIQUE (branch_id, customer_id);
ALTER TABLE public.sales_records
  ADD CONSTRAINT sales_records_branch_sale_unique UNIQUE (branch_id, sale_id);

ALTER TABLE public.sales_records
  ADD CONSTRAINT sales_records_branch_customer_fk
  FOREIGN KEY (branch_id, customer_id)
  REFERENCES public.customers(branch_id, customer_id);

ALTER TABLE public.sales_records
  ADD CONSTRAINT sales_records_branch_product_fk
  FOREIGN KEY (branch_id, product_id)
  REFERENCES public.branch_inventory(branch_id, product_id);

ALTER TABLE public.sales_records
  ADD CONSTRAINT sales_records_branch_empty_tank_fk
  FOREIGN KEY (branch_id, empty_tank_product_id)
  REFERENCES public.branch_inventory(branch_id, product_id);

ALTER TABLE public.credit_history
  ADD CONSTRAINT credit_history_branch_sale_fk
  FOREIGN KEY (branch_id, sales_id)
  REFERENCES public.sales_records(branch_id, sale_id);

CREATE INDEX IF NOT EXISTS idx_customers_branch_id ON public.customers(branch_id);
CREATE INDEX IF NOT EXISTS idx_sales_records_branch_id ON public.sales_records(branch_id);
CREATE INDEX IF NOT EXISTS idx_credit_history_branch_id ON public.credit_history(branch_id);
CREATE INDEX IF NOT EXISTS idx_expenses_branch_id ON public.expenses(branch_id);
CREATE INDEX IF NOT EXISTS idx_branch_inventory_branch_id ON public.branch_inventory(branch_id);

ALTER TABLE public.lpg_products
  DROP COLUMN IF EXISTS stock_quantity,
  DROP COLUMN IF EXISTS health_indicator,
  DROP COLUMN IF EXISTS status,
  DROP COLUMN IF EXISTS regular_retail,
  DROP COLUMN IF EXISTS wholesale_price,
  DROP COLUMN IF EXISTS initial_price,
  DROP COLUMN IF EXISTS updated_at,
  DROP COLUMN IF EXISTS is_archived,
  DROP COLUMN IF EXISTS archived_at;

COMMIT;

-- DOWN / ROLLBACK (run manually; PostgreSQL tools may support executing as a separate script)
-- BEGIN;
-- ALTER TABLE public.lpg_products ADD COLUMN IF NOT EXISTS stock_quantity int;
-- ... copy Main Branch inventory back ...
-- DROP branch/composite constraints and branch_id columns in reverse.
