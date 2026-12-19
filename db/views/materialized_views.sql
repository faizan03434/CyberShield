-- =============================================================================
-- materialized_views.sql
-- Hourly traffic trends, severity summary, and refresh_log
-- =============================================================================
-- Three objects are defined here:
--
--   cs.mv_hourly_traffic   — per-hour flow counts, byte totals, and
--                            unique IP pair counts from network_event.
--                            Powers the main dashboard time-series chart.
--
--   cs.mv_severity_summary — alert counts grouped by severity level and
--                            current status.  Powers the KPI cards.
--
--   cs.refresh_log         — one row per refresh event per view, recording
--                            when the refresh started/ended and how many
--                            rows the view now contains.  Lets the dashboard
--                            show a "data freshness" timestamp without
--                            querying pg_stat_user_tables.
--
-- Refresh strategy
-- ─────────────────────────────────────────────────────────────────────────────
--   Call cs.refresh_views() to refresh both materialized views and log the
--   event.  The function uses CONCURRENTLY so reads are not blocked; that
--   requires at least one UNIQUE index on each materialized view, which are
--   created below.
--
--   For the demo, run:   SELECT cs.refresh_views();
--   In production, schedule via pg_cron or an external cron job.
-- =============================================================================

SET search_path = cs, public;

-- ─────────────────────────────────────────────────────────────────────────────
-- refresh_log — view freshness tracking
-- ─────────────────────────────────────────────────────────────────────────────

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

COMMENT ON TABLE cs.refresh_log IS
    'One row per materialized-view refresh. Used by the dashboard to display '
    'data-freshness timestamps without querying pg_stat_user_tables.';

CREATE INDEX ix_refresh_log_view  ON cs.refresh_log (view_name, started_at DESC);

-- ─────────────────────────────────────────────────────────────────────────────
-- mv_hourly_traffic
-- ─────────────────────────────────────────────────────────────────────────────
-- Buckets every network_event into its UTC hour and aggregates:
--   • flow_count      — total number of flow records in that hour
--   • total_src_bytes — sum of src_bytes (upload volume indicator)
--   • total_dst_bytes — sum of dst_bytes (download volume indicator)
--   • total_bytes     — combined byte volume
--   • unique_src_ips  — cardinality of distinct source IPs (spread indicator)
--   • unique_dst_ips  — cardinality of distinct destination IPs
--   • unique_ip_pairs — distinct (src_ip, dst_ip) combinations
--
-- The hour bucket uses date_trunc('hour', event_time) so UTC alignment is
-- consistent regardless of the analyst's client timezone.

CREATE MATERIALIZED VIEW cs.mv_hourly_traffic AS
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
    -- labelled_attack_flows is evaluation-only context; not used for detection.
FROM cs.network_event
GROUP BY
    date_trunc('hour', event_time),
    protocol
WITH DATA;

-- UNIQUE index required for REFRESH CONCURRENTLY.
CREATE UNIQUE INDEX uix_mv_hourly_traffic_pk
    ON cs.mv_hourly_traffic (hour_bucket, protocol) NULLS NOT DISTINCT;

-- Supporting analytical indexes.
CREATE INDEX ix_mv_ht_hour     ON cs.mv_hourly_traffic (hour_bucket DESC);
CREATE INDEX ix_mv_ht_protocol ON cs.mv_hourly_traffic (protocol, hour_bucket DESC);

COMMENT ON MATERIALIZED VIEW cs.mv_hourly_traffic IS
    'Per-hour, per-protocol network flow aggregates. '
    'Refresh with SELECT cs.refresh_views(). '
    'labelled_attack_flows is for evaluation display only.';

-- ─────────────────────────────────────────────────────────────────────────────
-- mv_severity_summary
-- ─────────────────────────────────────────────────────────────────────────────
-- Pivot of alert counts by (severity, status).  Powers the dashboard KPI cards
-- showing "5 critical open alerts", "12 medium acknowledged", etc.
-- Joining to detection_rule for rule_name allows the dashboard to show the
-- top-N rules by open-alert count without a second query.

CREATE MATERIALIZED VIEW cs.mv_severity_summary AS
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

-- UNIQUE index on the natural key for REFRESH CONCURRENTLY.
CREATE UNIQUE INDEX uix_mv_severity_summary_pk
    ON cs.mv_severity_summary (severity, status);

CREATE INDEX ix_mv_ss_status   ON cs.mv_severity_summary (status);
CREATE INDEX ix_mv_ss_severity ON cs.mv_severity_summary (severity);

COMMENT ON MATERIALIZED VIEW cs.mv_severity_summary IS
    'Alert counts grouped by severity (1–5) and status. '
    'Refresh with SELECT cs.refresh_views().';

-- ─────────────────────────────────────────────────────────────────────────────
-- cs.refresh_views() — refresh both views and log freshness
-- ─────────────────────────────────────────────────────────────────────────────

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
    -- ── mv_hourly_traffic ─────────────────────────────────────────────────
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

    -- ── mv_severity_summary ───────────────────────────────────────────────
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

COMMENT ON FUNCTION cs.refresh_views() IS
    'Refreshes cs.mv_hourly_traffic and cs.mv_severity_summary concurrently '
    'and logs freshness metadata to cs.refresh_log. '
    'Returns one result row per view with row_count and duration_ms. '
    'Example: SELECT * FROM cs.refresh_views();';

-- ─────────────────────────────────────────────────────────────────────────────
-- View: cs.v_refresh_status — latest freshness per materialized view
-- ─────────────────────────────────────────────────────────────────────────────
-- A regular (non-materialized) view so the dashboard can always see the
-- current freshness state without itself needing a refresh.

CREATE OR REPLACE VIEW cs.v_refresh_status AS
SELECT DISTINCT ON (view_name)
    view_name,
    started_at,
    finished_at,
    row_count,
    duration_ms,
    triggered_by,
    -- How stale is this view right now?
    EXTRACT(EPOCH FROM (now() - finished_at))::INTEGER AS staleness_seconds
FROM cs.refresh_log
WHERE finished_at IS NOT NULL
ORDER BY view_name, started_at DESC;

COMMENT ON VIEW cs.v_refresh_status IS
    'Latest successful refresh timestamp and row count for each materialized view. '
    'Used by the dashboard "last updated" indicator.';

-- Grant read on views and refresh_log to analysts and viewers.
GRANT SELECT ON cs.mv_hourly_traffic   TO cs_analyst, cs_viewer;
GRANT SELECT ON cs.mv_severity_summary TO cs_analyst, cs_viewer;
GRANT SELECT ON cs.v_refresh_status    TO cs_analyst, cs_viewer;
GRANT SELECT ON cs.refresh_log         TO cs_analyst;
GRANT EXECUTE ON FUNCTION cs.refresh_views() TO cs_analyst, cs_admin;
