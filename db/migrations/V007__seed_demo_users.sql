-- =============================================================================
-- V007 · Demo user seed
-- =============================================================================
-- Inserts three application users, one per role, for local development and
-- demo purposes.  Password verification is handled by the API (fixed demo
-- password "Password1!" in AuthController.cs — never use in production).
--
-- role_id reference (seeded in V002):
--   1 = admin   2 = analyst   3 = readonly  (viewer)
-- =============================================================================

SET search_path = cs, public;

INSERT INTO cs.app_user (username, email, role_id, pg_role_name, is_active)
VALUES
    ('admin',    'admin@cybershield.local',    1, 'cs_admin',    TRUE),
    ('analyst',  'analyst@cybershield.local',  2, 'cs_analyst',  TRUE),
    ('viewer',   'viewer@cybershield.local',   3, 'cs_viewer',   TRUE)
ON CONFLICT (username) DO NOTHING;
