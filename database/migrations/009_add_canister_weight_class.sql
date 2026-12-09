-- Adds the "Canister" weight class and the per-product "Tradeable" flag.
--
-- Canister is stored as weight_class = 0 so the existing numeric weight
-- column, grouping, ordering and kg arithmetic keep working unchanged; the
-- application renders weight_class 0 as "Canister".
--
-- is_tradeable controls the filled-to-empty tank swap on a sale:
--   TRUE  -> current swap behavior (customer trades in an empty)
--   FALSE -> no swap; only the filled stock is deducted
-- Every existing product keeps the swap (DEFAULT TRUE).
--
-- Rollback: 009_down_add_canister_weight_class.sql

BEGIN;

ALTER TABLE public.lpg_products
  DROP CONSTRAINT IF EXISTS lpg_products_weight_class_check;

ALTER TABLE public.lpg_products
  ADD CONSTRAINT lpg_products_weight_class_check
  CHECK (weight_class = ANY (ARRAY[0, 2.7, 5, 11, 22, 50]::numeric[]));

ALTER TABLE public.lpg_products
  ADD COLUMN IF NOT EXISTS is_tradeable boolean NOT NULL DEFAULT TRUE;

COMMIT;
