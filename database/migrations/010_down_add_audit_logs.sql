-- Rollback for 010_add_audit_logs.sql. Drops all recorded audit history.

BEGIN;

DROP TABLE IF EXISTS public.audit_logs;

COMMIT;
