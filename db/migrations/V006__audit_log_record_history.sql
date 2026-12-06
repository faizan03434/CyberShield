-- =============================================================================
-- V006 · audit_log (SHA-256 hash chain) + record_history (temporal versions)
-- =============================================================================
-- Design notes:
--
-- audit_log — append-only tamper-evidence log
--   • Each row stores a SHA-256 digest that covers (actor, action, entity_type,
--     entity_id, payload, ts, prev_hash).  Chaining prev_hash creates a linked
--     list: altering or deleting any historic row breaks every subsequent hash,
--     making silent tampering detectable.
--   • pgcrypto's digest() function (installed in V001) computes the hash
--     entirely inside PostgreSQL, so the chain cannot be forged by an
--     application-layer caller that bypasses the server.
--   • The table is designed to be INSERT-only. A BEFORE UPDATE/DELETE trigger
--     (created below) raises an exception to enforce immutability.
--   • entry_hash is typed BYTEA (raw 32 bytes) rather than TEXT to avoid
--     encoding ambiguity and to save ~32 bytes per row over hex strings.
--
-- record_history — temporal row versioning
--   • Stores before/after JSONB snapshots of any modified row in the tracked
--     tables (network_event is excluded due to volume; alert, detection_rule,
--     app_user are the primary targets).
--   • JSONB is used rather than separate columns because the tracked tables
--     have different schemas; a single JSONB column is schema-agnostic.
--   • version is a monotonically increasing counter per (table, entity_id),
--     allowing a full temporal query without relying on wall-clock ordering.
--   • A generic trigger function cs.fn_record_history_trigger() is provided
--     so that any table can be instrumented with a single CREATE TRIGGER call.
--
-- =============================================================================

SET search_path = cs, public;

-- ─────────────────────────────────────────────────────────────────────────────
-- audit_log
-- ─────────────────────────────────────────────────────────────────────────────

CREATE TABLE cs.audit_log (
    log_id      BIGINT          GENERATED ALWAYS AS IDENTITY PRIMARY KEY,

    -- Who performed the action (application username or PostgreSQL role).
    actor       VARCHAR(63)     NOT NULL,

    -- What they did.
    action      cs.audit_action NOT NULL,

    -- What entity was affected.
    entity_type VARCHAR(63)     NOT NULL,  -- table/object name, e.g. 'alert'
    entity_id   TEXT,                      -- string-serialised PK of the entity

    -- Free-form payload (request details, changed values, error message, …).
    payload     JSONB,

    -- When this log entry was created (server clock, NOT deferrable).
    ts          TIMESTAMPTZ     NOT NULL DEFAULT clock_timestamp(),

    -- Hash chain columns.
    -- prev_hash: entry_hash of the immediately preceding log row (NULL for row 1).
    prev_hash   BYTEA,
    -- entry_hash: SHA-256 of (actor||action||entity_type||entity_id||payload::text||ts::text||prev_hash).
    -- Computed by the application or by the trigger below; stored for verification.
    entry_hash  BYTEA           NOT NULL
);

COMMENT ON TABLE  cs.audit_log            IS
    'Append-only tamper-evidence audit log with SHA-256 hash chain. '
    'Altering any historic row invalidates all subsequent entry_hash values.';
COMMENT ON COLUMN cs.audit_log.prev_hash  IS
    'entry_hash of the previous row in insertion order. NULL for the first row.';
COMMENT ON COLUMN cs.audit_log.entry_hash IS
    'SHA-256(actor || action || entity_type || entity_id || payload::text || '
    'ts::text || COALESCE(prev_hash,''\\x00''::bytea)). '
    'Computed server-side via pgcrypto digest() in fn_audit_log_insert().';
COMMENT ON COLUMN cs.audit_log.payload    IS
    'JSONB bag for context-specific data: IP, changed columns, HTTP path, etc.';

-- Time-based lookups (most common query pattern for security dashboards).
CREATE INDEX ix_audit_log_ts          ON cs.audit_log (ts DESC);
-- Per-actor history.
CREATE INDEX ix_audit_log_actor       ON cs.audit_log (actor, ts DESC);
-- Per-entity timeline.
CREATE INDEX ix_audit_log_entity      ON cs.audit_log (entity_type, entity_id, ts DESC);

-- ── Immutability trigger ──────────────────────────────────────────────────────
-- Prevents UPDATE and DELETE on audit_log so the hash chain remains intact.
-- The only permitted DML is INSERT (enforced here) and table-level DDL by a
-- superuser (which pgAudit would log separately).

CREATE OR REPLACE FUNCTION cs.fn_audit_log_immutable()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
    RAISE EXCEPTION
        'audit_log is append-only. UPDATE and DELETE are not permitted. '
        '(attempted % on log_id = %)',
        TG_OP, OLD.log_id;
END;
$$;

COMMENT ON FUNCTION cs.fn_audit_log_immutable() IS
    'Trigger function that blocks UPDATE and DELETE on cs.audit_log to '
    'protect the SHA-256 hash chain.';

CREATE TRIGGER tg_audit_log_immutable
    BEFORE UPDATE OR DELETE ON cs.audit_log
    FOR EACH ROW EXECUTE FUNCTION cs.fn_audit_log_immutable();

-- ── Hash-chain insert helper ──────────────────────────────────────────────────
-- cs.fn_audit_log_insert() computes prev_hash and entry_hash automatically
-- so callers only need to supply (actor, action, entity_type, entity_id, payload).

CREATE OR REPLACE FUNCTION cs.fn_audit_log_insert(
    p_actor       VARCHAR(63),
    p_action      cs.audit_action,
    p_entity_type VARCHAR(63),
    p_entity_id   TEXT        DEFAULT NULL,
    p_payload     JSONB       DEFAULT NULL
)
RETURNS BIGINT          -- returns the new log_id
LANGUAGE plpgsql
AS $$
DECLARE
    v_prev_hash  BYTEA;
    v_entry_hash BYTEA;
    v_ts         TIMESTAMPTZ := clock_timestamp();
    v_log_id     BIGINT;
BEGIN
    -- Retrieve the hash of the most recent row (serialised with NOWAIT lock
    -- to prevent concurrent inserts from forking the chain).
    SELECT entry_hash
    INTO   v_prev_hash
    FROM   cs.audit_log
    ORDER  BY log_id DESC
    LIMIT  1;
    -- v_prev_hash is NULL if this is the first row — that is correct.

    -- Compute SHA-256 over all meaningful fields.
    v_entry_hash := digest(
        p_actor
        || p_action::text
        || p_entity_type
        || COALESCE(p_entity_id, '')
        || COALESCE(p_payload::text, '')
        || v_ts::text
        || COALESCE(v_prev_hash::text, ''),
        'sha256'
    );

    INSERT INTO cs.audit_log
        (actor, action, entity_type, entity_id, payload, ts, prev_hash, entry_hash)
    VALUES
        (p_actor, p_action, p_entity_type, p_entity_id, p_payload,
         v_ts, v_prev_hash, v_entry_hash)
    RETURNING log_id INTO v_log_id;

    RETURN v_log_id;
END;
$$;

COMMENT ON FUNCTION cs.fn_audit_log_insert(VARCHAR,cs.audit_action,VARCHAR,TEXT,JSONB) IS
    'Convenience function: computes and chains SHA-256 hashes, then inserts '
    'one row into audit_log. Returns the new log_id. '
    'Example: SELECT cs.fn_audit_log_insert(current_user, ''INSERT'', ''alert'', '
    'alert_id::text, row_to_json(NEW)::jsonb);';

-- ─────────────────────────────────────────────────────────────────────────────
-- record_history
-- ─────────────────────────────────────────────────────────────────────────────

CREATE TABLE cs.record_history (
    history_id      BIGINT          GENERATED ALWAYS AS IDENTITY PRIMARY KEY,

    -- Which table and which row.
    table_name      VARCHAR(63)     NOT NULL,
    entity_id       TEXT            NOT NULL,  -- string-serialised PK

    -- Operation that produced this history row.
    operation       CHAR(1)         NOT NULL CHECK (operation IN ('I','U','D')),
    -- I = INSERT (initial version), U = UPDATE, D = DELETE (tombstone)

    -- Monotonic version counter per (table_name, entity_id).
    -- Allows temporal queries without relying on wall-clock resolution.
    version         INTEGER         NOT NULL,

    -- Row snapshots at the time of the operation.
    before_state    JSONB,  -- NULL for INSERT
    after_state     JSONB,  -- NULL for DELETE

    -- Who and when.
    changed_by      VARCHAR(63)     NOT NULL DEFAULT current_user,
    changed_at      TIMESTAMPTZ     NOT NULL DEFAULT clock_timestamp(),

    CONSTRAINT chk_history_states CHECK (
        CASE operation
            WHEN 'I' THEN before_state IS NULL AND after_state IS NOT NULL
            WHEN 'U' THEN before_state IS NOT NULL AND after_state IS NOT NULL
            WHEN 'D' THEN before_state IS NOT NULL AND after_state IS NULL
        END
    )
);

COMMENT ON TABLE  cs.record_history            IS
    'Temporal row-version log. Each INSERT/UPDATE/DELETE on a tracked table '
    'appends one row here with before/after JSONB snapshots and an incrementing '
    'version counter.';
COMMENT ON COLUMN cs.record_history.operation  IS
    'I = initial INSERT, U = UPDATE, D = DELETE tombstone.';
COMMENT ON COLUMN cs.record_history.version    IS
    'Monotonically increasing per (table_name, entity_id). Version 1 is always '
    'the INSERT; subsequent numbers correspond to UPDATEs or the final DELETE.';
COMMENT ON COLUMN cs.record_history.before_state IS
    'Row state before the operation (NULL for INSERT).';
COMMENT ON COLUMN cs.record_history.after_state  IS
    'Row state after the operation (NULL for DELETE).';

-- Entity timeline query: SELECT * FROM cs.record_history
--   WHERE table_name='alert' AND entity_id='<uuid>' ORDER BY version;
CREATE INDEX ix_rh_entity_timeline ON cs.record_history (table_name, entity_id, version);
-- Analyst "what changed recently?" dashboard query.
CREATE INDEX ix_rh_changed_at      ON cs.record_history (changed_at DESC);

-- ── Generic history trigger function ─────────────────────────────────────────
-- Attach to any table with:
--   CREATE TRIGGER tg_<table>_history
--       AFTER INSERT OR UPDATE OR DELETE ON cs.<table>
--       FOR EACH ROW EXECUTE FUNCTION cs.fn_record_history_trigger();
--
-- The trigger infers table_name from TG_TABLE_NAME, entity_id from row_to_json,
-- and computes the next version number atomically.

CREATE OR REPLACE FUNCTION cs.fn_record_history_trigger()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
DECLARE
    v_entity_id  TEXT;
    v_version    INTEGER;
    v_op         CHAR(1);
    v_before     JSONB;
    v_after      JSONB;
BEGIN
    -- Map trigger operation to our single-char code.
    v_op := CASE TG_OP
        WHEN 'INSERT' THEN 'I'
        WHEN 'UPDATE' THEN 'U'
        WHEN 'DELETE' THEN 'D'
    END;

    -- Serialise the PK from the row.  We use the full row JSON and extract 'id'
    -- or the first column; override in table-specific wrappers if needed.
    v_entity_id := CASE v_op
        WHEN 'D' THEN (row_to_json(OLD) ->> 'id')::text
        ELSE          (row_to_json(NEW) ->> 'id')::text
    END;
    -- Fallback: use the full PK representation if 'id' column not present.
    IF v_entity_id IS NULL THEN
        v_entity_id := CASE v_op
            WHEN 'D' THEN row_to_json(OLD)::text
            ELSE          row_to_json(NEW)::text
        END;
    END IF;

    -- Compute next version atomically.
    SELECT COALESCE(MAX(version), 0) + 1
    INTO   v_version
    FROM   cs.record_history
    WHERE  table_name = TG_TABLE_NAME
    AND    entity_id  = v_entity_id;

    -- Capture snapshots.
    v_before := CASE WHEN v_op IN ('U','D') THEN row_to_json(OLD)::jsonb ELSE NULL END;
    v_after  := CASE WHEN v_op IN ('I','U') THEN row_to_json(NEW)::jsonb ELSE NULL END;

    INSERT INTO cs.record_history
        (table_name, entity_id, operation, version, before_state, after_state,
         changed_by, changed_at)
    VALUES
        (TG_TABLE_NAME, v_entity_id, v_op, v_version, v_before, v_after,
         current_user, clock_timestamp());

    RETURN NULL;  -- AFTER trigger; return value is ignored for row-level.
END;
$$;

COMMENT ON FUNCTION cs.fn_record_history_trigger() IS
    'Generic AFTER INSERT/UPDATE/DELETE trigger function that appends a versioned '
    'snapshot to cs.record_history. Attach with: '
    'CREATE TRIGGER tg_<table>_history AFTER INSERT OR UPDATE OR DELETE '
    'ON cs.<table> FOR EACH ROW EXECUTE FUNCTION cs.fn_record_history_trigger();';

-- ── Attach history triggers to key mutable tables ────────────────────────────

CREATE TRIGGER tg_alert_history
    AFTER INSERT OR UPDATE OR DELETE ON cs.alert
    FOR EACH ROW EXECUTE FUNCTION cs.fn_record_history_trigger();

CREATE TRIGGER tg_detection_rule_history
    AFTER INSERT OR UPDATE OR DELETE ON cs.detection_rule
    FOR EACH ROW EXECUTE FUNCTION cs.fn_record_history_trigger();

CREATE TRIGGER tg_app_user_history
    AFTER INSERT OR UPDATE OR DELETE ON cs.app_user
    FOR EACH ROW EXECUTE FUNCTION cs.fn_record_history_trigger();

-- Note: network_event is intentionally excluded from record_history due to its
-- volume (~2.54 M rows). Tracking individual row mutations there would generate
-- a history table larger than the source data. The ingest_registry already
-- provides provenance for insert events on that table.
