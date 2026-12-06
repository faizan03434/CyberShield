-- =============================================================================
-- V008 · Add password_hash column to cs.app_user
-- =============================================================================
-- Adds bcrypt password storage. Existing seeded users (admin/analyst/viewer)
-- keep NULL hash — the API falls back to the demo password "Password1!" for
-- those rows so existing logins keep working until a real password is set.
-- =============================================================================

SET search_path = cs, public;

ALTER TABLE cs.app_user
    ADD COLUMN IF NOT EXISTS password_hash TEXT DEFAULT NULL;

COMMENT ON COLUMN cs.app_user.password_hash IS
    'BCrypt hash of the user password. NULL = use legacy demo password fallback.';
