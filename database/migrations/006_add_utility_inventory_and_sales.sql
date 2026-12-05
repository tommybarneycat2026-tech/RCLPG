-- Utility catalog and branch-scoped utility inventory/sales
CREATE TABLE IF NOT EXISTS utilities (
  utility_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL UNIQUE,
  created_at TIMESTAMP DEFAULT NOW()
);

INSERT INTO utilities (name)
VALUES
  ('Single burner'),
  ('Double burner'),
  ('Gasul'),
  ('ette Burner'),
  ('Hose 1.5m'),
  ('Hose 2.0m'),
  ('Regulator without gauge'),
  ('Regulator with gauge'),
  ('Regulator with gauge and pressure valve')
ON CONFLICT (name) DO NOTHING;

CREATE TABLE IF NOT EXISTS branch_utility_inventory (
  branch_id UUID NOT NULL REFERENCES branches(branch_id) ON DELETE CASCADE,
  utility_id UUID NOT NULL REFERENCES utilities(utility_id) ON DELETE CASCADE,
  stock_quantity INTEGER NOT NULL DEFAULT 0 CHECK (stock_quantity >= 0),
  original_price NUMERIC NOT NULL DEFAULT 0,
  retail_price NUMERIC NOT NULL DEFAULT 0,
  is_archived BOOLEAN NOT NULL DEFAULT FALSE,
  archived_at TIMESTAMP,
  created_at TIMESTAMP DEFAULT NOW(),
  updated_at TIMESTAMP,
  PRIMARY KEY (branch_id, utility_id)
);

CREATE INDEX IF NOT EXISTS idx_branch_utility_inventory_branch ON branch_utility_inventory(branch_id);

INSERT INTO branch_utility_inventory (branch_id, utility_id, stock_quantity)
SELECT b.branch_id, u.utility_id, 0
FROM branches b
CROSS JOIN utilities u
ON CONFLICT (branch_id, utility_id) DO NOTHING;

CREATE TABLE IF NOT EXISTS utility_sales (
  utility_sale_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  branch_id UUID NOT NULL REFERENCES branches(branch_id) ON DELETE CASCADE,
  utility_id UUID NOT NULL,
  customer_id UUID,
  customer_name TEXT,
  sale_quantity INTEGER NOT NULL CHECK (sale_quantity > 0),
  unit_price NUMERIC NOT NULL,
  total_amount NUMERIC NOT NULL,
  date_created TIMESTAMP DEFAULT NOW(),
  date_updated TIMESTAMP,
  CONSTRAINT fk_utility_sale_inventory
    FOREIGN KEY (branch_id, utility_id)
    REFERENCES branch_utility_inventory(branch_id, utility_id),
  CONSTRAINT fk_utility_sale_customer
    FOREIGN KEY (branch_id, customer_id)
    REFERENCES customers(branch_id, customer_id)
);

CREATE INDEX IF NOT EXISTS idx_utility_sales_branch ON utility_sales(branch_id);
