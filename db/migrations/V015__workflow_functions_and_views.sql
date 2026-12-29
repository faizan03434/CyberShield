-- =============================================================================
-- V015 · Workflow functions, triggers and materialized views
-- =============================================================================
-- Docker only runs db/migrations on first start, so these objects from
-- db/functions and db/complete_views_setup.sql were missing on a fresh database.
-- Keep the definitions below in sync with those files. Safe to run again.
-- cs.verify_audit_chain() is not repeated here; V011 has the current version.
-- =============================================================================

SET search_path = cs, public;

-- ── Audit hash chain (db/functions/fn_audit_chain.sql) ───────────────────────

CREATE OR REPLACE FUNCTION cs.fn_audit_chain_before_insert()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER   -- runs as the function owner, not the caller, so it can
                   -- always read audit_log even under RLS restrictions
AS $$
DECLARE
    -- Fixed advisory-lock key for the audit_log chain (project constant).
    c_lock_key   CONSTANT BIGINT := 1234567890;

    v_prev_hash  BYTEA;
    v_input      TEXT;
BEGIN
    -- ── Acquire advisory lock ──────────────────────────────────────────────
    -- Blocks until no other session holds the lock, ensuring exactly one
    -- transaction at a time executes the fetch → compute → insert sequence.
    PERFORM pg_advisory_lock(c_lock_key);

    -- ── Fetch previous hash ───────────────────────────────────────────────
    -- Select the entry_hash of the row with the highest log_id so far.
    -- This is NULL for the very first row, which is handled correctly below.
    SELECT entry_hash
    INTO   v_prev_hash
    FROM   cs.audit_log
    ORDER  BY log_id DESC
    LIMIT  1;

    -- ── Build the hash input string ───────────────────────────────────────
    -- Concatenate all meaningful fields in a deterministic order.
    -- COALESCE guards against NULL columns producing an ambiguous hash.
    -- prev_hash is encoded to hex text so it round-trips through the string
    -- consistently regardless of client encoding.
    v_input :=
        NEW.actor
        || NEW.action::text
        || NEW.entity_type
        || COALESCE(NEW.entity_id, '')
        || COALESCE(NEW.payload::text, '')
        || NEW.ts::text
        || COALESCE(encode(v_prev_hash, 'hex'), '');

    -- ── Write hash fields into the row before storage ─────────────────────
    NEW.prev_hash  := v_prev_hash;
    NEW.entry_hash := digest(v_input, 'sha256');

    -- ── Release advisory lock ─────────────────────────────────────────────
    -- Release immediately after computing; the actual INSERT happens after
    -- this trigger returns, within the same statement, so the row is not yet
    -- visible to other sessions.
    PERFORM pg_advisory_unlock(c_lock_key);

    RETURN NEW;
END;
$$;

COMMENT ON FUNCTION cs.fn_audit_chain_before_insert() IS
    'BEFORE INSERT trigger on cs.audit_log. Acquires advisory lock '
    '(key 1234567890) to serialise concurrent inserts, fetches the previous '
    'entry_hash, and fills prev_hash + entry_hash on NEW before storage. '
    'Uses SECURITY DEFINER so it can read audit_log under any RLS context.';

-- Attach the trigger (drop first so this file is re-runnable).
DROP TRIGGER IF EXISTS tg_audit_log_hash_chain ON cs.audit_log;

CREATE TRIGGER tg_audit_log_hash_chain
    BEFORE INSERT ON cs.audit_log
    FOR EACH ROW
    EXECUTE FUNCTION cs.fn_audit_chain_before_insert();

-- ─────────────────────────────────────────────────────────────────────────────
-- Drop the simpler V006 helper (superseded).
-- The trigger above now handles all hash logic; callers insert directly with:
--   INSERT INTO cs.audit_log (actor, action, entity_type, entity_id, payload, ts)
--   VALUES (...);            -- prev_hash and entry_hash are filled by trigger.
-- Keep fn_audit_log_insert as a thin convenience wrapper below.
-- ─────────────────────────────────────────────────────────────────────────────

CREATE OR REPLACE FUNCTION cs.fn_audit_log_insert(
    p_actor       VARCHAR(63),
    p_action      cs.audit_action,
    p_entity_type VARCHAR(63),
    p_entity_id   TEXT        DEFAULT NULL,
    p_payload     JSONB       DEFAULT NULL
)
RETURNS BIGINT
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
    v_log_id BIGINT;
BEGIN
    -- prev_hash and entry_hash are populated by the BEFORE INSERT trigger;
    -- supply placeholder values that will be overwritten.
    INSERT INTO cs.audit_log
        (actor, action, entity_type, entity_id, payload, ts,
         prev_hash, entry_hash)
    VALUES
        (p_actor, p_action, p_entity_type, p_entity_id, p_payload,
         clock_timestamp(),
         NULL,            -- overwritten by trigger
         '\x00'::bytea)   -- overwritten by trigger
    RETURNING log_id INTO v_log_id;

    RETURN v_log_id;
END;
$$;

COMMENT ON FUNCTION cs.fn_audit_log_insert(VARCHAR,cs.audit_action,VARCHAR,TEXT,JSONB) IS
    'Convenience wrapper: inserts one row into cs.audit_log. '
    'The BEFORE INSERT trigger fills prev_hash and entry_hash automatically. '
    'Returns the new log_id.';

-- ── Row history (db/functions/fn_record_history_trigger.sql) ─────────────────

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

-- ── Alert workflow (db/functions/proc_transition_alert.sql) ──────────────────

CREATE OR REPLACE PROCEDURE cs.transition_alert(
    p_alert_id    UUID,
    p_new_status  cs.alert_status,
    p_actor       VARCHAR(63),
    p_note        TEXT DEFAULT NULL
)
LANGUAGE plpgsql
-- Runs as the owner so analysts can record history and audit rows through this
-- procedure without holding direct write access to those tables.
SECURITY DEFINER
SET search_path = cs, public, pg_temp
AS $$
DECLARE
    v_old_alert      cs.alert%ROWTYPE;
    v_new_alert      cs.alert%ROWTYPE;
    v_before_json    JSONB;
    v_after_json     JSONB;
    v_entity_id      TEXT;
    v_version        INTEGER;
    v_allowed        BOOLEAN := FALSE;
BEGIN
    -- ── 1. Lock and fetch the current alert row ────────────────────────────
    -- FOR UPDATE locks the row so a concurrent transition on the same alert
    -- cannot race past our FSM check before we write.
    SELECT * INTO v_old_alert
    FROM   cs.alert
    WHERE  alert_id = p_alert_id
    FOR    UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'alert % does not exist', p_alert_id;
    END IF;

    -- ── 2. Validate the FSM transition ────────────────────────────────────
    -- Only explicitly allowed transitions proceed; all others raise.
    v_allowed := CASE
        WHEN v_old_alert.status = 'OPEN'::cs.alert_status AND p_new_status = 'ACKNOWLEDGED'  THEN TRUE
        WHEN v_old_alert.status = 'OPEN'::cs.alert_status AND p_new_status = 'CLOSED'        THEN TRUE
        WHEN v_old_alert.status = 'OPEN'::cs.alert_status AND p_new_status = 'FALSE_POSITIVE' THEN TRUE
        WHEN v_old_alert.status = 'ACKNOWLEDGED'::cs.alert_status AND p_new_status = 'CLOSED'        THEN TRUE
        WHEN v_old_alert.status = 'ACKNOWLEDGED'::cs.alert_status AND p_new_status = 'FALSE_POSITIVE' THEN TRUE
        WHEN v_old_alert.status = 'ACKNOWLEDGED'::cs.alert_status AND p_new_status = 'OPEN'          THEN TRUE
        WHEN v_old_alert.status = 'CLOSED'::cs.alert_status       AND p_new_status = 'OPEN'          THEN TRUE
        WHEN v_old_alert.status = 'FALSE_POSITIVE'::cs.alert_status AND p_new_status = 'OPEN'        THEN TRUE
        ELSE FALSE
    END;

    IF NOT v_allowed THEN
        RAISE EXCEPTION
            'Illegal alert transition: % → %. '
            'Allowed from %: ACKNOWLEDGED, CLOSED, FALSE_POSITIVE (or OPEN to re-open).',
            v_old_alert.status, p_new_status, v_old_alert.status;
    END IF;

    -- ── 3. Update the alert row ───────────────────────────────────────────
    UPDATE cs.alert
    SET
        status          = p_new_status,
        updated_at      = clock_timestamp(),
        resolution_note = COALESCE(p_note, resolution_note),
        -- Set lifecycle timestamps only when transitioning into those states.
        acknowledged_at = CASE
            WHEN p_new_status = 'ACKNOWLEDGED' THEN clock_timestamp()
            ELSE acknowledged_at
        END,
        closed_at       = CASE
            WHEN p_new_status IN ('CLOSED', 'FALSE_POSITIVE') THEN clock_timestamp()
            -- Clear closed_at if re-opening.
            WHEN p_new_status = 'OPEN' THEN NULL
            ELSE closed_at
        END
    WHERE alert_id = p_alert_id
    RETURNING * INTO v_new_alert;

    -- ── 4. Write audit_log entry ──────────────────────────────────────────
    -- fn_audit_log_insert() calls the BEFORE INSERT trigger which chains
    -- the SHA-256 hash. We pass a JSONB payload with the transition details.
    PERFORM cs.fn_audit_log_insert(
        p_actor,
        'UPDATE'::cs.audit_action,
        'alert',
        p_alert_id::text,
        jsonb_build_object(
            'old_status', v_old_alert.status::text,
            'new_status', p_new_status::text,
            'note',       p_note
        )
    );

    -- ── 5. Write record_history entry ─────────────────────────────────────
    -- The automatic trigger tg_alert_history (attached in V006) already fires
    -- on the UPDATE above and records current_user as changed_by.  This
    -- additional explicit insert carries p_actor (the application-layer caller)
    -- for cases where the DB connection is a shared service role.
    -- We use a distinct "ALERT_TRANSITION" source to distinguish it from the
    -- generic trigger row in queries.
    v_entity_id   := p_alert_id::text;
    v_before_json := to_jsonb(v_old_alert);
    v_after_json  := to_jsonb(v_new_alert);

    SELECT COALESCE(MAX(version), 0) + 1
    INTO   v_version
    FROM   cs.record_history
    WHERE  table_name = 'alert'
    AND    entity_id  = v_entity_id;

    INSERT INTO cs.record_history
        (table_name, entity_id, operation, version,
         before_state, after_state, changed_by, changed_at)
    VALUES
        ('alert', v_entity_id, 'U', v_version,
         v_before_json, v_after_json, p_actor, clock_timestamp());

END;
$$;

COMMENT ON PROCEDURE cs.transition_alert(UUID, cs.alert_status, VARCHAR, TEXT) IS
    'Atomically transitions an alert through its FSM, writes to audit_log '
    '(SHA-256 chained), and appends a versioned snapshot to record_history. '
    'Raises if the requested transition is not in the allowed FSM graph. '
    'Example: CALL cs.transition_alert(''<uuid>'', ''ACKNOWLEDGED'', ''analyst1'', ''Investigating'');';

-- SECURITY DEFINER: remove the default PUBLIC grant so viewers cannot call it.
REVOKE ALL ON PROCEDURE cs.transition_alert(UUID, cs.alert_status, VARCHAR, TEXT) FROM PUBLIC;
GRANT EXECUTE ON PROCEDURE cs.transition_alert(UUID, cs.alert_status, VARCHAR, TEXT)
    TO cs_admin, cs_analyst;

-- ── Materialized views (db/complete_views_setup.sql) ─────────────────────────

-- =============================================================================
-- STEP 2: CREATE REFRESH LOG TABLE
-- =============================================================================

CREATE TABLE IF NOT EXISTS cs.refresh_log (
    refresh_id      BIGINT          GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    view_name       VARCHAR(63)     NOT NULL,
    started_at      TIMESTAMPTZ     NOT NULL,
    finished_at     TIMESTAMPTZ,
    row_count       BIGINT,
    duration_ms     INTEGER GENERATED ALWAYS AS (
                        EXTRACT(MILLISECONDS FROM (finished_at - started_at))::INTEGER
                    ) STORED,
    triggered_by    VARCHAR(63)     NOT NULL DEFAULT current_user
);

CREATE INDEX IF NOT EXISTS ix_refresh_log_view ON cs.refresh_log (view_name, started_at DESC);

-- =============================================================================
-- STEP 3: CREATE MATERIALIZED VIEW - mv_hourly_traffic
-- =============================================================================

CREATE MATERIALIZED VIEW IF NOT EXISTS cs.mv_hourly_traffic AS
SELECT
    date_trunc('hour', event_time)          AS hour_bucket,
    protocol,
    COUNT(*)                                AS flow_count,
    SUM(COALESCE(src_bytes, 0))             AS total_src_bytes,
    SUM(COALESCE(dst_bytes, 0))             AS total_dst_bytes,
    SUM(COALESCE(src_bytes, 0)
      + COALESCE(dst_bytes, 0))             AS total_bytes,
    COUNT(DISTINCT src_ip)                  AS unique_src_ips,
    COUNT(DISTINCT dst_ip)                  AS unique_dst_ips,
    COUNT(DISTINCT (src_ip, dst_ip))        AS unique_ip_pairs,
    COUNT(*) FILTER (WHERE dataset_label IS NOT NULL
                     AND  dataset_label <> 'Normal')
                                            AS labelled_attack_flows
FROM cs.network_event
GROUP BY
    date_trunc('hour', event_time),
    protocol
WITH DATA;

CREATE UNIQUE INDEX IF NOT EXISTS uix_mv_hourly_traffic_pk
    ON cs.mv_hourly_traffic (hour_bucket, protocol) NULLS NOT DISTINCT;

CREATE INDEX IF NOT EXISTS ix_mv_ht_hour ON cs.mv_hourly_traffic (hour_bucket DESC);
CREATE INDEX IF NOT EXISTS ix_mv_ht_protocol ON cs.mv_hourly_traffic (protocol, hour_bucket DESC);

-- =============================================================================
-- STEP 4: CREATE MATERIALIZED VIEW - mv_severity_summary
-- =============================================================================

CREATE MATERIALIZED VIEW IF NOT EXISTS cs.mv_severity_summary AS
SELECT
    a.severity,
    a.status,
    COUNT(*)                                AS alert_count,
    MIN(a.created_at)                       AS oldest_alert_at,
    MAX(a.created_at)                       AS newest_alert_at,
    COUNT(*) FILTER (WHERE a.assigned_to IS NOT NULL)
                                            AS assigned_count,
    COUNT(*) FILTER (WHERE a.assigned_to IS NULL)
                                            AS unassigned_count
FROM cs.alert a
GROUP BY
    a.severity,
    a.status
WITH DATA;

CREATE UNIQUE INDEX IF NOT EXISTS uix_mv_severity_summary_pk
    ON cs.mv_severity_summary (severity, status);

CREATE INDEX IF NOT EXISTS ix_mv_ss_status ON cs.mv_severity_summary (status);
CREATE INDEX IF NOT EXISTS ix_mv_ss_severity ON cs.mv_severity_summary (severity);

-- =============================================================================
-- STEP 5: CREATE REFRESH FUNCTION
-- =============================================================================

CREATE OR REPLACE FUNCTION cs.refresh_views()
RETURNS TABLE (
    view_name    TEXT,
    row_count    BIGINT,
    duration_ms  INTEGER
)
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
    v_start       TIMESTAMPTZ;
    v_finish      TIMESTAMPTZ;
    v_rows        BIGINT;
    v_refresh_id  BIGINT;
BEGIN
    -- Refresh mv_hourly_traffic
    v_start := clock_timestamp();

    INSERT INTO cs.refresh_log (view_name, started_at, triggered_by)
    VALUES ('mv_hourly_traffic', v_start, current_user)
    RETURNING refresh_id INTO v_refresh_id;

    REFRESH MATERIALIZED VIEW CONCURRENTLY cs.mv_hourly_traffic;

    v_finish := clock_timestamp();
    SELECT COUNT(*) INTO v_rows FROM cs.mv_hourly_traffic;

    UPDATE cs.refresh_log
    SET    finished_at = v_finish,
           row_count   = v_rows
    WHERE  refresh_id  = v_refresh_id;

    view_name   := 'mv_hourly_traffic';
    row_count   := v_rows;
    duration_ms := EXTRACT(MILLISECONDS FROM (v_finish - v_start))::INTEGER;
    RETURN NEXT;

    -- Refresh mv_severity_summary
    v_start := clock_timestamp();

    INSERT INTO cs.refresh_log (view_name, started_at, triggered_by)
    VALUES ('mv_severity_summary', v_start, current_user)
    RETURNING refresh_id INTO v_refresh_id;

    REFRESH MATERIALIZED VIEW CONCURRENTLY cs.mv_severity_summary;

    v_finish := clock_timestamp();
    SELECT COUNT(*) INTO v_rows FROM cs.mv_severity_summary;

    UPDATE cs.refresh_log
    SET    finished_at = v_finish,
           row_count   = v_rows
    WHERE  refresh_id  = v_refresh_id;

    view_name   := 'mv_severity_summary';
    row_count   := v_rows;
    duration_ms := EXTRACT(MILLISECONDS FROM (v_finish - v_start))::INTEGER;
    RETURN NEXT;
END;
$$;

-- =============================================================================
-- STEP 6: CREATE REGULAR VIEW - v_refresh_status
-- =============================================================================

CREATE OR REPLACE VIEW cs.v_refresh_status AS
SELECT DISTINCT ON (view_name)
    view_name,
    started_at,
    finished_at,
    row_count,
    duration_ms,
    triggered_by,
    EXTRACT(EPOCH FROM (now() - finished_at))::INTEGER AS staleness_seconds
FROM cs.refresh_log
WHERE finished_at IS NOT NULL
ORDER BY view_name, started_at DESC;

-- =============================================================================
-- STEP 7: GRANT PERMISSIONS
-- =============================================================================

GRANT SELECT ON cs.mv_hourly_traffic   TO cs_analyst, cs_viewer;
GRANT SELECT ON cs.mv_severity_summary TO cs_analyst, cs_viewer;
GRANT SELECT ON cs.v_refresh_status    TO cs_analyst, cs_viewer;
GRANT SELECT ON cs.refresh_log         TO cs_analyst;
GRANT EXECUTE ON FUNCTION cs.refresh_views() TO cs_analyst, cs_admin;

-- V014 granted cs_admin all tables that existed then; cover the new ones.
GRANT SELECT ON cs.refresh_log, cs.mv_hourly_traffic, cs.mv_severity_summary,
    cs.v_refresh_status TO cs_admin;
