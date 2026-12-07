BEGIN;

CREATE TABLE IF NOT EXISTS public.customer_type (
  customer_type_id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL UNIQUE,
  created_at timestamp DEFAULT now()
);

INSERT INTO public.customer_type (name)
VALUES
  ('Household'),
  ('Retailer / Store'),
  ('Laundry Shop'),
  ('Restaurant / Eatery'),
  ('Business / Office'),
  ('Other')
ON CONFLICT (name) DO NOTHING;

ALTER TABLE public.customers
  ADD COLUMN IF NOT EXISTS customer_type_id uuid NULL;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'customers_customer_type_fk'
      AND conrelid = 'public.customers'::regclass
  ) THEN
    ALTER TABLE public.customers
      ADD CONSTRAINT customers_customer_type_fk
      FOREIGN KEY (customer_type_id)
      REFERENCES public.customer_type(customer_type_id)
      ON DELETE RESTRICT;
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_customers_customer_type_id
  ON public.customers (customer_type_id);

COMMIT;
