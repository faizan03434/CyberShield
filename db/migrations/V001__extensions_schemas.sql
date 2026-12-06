-- =============================================================================
-- V001 · Extensions & Schemas
-- =============================================================================
-- Design notes:
--   • All CyberShield objects live in the "cs" schema to avoid polluting
--     the default "public" namespace and to make GRANT/REVOKE scoping clean.
--   • pgcrypto is required for gen_random_uuid() (UUIDs on network_event,
--     alerts, etc.) and for the SHA-256 hash chain in audit_log.
--   • pg_stat_statements ships with PostgreSQL 17; CREATE EXTENSION registers
--     its view. Requires pg_stat_statements in shared_preload_libraries
--     (already set in postgresql.conf on most installs; skip if not available).
--   • pgaudit is NOT installed on Windows PostgreSQL — omitted here.
--     The cs.audit_log table provides our own application-level audit trail
--     with SHA-256 hash chain, which is what the project demonstrates.
-- =============================================================================

-- ── Extensions ────────────────────────────────────────────────────────────────

CREATE EXTENSION IF NOT EXISTS pgcrypto;           -- gen_random_uuid(), digest()

-- pg_stat_statements may need shared_preload_libraries; skip gracefully.
DO $$
BEGIN
    CREATE EXTENSION IF NOT EXISTS pg_stat_statements;
EXCEPTION WHEN OTHERS THEN
    RAISE NOTICE 'pg_stat_statements not available (needs shared_preload_libraries) — skipping.';
END;
$$;

-- ── Application schema ────────────────────────────────────────────────────────

-- "cs" (CyberShield) is the single namespace for all project objects.
-- Separating it from public prevents accidental collision with PostGIS,
-- pg_trgm, or other extensions that install into public by default.
CREATE SCHEMA IF NOT EXISTS cs;

-- Set the default search path for super-user sessions during migrations.
-- Individual roles get explicit search_path grants in db/roles/.
SET search_path = cs, public;

-- ── Status / enum types ───────────────────────────────────────────────────────

-- Defined early so downstream tables can reference them without forward deps.

-- Alert lifecycle:  OPEN → ACKNOWLEDGED → CLOSED  (or OPEN → FALSE_POSITIVE)
CREATE TYPE cs.alert_status AS ENUM (
    'OPEN',
    'ACKNOWLEDGED',
    'CLOSED',
    'FALSE_POSITIVE'
);

-- Audit action categories (application-level audit_log uses these).
CREATE TYPE cs.audit_action AS ENUM (
    'LOGIN',
    'LOGOUT',
    'SELECT',
    'INSERT',
    'UPDATE',
    'DELETE',
    'DDL',
    'GRANT',
    'REVOKE',
    'OTHER'
);

COMMENT ON TYPE cs.alert_status IS
    'Lifecycle states for a security alert. FALSE_POSITIVE retains the row for '
    'evaluation metrics rather than hard-deleting it.';

COMMENT ON TYPE cs.audit_action IS
    'Coarse action category stored in audit_log. Mirrors pgaudit log classes '
    'but implemented at application level via cs.audit_log hash chain.';
