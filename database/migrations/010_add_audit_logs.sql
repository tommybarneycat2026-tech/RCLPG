-- Audit log of user actions (sales, customers, expenses, credit payments,
-- inventory, report downloads, staff and branch management).
-- Rows are append-only. Actor name/username/role are snapshotted so the
-- history stays readable after a staff account is renamed or deleted.

BEGIN;

CREATE TABLE IF NOT EXISTS public.audit_logs (
  audit_id bigserial PRIMARY KEY,
  created_at timestamptz NOT NULL DEFAULT now(),
  actor_id uuid NULL,
  actor_name text NULL,
  actor_username text NULL,
  actor_role text NULL,
  branch_id uuid NULL REFERENCES public.branches(branch_id) ON DELETE SET NULL,
  module text NOT NULL,
  action text NOT NULL,
  entity_id text NULL,
  description text NOT NULL,
  details jsonb NULL,
  ip_address text NULL
);

CREATE INDEX IF NOT EXISTS idx_audit_logs_created_at ON public.audit_logs (created_at DESC);
CREATE INDEX IF NOT EXISTS idx_audit_logs_branch_id ON public.audit_logs (branch_id);
CREATE INDEX IF NOT EXISTS idx_audit_logs_module_action ON public.audit_logs (module, action);
CREATE INDEX IF NOT EXISTS idx_audit_logs_actor_id ON public.audit_logs (actor_id);

COMMIT;
