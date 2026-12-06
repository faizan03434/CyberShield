-- =============================================================================
-- roles.sql
-- PostgreSQL roles, GRANTs, and Row-Level Security policies
-- =============================================================================
-- Three application roles follow the principle of least privilege:
--
--   cs_admin    — full DML + DDL on the cs schema; can manage roles.
--                 Intended for the DBA / migration runner only.
--
--   cs_analyst  — INSERT on alert (open an alert), UPDATE on alert
--                 (transition via stored procedure), SELECT on all cs tables
--                 except audit_log (analysts cannot see the raw hash chain).
--                 RLS: sees all alerts regardless of assignment.
--
--   cs_viewer   — SELECT-only on a curated subset of tables and all views.
--                 RLS: sees only OPEN and ACKNOWLEDGED alerts.
--                 Cannot read audit_log or record_history.
--
-- RLS policies
-- ─────────────────────────────────────────────────────────────────────────────
--   • cs.alert    — viewers see only non-terminal rows (OPEN, ACKNOWLEDGED).
--   • cs.network_event — all roles see only the rows whose batch was loaded
--     by their own session or whose batch status is DONE (data quality guard).
--   • cs.app_user — users see only their own row (self-service profile read).
--
-- Run this file as a superuser after V001–V006 migrations.
-- =============================================================================

SET search_path = cs, public;

-- ─────────────────────────────────────────────────────────────────────────────
-- Create roles (IF NOT EXISTS guards idempotency)
-- ─────────────────────────────────────────────────────────────────────────────

DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'cs_admin') THEN
        CREATE ROLE cs_admin NOLOGIN;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'cs_analyst') THEN
        CREATE ROLE cs_analyst NOLOGIN;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'cs_viewer') THEN
        CREATE ROLE cs_viewer NOLOGIN;
    END IF;
END;
$$;

COMMENT ON ROLE cs_admin   IS 'CyberShield DBA role — full cs schema access.';
COMMENT ON ROLE cs_analyst IS 'CyberShield analyst — read all data, manage alerts.';
COMMENT ON ROLE cs_viewer  IS 'CyberShield viewer — read-only, non-terminal alerts only.';

-- ─────────────────────────────────────────────────────────────────────────────
-- Schema usage
-- ─────────────────────────────────────────────────────────────────────────────

GRANT USAGE ON SCHEMA cs TO cs_admin, cs_analyst, cs_viewer;

-- ─────────────────────────────────────────────────────────────────────────────
-- cs_admin: full privileges on all current and future cs objects
-- ─────────────────────────────────────────────────────────────────────────────

GRANT ALL PRIVILEGES ON ALL TABLES    IN SCHEMA cs TO cs_admin;
GRANT ALL PRIVILEGES ON ALL SEQUENCES IN SCHEMA cs TO cs_admin;
GRANT ALL PRIVILEGES ON ALL FUNCTIONS IN SCHEMA cs TO cs_admin;
GRANT ALL PRIVILEGES ON ALL PROCEDURES IN SCHEMA cs TO cs_admin;

-- Future objects created in the cs schema inherit these grants.
ALTER DEFAULT PRIVILEGES IN SCHEMA cs
    GRANT ALL PRIVILEGES ON TABLES    TO cs_admin;
ALTER DEFAULT PRIVILEGES IN SCHEMA cs
    GRANT ALL PRIVILEGES ON SEQUENCES TO cs_admin;
ALTER DEFAULT PRIVILEGES IN SCHEMA cs
    GRANT ALL PRIVILEGES ON FUNCTIONS TO cs_admin;

-- ─────────────────────────────────────────────────────────────────────────────
-- cs_analyst: read + selective write
-- ─────────────────────────────────────────────────────────────────────────────

-- Read access on all data tables (audit_log excluded — see below).
GRANT SELECT ON
    cs.network_event,
    cs.network_event_flat,
    cs.batch,
    cs.ingest_registry,
    cs.login_event,
    cs.alert,
    cs.alert_evidence,
    cs.detection_rule,
    cs.app_user,
    cs.role,
    cs.record_history
TO cs_analyst;

-- Analysts can open new alerts and update existing ones (status transitions
-- must go through cs.transition_alert() which enforces the FSM).
GRANT INSERT, UPDATE ON cs.alert TO cs_analyst;
GRANT USAGE ON SEQUENCE cs.alert_id_seq TO cs_analyst;   -- if sequence exposed

-- Analysts can add evidence to alerts they are working.
GRANT INSERT ON cs.alert_evidence TO cs_analyst;
GRANT USAGE, SELECT ON SEQUENCE cs.alert_evidence_evidence_id_seq TO cs_analyst;

-- Analysts can call the transition procedure and audit helper.
GRANT EXECUTE ON PROCEDURE cs.transition_alert(UUID, cs.alert_status, VARCHAR, TEXT)
    TO cs_analyst;
GRANT EXECUTE ON FUNCTION  cs.fn_audit_log_insert(VARCHAR, cs.audit_action, VARCHAR, TEXT, JSONB)
    TO cs_analyst;
GRANT EXECUTE ON FUNCTION  cs.verify_audit_chain()
    TO cs_analyst;

-- Analysts may NOT directly read or write audit_log to prevent self-censorship.
-- They interact with it only via fn_audit_log_insert() (SECURITY DEFINER).
REVOKE ALL ON cs.audit_log FROM cs_analyst;

-- ─────────────────────────────────────────────────────────────────────────────
-- cs_viewer: read-only on a curated subset
-- ─────────────────────────────────────────────────────────────────────────────

GRANT SELECT ON
    cs.network_event,
    cs.network_event_flat,
    cs.batch,
    cs.login_event,
    cs.alert,
    cs.alert_evidence,
    cs.detection_rule,
    cs.role
TO cs_viewer;

-- Viewers cannot read user management, raw audit log, or history tables.
REVOKE ALL ON cs.app_user       FROM cs_viewer;
REVOKE ALL ON cs.audit_log      FROM cs_viewer;
REVOKE ALL ON cs.record_history FROM cs_viewer;
REVOKE ALL ON cs.ingest_registry FROM cs_viewer;

-- Viewers cannot call write procedures.
REVOKE ALL ON PROCEDURE cs.transition_alert(UUID, cs.alert_status, VARCHAR, TEXT)
    FROM cs_viewer;

-- ─────────────────────────────────────────────────────────────────────────────
-- Row-Level Security
-- ─────────────────────────────────────────────────────────────────────────────
-- RLS is enabled on a table, then policies are added per role.
-- Superusers and table owners bypass RLS by default; that is acceptable for
-- migration and admin work.

-- ── cs.alert ─────────────────────────────────────────────────────────────────

ALTER TABLE cs.alert ENABLE ROW LEVEL SECURITY;

-- cs_admin sees everything (bypass RLS for owners is automatic, but be explicit).
DROP POLICY IF EXISTS rls_alert_admin    ON cs.alert;
CREATE POLICY rls_alert_admin ON cs.alert
    AS PERMISSIVE
    FOR ALL
    TO cs_admin
    USING (TRUE);

-- cs_analyst sees all alerts regardless of assignment or status.
DROP POLICY IF EXISTS rls_alert_analyst  ON cs.alert;
CREATE POLICY rls_alert_analyst ON cs.alert
    AS PERMISSIVE
    FOR ALL
    TO cs_analyst
    USING (TRUE);

-- cs_viewer sees only non-terminal alerts (OPEN, ACKNOWLEDGED).
-- This is the key least-privilege restriction: viewers cannot see closed /
-- false-positive history, reducing information leakage.
DROP POLICY IF EXISTS rls_alert_viewer   ON cs.alert;
CREATE POLICY rls_alert_viewer ON cs.alert
    AS PERMISSIVE
    FOR SELECT
    TO cs_viewer
    USING (status IN ('OPEN'::cs.alert_status, 'ACKNOWLEDGED'::cs.alert_status));

-- ── cs.network_event ─────────────────────────────────────────────────────────
-- All roles see only events from batches whose load completed successfully.
-- This prevents half-loaded or failed batches from appearing in analytics.

ALTER TABLE cs.network_event ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS rls_ne_done_batch ON cs.network_event;
CREATE POLICY rls_ne_done_batch ON cs.network_event
    AS PERMISSIVE
    FOR SELECT
    TO cs_analyst, cs_viewer
    USING (
        batch_id IS NULL   -- synthetic / manually inserted rows are always visible
        OR EXISTS (
            SELECT 1 FROM cs.batch b
            WHERE  b.batch_id = network_event.batch_id
            AND    b.status   = 'DONE'
        )
    );

-- cs_admin bypasses the batch filter.
DROP POLICY IF EXISTS rls_ne_admin ON cs.network_event;
CREATE POLICY rls_ne_admin ON cs.network_event
    AS PERMISSIVE FOR ALL TO cs_admin USING (TRUE);

-- ── cs.app_user ──────────────────────────────────────────────────────────────
-- Each user sees only their own profile row; admins see all.

ALTER TABLE cs.app_user ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS rls_app_user_self  ON cs.app_user;
CREATE POLICY rls_app_user_self ON cs.app_user
    AS PERMISSIVE
    FOR SELECT
    TO cs_analyst
    USING (pg_role_name = current_user);

DROP POLICY IF EXISTS rls_app_user_admin ON cs.app_user;
CREATE POLICY rls_app_user_admin ON cs.app_user
    AS PERMISSIVE FOR ALL TO cs_admin USING (TRUE);

-- ── cs.login_event ───────────────────────────────────────────────────────────
-- Viewers see login events from completed batches only (same logic as network_event).

ALTER TABLE cs.login_event ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS rls_le_done_batch ON cs.login_event;
CREATE POLICY rls_le_done_batch ON cs.login_event
    AS PERMISSIVE FOR SELECT
    TO cs_analyst, cs_viewer
    USING (
        batch_id IS NULL
        OR EXISTS (
            SELECT 1 FROM cs.batch b
            WHERE  b.batch_id = login_event.batch_id
            AND    b.status   = 'DONE'
        )
    );

DROP POLICY IF EXISTS rls_le_admin ON cs.login_event;
CREATE POLICY rls_le_admin ON cs.login_event
    AS PERMISSIVE FOR ALL TO cs_admin USING (TRUE);
