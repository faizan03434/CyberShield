-- =============================================================================
-- V003 · batch + ingest_registry
-- =============================================================================
-- Design notes:
--   • "batch" groups a set of rows loaded in a single ETL run.  It carries
--     provenance metadata (source file, row count, timing) so we can answer
--     "which load introduced this event?" without scanning network_event.
--   • "ingest_registry" is the idempotency guard.  Before the ETL inserts any
--     row it checks whether (dataset, source_file, row_id) already exists.
--     This composite natural key uniquely identifies a source row across
--     repeated re-runs of the pipeline, fulfilling the idempotency requirement.
--   • Separating batch from ingest_registry keeps the coarse-grained load
--     metadata (batch) apart from the fine-grained row-level dedup index
--     (ingest_registry), avoiding a wide table with mixed granularity.
-- =============================================================================

SET search_path = cs, public;

-- ── batch ─────────────────────────────────────────────────────────────────────

CREATE TABLE cs.batch (
    batch_id        INTEGER         GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    dataset_name    VARCHAR(100)    NOT NULL,   -- e.g. 'UNSW-NB15', 'CIC-IDS2017'
    source_file     TEXT            NOT NULL,   -- absolute or relative path of the CSV
    file_sha256     CHAR(64),                   -- hex SHA-256 of the source file
    row_count       INTEGER,                    -- rows attempted
    loaded_rows     INTEGER,                    -- rows successfully inserted
    skipped_rows    INTEGER,                    -- rows skipped (duplicates / errors)
    status          VARCHAR(20)     NOT NULL DEFAULT 'PENDING'
                                    CHECK (status IN ('PENDING','RUNNING','DONE','FAILED')),
    started_at      TIMESTAMPTZ     NOT NULL DEFAULT now(),
    finished_at     TIMESTAMPTZ,
    error_message   TEXT,                       -- populated on FAILED
    created_by      VARCHAR(63)     NOT NULL DEFAULT current_user
);

COMMENT ON TABLE  cs.batch               IS
    'One row per ETL load run; links raw source files to inserted rows.';
COMMENT ON COLUMN cs.batch.file_sha256   IS
    'SHA-256 of the source CSV at ingest time, for reproducibility checks.';
COMMENT ON COLUMN cs.batch.skipped_rows  IS
    'Rows not inserted because ingest_registry already contained that source key.';

-- ── ingest_registry ───────────────────────────────────────────────────────────
-- The idempotency table.  Every source row is identified by the triple
-- (dataset, source_file, row_id).  On each ETL run the pipeline does:
--   INSERT INTO ingest_registry … ON CONFLICT DO NOTHING
-- and only forwards rows whose ingest_id was actually created.
--
-- Why (dataset, source_file, row_id) as the natural key?
--   • dataset   – different datasets can legitimately share row numbers.
--   • source_file – the same dataset may be delivered in multiple files
--                   (monthly splits); row_id resets to 0 in each file.
--   • row_id    – the original 0-based line number (or explicit ID column)
--                 within that file.
-- Together they form a minimal, stable, collision-free identifier for a
-- source row that does not depend on target-side surrogate keys.

CREATE TABLE cs.ingest_registry (
    ingest_id       BIGINT          GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    dataset         VARCHAR(100)    NOT NULL,
    source_file     TEXT            NOT NULL,
    row_id          BIGINT          NOT NULL,   -- 0-based line number or source PK
    batch_id        INTEGER         NOT NULL    REFERENCES cs.batch (batch_id),
    ingested_at     TIMESTAMPTZ     NOT NULL DEFAULT now(),

    -- The uniqueness constraint that makes idempotency work.
    CONSTRAINT uq_ingest_source_row UNIQUE (dataset, source_file, row_id)
);

COMMENT ON TABLE  cs.ingest_registry           IS
    'Row-level idempotency guard. INSERT … ON CONFLICT DO NOTHING skips '
    'already-loaded source rows on pipeline reruns.';
COMMENT ON COLUMN cs.ingest_registry.row_id    IS
    '0-based line number within source_file, or the explicit ID from the '
    'source CSV.  Resets per file, hence (dataset, source_file, row_id) is '
    'the minimal unique key.';

-- Index to support fast batch-level lookups (e.g. "how many rows in batch 42?")
CREATE INDEX ix_ingest_registry_batch ON cs.ingest_registry (batch_id);

-- ── Back-fill FK on login_event ───────────────────────────────────────────────
-- V002 created login_event with batch_id as a plain INTEGER (no FK) because
-- the batch table did not yet exist.  Now that batch exists, add the constraint.

ALTER TABLE cs.login_event
    ADD CONSTRAINT fk_login_event_batch
    FOREIGN KEY (batch_id) REFERENCES cs.batch (batch_id);
