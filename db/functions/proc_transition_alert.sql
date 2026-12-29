-- =============================================================================
-- proc_transition_alert.sql
-- Stored procedure: cs.transition_alert(alert_id, new_status, actor)
-- =============================================================================
-- Atomically:
--   1. Validates the requested status transition against the allowed FSM.
--   2. Updates cs.alert (status + lifecycle timestamps).
--   3. Writes one row to cs.audit_log via fn_audit_log_insert()
--      (which chains the SHA-256 hash through the BEFORE INSERT trigger).
--   4. Writes one row to cs.record_history with before/after snapshots
--      (in addition to the automatic trigger already on cs.alert, this
--      explicit write carries the actor name supplied by the caller rather
--      than relying on current_user, which may be a service account).
--
-- All four steps execute within the caller's transaction.  If any step fails
-- the entire transaction rolls back — the alert, audit, and history tables
-- remain consistent.
--
-- Allowed transitions (alert_status FSM):
--   OPEN            → ACKNOWLEDGED
--   OPEN            → CLOSED
--   OPEN            → FALSE_POSITIVE
--   ACKNOWLEDGED    → CLOSED
--   ACKNOWLEDGED    → FALSE_POSITIVE
--   ACKNOWLEDGED    → OPEN         (re-open)
--   CLOSED          → OPEN         (re-open after new evidence)
--   FALSE_POSITIVE  → OPEN         (re-evaluate)
--
-- Parameters:
--   p_alert_id      UUID of the alert to transition.
--   p_new_status    Target cs.alert_status value.
--   p_actor         Application username initiating the change (for audit).
--   p_note          Optional free-text resolution note (stored on alert).
-- =============================================================================

SET search_path = cs, public;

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
