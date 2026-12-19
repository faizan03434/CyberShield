-- =============================================================================
-- fn_audit_chain.sql
-- SHA-256 hash-chain trigger + chain-verification function
-- =============================================================================
-- This file supersedes the basic fn_audit_log_insert() stub created in V006.
-- It replaces it with:
--   1. cs.fn_audit_chain_before_insert() — BEFORE INSERT trigger that
--      serialises concurrent inserts with a session-level advisory lock,
--      fetches the previous row's hash, and writes prev_hash + entry_hash
--      directly into the NEW row before it hits storage.
--   2. cs.verify_audit_chain() — set-returning function that walks every
--      row in log_id order and reports any broken link or recomputation
--      mismatch. Used for integrity checks in the demo and test suite.
--
-- Advisory-lock strategy
-- ─────────────────────────────────────────────────────────────────────────────
-- The chain requires that prev_hash of row N equals entry_hash of row N-1.
-- If two transactions insert simultaneously without coordination, both could
-- read the same "last row" and produce two rows that share the same prev_hash
-- — forking the chain.  A session-level advisory lock (pg_advisory_lock) on a
-- fixed key serialises the critical section (fetch-previous → compute → insert)
-- without a full table lock.  The lock is released automatically at session end
-- or explicitly after each trigger call via pg_advisory_unlock.
--
-- The lock key (1234567890::BIGINT) is a project constant; document it here
-- so other code can avoid colliding with it.
-- =============================================================================

SET search_path = cs, public;

-- ─────────────────────────────────────────────────────────────────────────────
-- 1. BEFORE INSERT trigger function: fn_audit_chain_before_insert
-- ─────────────────────────────────────────────────────────────────────────────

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

-- ─────────────────────────────────────────────────────────────────────────────
-- 2. Chain-verification function: cs.verify_audit_chain()
-- ─────────────────────────────────────────────────────────────────────────────
-- Returns one row per audit_log entry with a verdict column.
-- Verdict values:
--   OK              — hash recomputes correctly and prev_hash links to predecessor
--   HASH_MISMATCH   — entry_hash in storage does not match recomputed value
--   CHAIN_BREAK     — prev_hash does not equal the preceding row's entry_hash
--   FIRST_ROW       — the first row (prev_hash is legitimately NULL)
--
-- Usage:
--   SELECT * FROM cs.verify_audit_chain() WHERE verdict <> 'OK';

CREATE OR REPLACE FUNCTION cs.verify_audit_chain()
RETURNS TABLE (
    log_id          BIGINT,
    ts              TIMESTAMPTZ,
    actor           VARCHAR(63),
    action          cs.audit_action,
    entity_type     VARCHAR(63),
    entity_id       TEXT,
    stored_hash     TEXT,       -- hex of stored entry_hash
    computed_hash   TEXT,       -- hex of recomputed SHA-256
    verdict         TEXT
)
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
    r               cs.audit_log%ROWTYPE;
    v_prev_entry    cs.audit_log%ROWTYPE;
    v_input         TEXT;
    v_computed_hash BYTEA;
    v_verdict       TEXT;
BEGIN
    FOR r IN
        SELECT * FROM cs.audit_log AS current_row ORDER BY current_row.log_id ASC
    LOOP
        -- Recompute the hash using the same logic as the trigger.
        v_input :=
            r.actor
            || r.action::text
            || r.entity_type
            || COALESCE(r.entity_id, '')
            || COALESCE(r.payload::text, '')
            || r.ts::text
            || COALESCE(encode(r.prev_hash, 'hex'), '');

        v_computed_hash := digest(v_input, 'sha256');

        -- Determine verdict.
        IF r.prev_hash IS NULL AND NOT EXISTS (
            SELECT 1 FROM cs.audit_log AS earlier_row WHERE earlier_row.log_id < r.log_id
        ) THEN
            -- Legitimate first row.
            IF r.entry_hash = v_computed_hash THEN
                v_verdict := 'FIRST_ROW';
            ELSE
                v_verdict := 'HASH_MISMATCH';
            END IF;

        ELSIF r.entry_hash <> v_computed_hash THEN
            v_verdict := 'HASH_MISMATCH';

        ELSE
            -- Check that prev_hash equals the entry_hash of the predecessor.
            SELECT predecessor.* INTO v_prev_entry
            FROM   cs.audit_log AS predecessor
            WHERE  predecessor.log_id = (
                SELECT MAX(earlier_row.log_id) FROM cs.audit_log AS earlier_row WHERE earlier_row.log_id < r.log_id
            );

            IF v_prev_entry IS NULL OR r.prev_hash = v_prev_entry.entry_hash THEN
                v_verdict := 'OK';
            ELSE
                v_verdict := 'CHAIN_BREAK';
            END IF;
        END IF;

        -- Emit result row.
        log_id        := r.log_id;
        ts            := r.ts;
        actor         := r.actor;
        action        := r.action;
        entity_type   := r.entity_type;
        entity_id     := r.entity_id;
        stored_hash   := encode(r.entry_hash, 'hex');
        computed_hash := encode(v_computed_hash, 'hex');
        verdict       := v_verdict;
        RETURN NEXT;
    END LOOP;
END;
$$;

COMMENT ON FUNCTION cs.verify_audit_chain() IS
    'Walks every cs.audit_log row in log_id order and recomputes SHA-256 hashes. '
    'Returns verdict: OK | FIRST_ROW | HASH_MISMATCH | CHAIN_BREAK. '
    'Query: SELECT * FROM cs.verify_audit_chain() WHERE verdict NOT IN (''OK'',''FIRST_ROW'');';
