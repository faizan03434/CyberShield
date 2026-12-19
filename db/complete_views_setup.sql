-- =============================================================================
-- Complete Views & Roles Setup for CyberShield
-- Run this complete file in pgAdmin Query Tool
-- =============================================================================

SET search_path = cs, public;

-- =============================================================================
-- STEP 1: CREATE ROLES
-- =============================================================================

DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'cs_admin') THEN
        CREATE ROLE cs_admin NOLOGIN;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'cs_analyst') THEN
        CREATE ROLE cs_analyst NOLOGIN;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'cs_viewer') THEN
        CREATE ROLE cs_viewer NOLOGIN;
    END IF;
END;
$$;

GRANT USAGE ON SCHEMA cs TO cs_admin, cs_analyst, cs_viewer;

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

-- =============================================================================
-- COMPLETE! All views, roles, and permissions created successfully.
-- =============================================================================
