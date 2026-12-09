-- Rollback for 009_add_canister_weight_class.sql.
-- Refuses to run while Canister products (weight_class = 0) still exist,
-- so no product or sales history is silently removed.

BEGIN;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM public.lpg_products WHERE weight_class = 0) THEN
    RAISE EXCEPTION 'Canister products (weight_class = 0) exist; remove or reclassify them before rolling back.';
  END IF;
END $$;

ALTER TABLE public.lpg_products
  DROP COLUMN IF EXISTS is_tradeable;

ALTER TABLE public.lpg_products
  DROP CONSTRAINT IF EXISTS lpg_products_weight_class_check;

ALTER TABLE public.lpg_products
  ADD CONSTRAINT lpg_products_weight_class_check
  CHECK (weight_class = ANY (ARRAY[2.7, 5, 11, 22, 50]::numeric[]));

COMMIT;
