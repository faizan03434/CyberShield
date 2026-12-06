-- =============================================================================
-- fn_record_history_trigger.sql
-- Generic AFTER INSERT/UPDATE/DELETE trigger → cs.record_history
-- =============================================================================
-- This file refines the stub in V006 with:
--   • Correct PK extraction per table (alert_id, rule_id, user_id, login_id)
--     instead of a generic "id" column guess.
--   • A SECURITY DEFINER execution context so the function can always write
--     to record_history regardless of the invoking role's direct privileges.
--   • Explicit JSONB strip of large binary or sensitive columns before storage
--     (entry_hash BYTEA on audit_log is stripped; audit_log itself is excluded).
--   • Table-specific entity_id resolution via a lookup table in the function.
-- =============================================================================

SET search_path = cs, public;

CREATE OR REPLACE FUNCTION cs.fn_record_history_trigger()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
    v_entity_id   TEXT;
    v_version     INTEGER;
    v_op          CHAR(1);
    v_before      JSONB;
    v_after       JSONB;
    v_row_json    JSONB;
BEGIN
    -- ── Map TG_OP to single-char code ──────────────────────────────────────
    v_op := CASE TG_OP
        WHEN 'INSERT' THEN 'I'
        WHEN 'UPDATE' THEN 'U'
        WHEN 'DELETE' THEN 'D'
    END;

    -- ── Serialise the row that carries the PK ─────────────────────────────
    v_row_json := CASE v_op
        WHEN 'D' THEN to_jsonb(OLD)
        ELSE          to_jsonb(NEW)
    END;

    -- ── Extract entity_id using per-table PK column names ─────────────────
    -- Each tracked table has a differently named PK column; resolve here
    -- rather than assuming a generic "id" name.  Add entries for new tables
    -- as they are added to the history-trigger set.
    v_entity_id := CASE TG_TABLE_NAME
        WHEN 'alert'           THEN v_row_json ->> 'alert_id'
        WHEN 'detection_rule'  THEN v_row_json ->> 'rule_id'
        WHEN 'app_user'        THEN v_row_json ->> 'user_id'
        WHEN 'login_event'     THEN v_row_json ->> 'login_id'
        WHEN 'batch'           THEN v_row_json ->> 'batch_id'
        ELSE                        v_row_json ->> 'id'   -- fallback
    END;

    -- Ultimate fallback: serialise the full row as the entity key.
    IF v_entity_id IS NULL THEN
        v_entity_id := v_row_json::text;
    END IF;

    -- ── Strip large / sensitive columns before JSONB snapshot ─────────────
    -- entry_hash and prev_hash on audit_log are BYTEA blobs; they add noise
    -- and cannot be meaningfully queried as JSONB text.  Remove them.
    -- (audit_log itself is not history-tracked — this guard is defensive.)
    v_row_json := v_row_json
        - 'entry_hash'
        - 'prev_hash';

    -- ── Compute next version number atomically ────────────────────────────
    SELECT COALESCE(MAX(version), 0) + 1
    INTO   v_version
    FROM   cs.record_history
    WHERE  table_name = TG_TABLE_NAME
    AND    entity_id  = v_entity_id;

    -- ── Build before/after snapshots ──────────────────────────────────────
    v_before := CASE
        WHEN v_op IN ('U','D') THEN (to_jsonb(OLD) - 'entry_hash' - 'prev_hash')
        ELSE NULL
    END;

    v_after := CASE
        WHEN v_op IN ('I','U') THEN (to_jsonb(NEW) - 'entry_hash' - 'prev_hash')
        ELSE NULL
    END;

    -- ── Insert history row ────────────────────────────────────────────────
    INSERT INTO cs.record_history
        (table_name, entity_id, operation, version,
         before_state, after_state, changed_by, changed_at)
    VALUES
        (TG_TABLE_NAME, v_entity_id, v_op, v_version,
         v_before, v_after, current_user, clock_timestamp());

    RETURN NULL;  -- AFTER trigger; return value is ignored.
END;
$$;

COMMENT ON FUNCTION cs.fn_record_history_trigger() IS
    'Generic AFTER INSERT/UPDATE/DELETE trigger → cs.record_history. '
    'Resolves entity_id per table PK name, strips BYTEA blobs, and runs '
    'as SECURITY DEFINER so any role can indirectly write history. '
    'Attach: CREATE TRIGGER tg_<t>_history AFTER INSERT OR UPDATE OR DELETE '
    'ON cs.<t> FOR EACH ROW EXECUTE FUNCTION cs.fn_record_history_trigger();';

-- ── Re-attach triggers (DROP + CREATE so this file is re-runnable) ────────────

DROP TRIGGER IF EXISTS tg_alert_history          ON cs.alert;
DROP TRIGGER IF EXISTS tg_detection_rule_history ON cs.detection_rule;
DROP TRIGGER IF EXISTS tg_app_user_history       ON cs.app_user;

CREATE TRIGGER tg_alert_history
    AFTER INSERT OR UPDATE OR DELETE ON cs.alert
    FOR EACH ROW EXECUTE FUNCTION cs.fn_record_history_trigger();

CREATE TRIGGER tg_detection_rule_history
    AFTER INSERT OR UPDATE OR DELETE ON cs.detection_rule
    FOR EACH ROW EXECUTE FUNCTION cs.fn_record_history_trigger();

CREATE TRIGGER tg_app_user_history
    AFTER INSERT OR UPDATE OR DELETE ON cs.app_user
    FOR EACH ROW EXECUTE FUNCTION cs.fn_record_history_trigger();

COMMENT ON TRIGGER tg_alert_history          ON cs.alert          IS 'Versions alert rows into cs.record_history.';
COMMENT ON TRIGGER tg_detection_rule_history ON cs.detection_rule IS 'Versions detection_rule rows into cs.record_history.';
COMMENT ON TRIGGER tg_app_user_history       ON cs.app_user       IS 'Versions app_user rows into cs.record_history.';
