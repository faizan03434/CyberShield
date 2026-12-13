-- UNSW-NB15 contains protocol names such as "secure-vmtp" (11 characters).
-- Rebuild the dependent materialized view around the column type change.
DROP MATERIALIZED VIEW IF EXISTS cs.mv_hourly_traffic;

ALTER TABLE cs.network_event
    ALTER COLUMN protocol TYPE VARCHAR(32);

ALTER TABLE cs.network_event_flat
    ALTER COLUMN protocol TYPE VARCHAR(32);

CREATE MATERIALIZED VIEW IF NOT EXISTS cs.mv_hourly_traffic AS
SELECT
    date_trunc('hour', event_time) AS hour_bucket,
    protocol,
    COUNT(*) AS flow_count,
    SUM(COALESCE(src_bytes, 0)) AS total_src_bytes,
    SUM(COALESCE(dst_bytes, 0)) AS total_dst_bytes,
    SUM(COALESCE(src_bytes, 0) + COALESCE(dst_bytes, 0)) AS total_bytes,
    COUNT(DISTINCT src_ip) AS unique_src_ips,
    COUNT(DISTINCT dst_ip) AS unique_dst_ips,
    COUNT(DISTINCT (src_ip, dst_ip)) AS unique_ip_pairs,
    COUNT(*) FILTER (WHERE dataset_label IS NOT NULL
                     AND dataset_label <> 'Normal') AS labelled_attack_flows
FROM cs.network_event
GROUP BY date_trunc('hour', event_time), protocol
WITH DATA;

CREATE UNIQUE INDEX IF NOT EXISTS uix_mv_hourly_traffic_pk
    ON cs.mv_hourly_traffic (hour_bucket, protocol) NULLS NOT DISTINCT;
CREATE INDEX IF NOT EXISTS ix_mv_ht_hour
    ON cs.mv_hourly_traffic (hour_bucket DESC);
CREATE INDEX IF NOT EXISTS ix_mv_ht_protocol
    ON cs.mv_hourly_traffic (protocol, hour_bucket DESC);

DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'cs_analyst') THEN
        EXECUTE 'GRANT SELECT ON cs.mv_hourly_traffic TO cs_analyst';
    END IF;
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'cs_viewer') THEN
        EXECUTE 'GRANT SELECT ON cs.mv_hourly_traffic TO cs_viewer';
    END IF;
END;
$$;
