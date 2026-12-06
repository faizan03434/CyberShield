-- =============================================================================
-- V004 · network_event (range-partitioned) + network_event_flat (baseline)
-- =============================================================================
-- Design notes:
--   • Range partitioning on event_time lets PostgreSQL prune irrelevant
--     partitions on time-bounded queries (the dominant access pattern for
--     security analytics).  Monthly granularity balances partition count
--     against per-partition size for the ~2.54 M row UNSW-NB15 dataset.
--
--   • Composite PK (event_time, event_id):
--     – event_time is required as the first column so that the PK index
--       aligns with the partition key; PostgreSQL enforces that every unique
--       constraint on a partitioned table must include ALL partition-key cols.
--     – event_id (UUID) provides global uniqueness within a time bucket.
--
--   • INET for src/dst addresses: stores IPv4 and IPv6 without a schema
--     change, and enables subnet operators (<<=, >>=) for CIDR queries.
--
--   • Flow facts (bytes, packets, duration) are stored on network_event.
--     They are functionally dependent on the 5-tuple + window start, not on
--     any subset of the PK, satisfying 3NF.  Label columns (dataset_label,
--     attack_category) are present ONLY for post-hoc evaluation; the
--     detection pipeline never reads them as inputs (project rule).
--
--   • network_event_flat is an identical unpartitioned copy used as a
--     baseline to demonstrate the query-plan and I/O advantages of
--     partitioning in the benchmarks section.
--
--   • A helper function cs.create_monthly_partition() lets the ETL and
--     maintenance scripts create new partitions without hand-writing DDL.
-- =============================================================================

SET search_path = cs, public;

-- ─────────────────────────────────────────────────────────────────────────────
-- Parent (partitioned) table
-- ─────────────────────────────────────────────────────────────────────────────

CREATE TABLE cs.network_event (
    -- Identity
    event_id        UUID            NOT NULL DEFAULT gen_random_uuid(),
    event_time      TIMESTAMPTZ     NOT NULL,

    -- Network 5-tuple
    src_ip          INET            NOT NULL,
    dst_ip          INET            NOT NULL,
    src_port        INTEGER         CHECK (src_port  BETWEEN 0 AND 65535),
    dst_port        INTEGER         CHECK (dst_port  BETWEEN 0 AND 65535),
    protocol        VARCHAR(10),    -- 'tcp', 'udp', 'icmp', …

    -- Flow metrics
    duration_sec    NUMERIC(12, 6),
    src_bytes       BIGINT,
    dst_bytes       BIGINT,
    src_pkts        INTEGER,
    dst_pkts        INTEGER,
    total_bytes     BIGINT GENERATED ALWAYS AS (
                        COALESCE(src_bytes, 0) + COALESCE(dst_bytes, 0)
                    ) STORED,

    -- Application / service context
    service         VARCHAR(20),    -- e.g. 'http', 'ftp', '-'
    state           VARCHAR(10),    -- TCP state label from UNSW-NB15 (CON, FIN, …)

    -- UNSW-NB15 feature columns (flow-level statistics)
    spkts           INTEGER,        -- source-to-dest packet count (UNSW name)
    dpkts           INTEGER,        -- dest-to-source packet count
    sbytes          BIGINT,         -- source-to-dest byte count
    dbytes          BIGINT,
    sttl            SMALLINT,       -- source TTL
    dttl            SMALLINT,       -- destination TTL
    sloss           INTEGER,
    dloss           INTEGER,
    sinpkt          NUMERIC(10,6),  -- inter-packet arrival time (src)
    dinpkt          NUMERIC(10,6),  -- inter-packet arrival time (dst)
    sjit            NUMERIC(10,6),  -- jitter (src)
    djit            NUMERIC(10,6),  -- jitter (dst)
    swin            INTEGER,        -- TCP window size (src)
    dwin            INTEGER,        -- TCP window size (dst)
    stcpb           BIGINT,         -- TCP base sequence number (src)
    dtcpb           BIGINT,         -- TCP base sequence number (dst)
    smean           NUMERIC(10,4),  -- mean packet size (src)
    dmean           NUMERIC(10,4),
    trans_depth     SMALLINT,       -- HTTP transaction depth
    response_body_len BIGINT,
    ct_srv_src      SMALLINT,       -- # connections to same service/src
    ct_state_ttl    SMALLINT,
    ct_dst_ltm      SMALLINT,
    ct_src_dport_ltm SMALLINT,
    ct_dst_sport_ltm SMALLINT,
    ct_dst_src_ltm  SMALLINT,
    is_ftp_login    SMALLINT,       -- 0/1 flag
    ct_ftp_cmd      SMALLINT,
    ct_flw_http_mthd SMALLINT,
    ct_src_ltm      SMALLINT,
    ct_srv_dst      SMALLINT,
    is_sm_ips_ports SMALLINT,       -- 0/1 flag: src & dst in same subnet/ports

    -- Evaluation-only labels (NEVER used as detection input — project rule)
    dataset_label   VARCHAR(50),    -- UNSW-NB15 attack category label
    attack_category VARCHAR(50),    -- finer sub-category

    -- Provenance
    batch_id        INTEGER         REFERENCES cs.batch (batch_id),
    ingest_id       BIGINT          REFERENCES cs.ingest_registry (ingest_id),
    created_at      TIMESTAMPTZ     NOT NULL DEFAULT now(),

    -- Composite PK must include the partition key (event_time).
    CONSTRAINT pk_network_event PRIMARY KEY (event_time, event_id)

) PARTITION BY RANGE (event_time);

COMMENT ON TABLE cs.network_event IS
    'Network-flow events from UNSW-NB15 (primary) and CIC-IDS2017 (validation). '
    'Partitioned by RANGE on event_time for query pruning. '
    'dataset_label / attack_category are evaluation-only; never read by detection logic.';

COMMENT ON COLUMN cs.network_event.total_bytes      IS 'Computed column: src_bytes + dst_bytes.';
COMMENT ON COLUMN cs.network_event.dataset_label    IS
    'EVALUATION ONLY. Source dataset attack label. Must not be used as a detection feature.';
COMMENT ON COLUMN cs.network_event.attack_category  IS
    'EVALUATION ONLY. Sub-category of attack type. Must not be used as a detection feature.';

-- ─────────────────────────────────────────────────────────────────────────────
-- Indexes on the parent table
-- (PostgreSQL automatically creates matching indexes on each partition)
-- ─────────────────────────────────────────────────────────────────────────────

-- Primary analytical access pattern: time-slice queries.
-- The PK index already covers (event_time, event_id); add targeted ones below.

-- IP-based lookups (threat hunting, geolocation correlation).
CREATE INDEX ix_ne_src_ip       ON cs.network_event USING btree (src_ip, event_time DESC);
CREATE INDEX ix_ne_dst_ip       ON cs.network_event USING btree (dst_ip, event_time DESC);

-- Port + protocol composite (service fingerprinting queries).
CREATE INDEX ix_ne_dst_port_proto ON cs.network_event USING btree (dst_port, protocol, event_time DESC);

-- Batch provenance lookup.
CREATE INDEX ix_ne_batch_id     ON cs.network_event USING btree (batch_id);

-- BRIN index on event_time for full-table range scans (very low storage cost).
-- BRIN is effective because rows are physically inserted in roughly time order.
CREATE INDEX ix_ne_event_time_brin ON cs.network_event USING brin (event_time)
    WITH (pages_per_range = 128);

-- ─────────────────────────────────────────────────────────────────────────────
-- Pre-built monthly partitions covering the UNSW-NB15 capture window
-- (January 2015 – June 2015) plus two months on each side as buffer.
-- ─────────────────────────────────────────────────────────────────────────────

CREATE TABLE cs.network_event_y2014m11 PARTITION OF cs.network_event
    FOR VALUES FROM ('2014-11-01') TO ('2014-12-01');

CREATE TABLE cs.network_event_y2014m12 PARTITION OF cs.network_event
    FOR VALUES FROM ('2014-12-01') TO ('2015-01-01');

CREATE TABLE cs.network_event_y2015m01 PARTITION OF cs.network_event
    FOR VALUES FROM ('2015-01-01') TO ('2015-02-01');

CREATE TABLE cs.network_event_y2015m02 PARTITION OF cs.network_event
    FOR VALUES FROM ('2015-02-01') TO ('2015-03-01');

CREATE TABLE cs.network_event_y2015m03 PARTITION OF cs.network_event
    FOR VALUES FROM ('2015-03-01') TO ('2015-04-01');

CREATE TABLE cs.network_event_y2015m04 PARTITION OF cs.network_event
    FOR VALUES FROM ('2015-04-01') TO ('2015-05-01');

CREATE TABLE cs.network_event_y2015m05 PARTITION OF cs.network_event
    FOR VALUES FROM ('2015-05-01') TO ('2015-06-01');

CREATE TABLE cs.network_event_y2015m06 PARTITION OF cs.network_event
    FOR VALUES FROM ('2015-06-01') TO ('2015-07-01');

-- CIC-IDS2017 capture window (June – July 2017).
CREATE TABLE cs.network_event_y2017m06 PARTITION OF cs.network_event
    FOR VALUES FROM ('2017-06-01') TO ('2017-07-01');

CREATE TABLE cs.network_event_y2017m07 PARTITION OF cs.network_event
    FOR VALUES FROM ('2017-07-01') TO ('2017-08-01');

-- Default partition catches any rows that fall outside the explicit ranges
-- (e.g. synthetic data with arbitrary timestamps, or future dataset additions).
CREATE TABLE cs.network_event_default  PARTITION OF cs.network_event DEFAULT;

COMMENT ON TABLE cs.network_event_default IS
    'Catch-all partition for rows outside the pre-built monthly ranges. '
    'Monitor this table; if it grows large, create a dedicated partition.';

-- ─────────────────────────────────────────────────────────────────────────────
-- Helper function: cs.create_monthly_partition(year, month)
-- ─────────────────────────────────────────────────────────────────────────────
-- Creates a new monthly partition for network_event if it does not already
-- exist.  The ETL pipeline can call this before each bulk load so partitions
-- are created on-demand without manual DDL.

CREATE OR REPLACE FUNCTION cs.create_monthly_partition(
    p_year  INTEGER,
    p_month INTEGER
)
RETURNS TEXT
LANGUAGE plpgsql
AS $$
DECLARE
    v_partition_name TEXT;
    v_from           DATE;
    v_to             DATE;
    v_sql            TEXT;
BEGIN
    -- Validate inputs.
    IF p_month < 1 OR p_month > 12 THEN
        RAISE EXCEPTION 'month must be between 1 and 12, got %', p_month;
    END IF;

    v_partition_name := format('network_event_y%sm%s',
                               p_year,
                               lpad(p_month::text, 2, '0'));
    v_from := make_date(p_year, p_month, 1);
    v_to   := v_from + INTERVAL '1 month';

    -- Idempotent: skip if partition already exists.
    IF EXISTS (
        SELECT 1 FROM pg_class c
        JOIN   pg_namespace n ON n.oid = c.relnamespace
        WHERE  n.nspname = 'cs'
        AND    c.relname = v_partition_name
    ) THEN
        RETURN format('Partition cs.%I already exists — skipped.', v_partition_name);
    END IF;

    v_sql := format(
        'CREATE TABLE cs.%I PARTITION OF cs.network_event '
        'FOR VALUES FROM (%L) TO (%L)',
        v_partition_name, v_from, v_to
    );

    EXECUTE v_sql;

    RETURN format('Created partition cs.%I (%s – %s)',
                  v_partition_name, v_from, v_to);
END;
$$;

COMMENT ON FUNCTION cs.create_monthly_partition(INTEGER, INTEGER) IS
    'Creates a monthly RANGE partition of network_event for (year, month) if it '
    'does not already exist. Returns a status string. '
    'Example: SELECT cs.create_monthly_partition(2015, 7);';

-- ─────────────────────────────────────────────────────────────────────────────
-- Unpartitioned baseline table: network_event_flat
-- ─────────────────────────────────────────────────────────────────────────────
-- Identical column layout to network_event but stored as a plain heap table.
-- Used in benchmarks/results/ to compare sequential-scan and index-scan costs
-- against the partitioned version.  NOT populated during normal ETL; the
-- benchmark script explicitly copies a sample into this table.

CREATE TABLE cs.network_event_flat (
    -- Identity
    event_id        UUID            NOT NULL DEFAULT gen_random_uuid(),
    event_time      TIMESTAMPTZ     NOT NULL,

    -- Network 5-tuple
    src_ip          INET            NOT NULL,
    dst_ip          INET            NOT NULL,
    src_port        INTEGER         CHECK (src_port  BETWEEN 0 AND 65535),
    dst_port        INTEGER         CHECK (dst_port  BETWEEN 0 AND 65535),
    protocol        VARCHAR(10),

    -- Flow metrics
    duration_sec    NUMERIC(12, 6),
    src_bytes       BIGINT,
    dst_bytes       BIGINT,
    src_pkts        INTEGER,
    dst_pkts        INTEGER,
    total_bytes     BIGINT GENERATED ALWAYS AS (
                        COALESCE(src_bytes, 0) + COALESCE(dst_bytes, 0)
                    ) STORED,

    -- Application / service context
    service         VARCHAR(20),
    state           VARCHAR(10),

    -- UNSW-NB15 feature columns (identical to partitioned table)
    spkts           INTEGER,
    dpkts           INTEGER,
    sbytes          BIGINT,
    dbytes          BIGINT,
    sttl            SMALLINT,
    dttl            SMALLINT,
    sloss           INTEGER,
    dloss           INTEGER,
    sinpkt          NUMERIC(10,6),
    dinpkt          NUMERIC(10,6),
    sjit            NUMERIC(10,6),
    djit            NUMERIC(10,6),
    swin            INTEGER,
    dwin            INTEGER,
    stcpb           BIGINT,
    dtcpb           BIGINT,
    smean           NUMERIC(10,4),
    dmean           NUMERIC(10,4),
    trans_depth     SMALLINT,
    response_body_len BIGINT,
    ct_srv_src      SMALLINT,
    ct_state_ttl    SMALLINT,
    ct_dst_ltm      SMALLINT,
    ct_src_dport_ltm SMALLINT,
    ct_dst_sport_ltm SMALLINT,
    ct_dst_src_ltm  SMALLINT,
    is_ftp_login    SMALLINT,
    ct_ftp_cmd      SMALLINT,
    ct_flw_http_mthd SMALLINT,
    ct_src_ltm      SMALLINT,
    ct_srv_dst      SMALLINT,
    is_sm_ips_ports SMALLINT,

    -- Evaluation-only labels
    dataset_label   VARCHAR(50),
    attack_category VARCHAR(50),

    -- Provenance
    batch_id        INTEGER         REFERENCES cs.batch (batch_id),
    ingest_id       BIGINT          REFERENCES cs.ingest_registry (ingest_id),
    created_at      TIMESTAMPTZ     NOT NULL DEFAULT now(),

    CONSTRAINT pk_network_event_flat PRIMARY KEY (event_id)
);

COMMENT ON TABLE cs.network_event_flat IS
    'Unpartitioned copy of network_event for benchmark baseline comparisons. '
    'Not populated by normal ETL; filled by scripts/benchmark_load.py.';

-- Matching indexes so plan comparisons are apples-to-apples.
CREATE INDEX ix_nef_event_time  ON cs.network_event_flat USING btree (event_time DESC);
CREATE INDEX ix_nef_src_ip      ON cs.network_event_flat USING btree (src_ip, event_time DESC);
CREATE INDEX ix_nef_dst_ip      ON cs.network_event_flat USING btree (dst_ip, event_time DESC);
CREATE INDEX ix_nef_dst_port    ON cs.network_event_flat USING btree (dst_port, protocol, event_time DESC);
