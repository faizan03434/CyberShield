-- Qualify audit_log references inside the set-returning verifier. Its OUT
-- column names otherwise collide with unqualified log_id references.
SET search_path = cs, public;

CREATE OR REPLACE FUNCTION cs.verify_audit_chain()
RETURNS TABLE (
    log_id BIGINT,
    ts TIMESTAMPTZ,
    actor VARCHAR(63),
    action cs.audit_action,
    entity_type VARCHAR(63),
    entity_id TEXT,
    stored_hash TEXT,
    computed_hash TEXT,
    verdict TEXT
)
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
    r cs.audit_log%ROWTYPE;
    v_input TEXT;
    v_computed_hash BYTEA;
    v_previous_hash BYTEA;
    v_verdict TEXT;
BEGIN
    FOR r IN SELECT current_row.* FROM cs.audit_log AS current_row ORDER BY current_row.log_id ASC
    LOOP
        v_input := r.actor || r.action::text || r.entity_type
            || COALESCE(r.entity_id, '') || COALESCE(r.payload::text, '')
            || r.ts::text || COALESCE(encode(r.prev_hash, 'hex'), '');
        v_computed_hash := digest(v_input, 'sha256');

        IF r.entry_hash <> v_computed_hash THEN
            v_verdict := 'HASH_MISMATCH';
        ELSIF r.prev_hash IS NULL THEN
            IF EXISTS (SELECT 1 FROM cs.audit_log AS earlier WHERE earlier.log_id < r.log_id) THEN
                v_verdict := 'CHAIN_BREAK';
            ELSE
                v_verdict := 'FIRST_ROW';
            END IF;
        ELSE
            SELECT predecessor.entry_hash INTO v_previous_hash
            FROM cs.audit_log AS predecessor
            WHERE predecessor.log_id < r.log_id
            ORDER BY predecessor.log_id DESC LIMIT 1;
            IF v_previous_hash IS NOT NULL AND r.prev_hash = v_previous_hash THEN
                v_verdict := 'OK';
            ELSE
                v_verdict := 'CHAIN_BREAK';
            END IF;
        END IF;

        log_id := r.log_id;
        ts := r.ts;
        actor := r.actor;
        action := r.action;
        entity_type := r.entity_type;
        entity_id := r.entity_id;
        stored_hash := encode(r.entry_hash, 'hex');
        computed_hash := encode(v_computed_hash, 'hex');
        verdict := v_verdict;
        RETURN NEXT;
        v_previous_hash := NULL;
    END LOOP;
END;
$$;
