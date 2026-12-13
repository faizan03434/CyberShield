-- =============================================================================
-- seed_demo_data.sql  — v2 (column list fixed)
-- Realistic demo data: illustrative rules + network events + workflow alerts
-- Based on UNSW-NB15 actual attack patterns (DoS, Exploits, Backdoors)
-- Run from workspace root:
--   psql -h localhost -U postgres -d cybershield -f scripts/seed_demo_data.sql
-- =============================================================================
SET search_path = cs, public;

-- ── Clean slate ───────────────────────────────────────────────────────────
DELETE FROM cs.alert_evidence;
DELETE FROM cs.alert;
DELETE FROM cs.network_event;
DELETE FROM cs.detection_rule;
DELETE FROM cs.batch WHERE source_file = 'synthetic_seed';

-- ── Detection Rules ───────────────────────────────────────────────────────
INSERT INTO cs.detection_rule (rule_name, description, rule_body, severity, is_active) VALUES

  ('DoS_UDP_Flood',
   'UDP flood: >500 packets from single source in <1 second.',
   'proto=udp AND spkts>500 AND dur<1.0', 5, true),

  ('DoS_TCP_SYN_Flood',
   'TCP SYN flood: incomplete handshakes at high rate (state=INT).',
   'proto=tcp AND state=INT AND spkts>300 AND dur<2.0', 5, true),

  ('DoS_ICMP_Flood',
   'ICMP ping flood targeting a single host.',
   'proto=icmp AND spkts>200', 4, true),

  ('Exploit_Sensitive_Port',
   'Connection to SSH/FTP/RDP/MySQL with deep transaction sequence.',
   'dst_port IN (22,21,3306,3389) AND trans_depth>3', 4, true),

  ('Exploit_HTTP_Injection',
   'High HTTP depth + large response body = SQLi/XSS attempt.',
   'service=http AND trans_depth>10 AND response_body_len>50000', 4, true),

  ('Exploit_FTP_Brute_Force',
   'Repeated FTP login commands = credential brute force.',
   'is_ftp_login=1 AND ct_ftp_cmd>5', 3, true),

  ('Backdoor_C2_Beacon',
   'Long-duration low-volume TCP = C&C beaconing (Backdoor).',
   'proto=tcp AND dur>100 AND sbytes<5000 AND dbytes<5000', 5, true),

  ('Backdoor_Reverse_Shell',
   'Outbound high-port long TCP = likely reverse shell.',
   'dst_port>10000 AND proto=tcp AND dur>30', 4, true),

  ('Recon_Port_Scan',
   'Single source scanning many ports = network reconnaissance.',
   'ct_src_dport_ltm>50 AND spkts<5', 3, true),

  ('Generic_Low_TTL_Anomaly',
   'Abnormally low TTL with high service connection count.',
   'sttl<10 AND ct_srv_src>50', 3, true);


-- ── Batch for synthetic seed ───────────────────────────────────────────────
INSERT INTO cs.batch
  (dataset_name, source_file, file_sha256, row_count, loaded_rows,
   skipped_rows, status, finished_at)
VALUES
  ('UNSW-NB15', 'synthetic_seed', 'demo-seed-v2',
   60, 60, 0, 'DONE', now());


-- ── DoS Events (15 rows) ──────────────────────────────────────────────────
-- UDP Flood pattern: high spkts, short duration, high sbytes
INSERT INTO cs.network_event
  (event_time, src_ip, dst_ip, src_port, dst_port, protocol,
   duration_sec, sbytes, dbytes, spkts, dpkts, sttl, dttl, state, service,
   ct_srv_src, ct_srv_dst, ct_dst_ltm, ct_src_ltm,
   ct_src_dport_ltm, ct_dst_sport_ltm, ct_dst_src_ltm,
   sinpkt, dinpkt, sjit, djit,
   dataset_label, attack_category)
SELECT
  now() - (n || ' hours')::INTERVAL,
  ('175.45.176.' || (n % 50))::INET,
  '149.171.126.9'::INET,
  40000 + n, 80,
  'udp',
  0.3 + (n % 3) * 0.2,
  50000 + n * 200,
  800 + n * 5,
  600 + n * 3,
  40 + n,
  60, 252, 'CON', '-',
  80 + n, 1, 100 + n, 5, 1, 1, 1,
  0.001, 0.025, 0.0, 0.0,
  '1', 'DoS'
FROM generate_series(1, 15) AS t(n);


-- ── Exploits Events (20 rows) ─────────────────────────────────────────────
-- Targeted ports, FIN state, deep transactions, SSH/FTP/HTTP
INSERT INTO cs.network_event
  (event_time, src_ip, dst_ip, src_port, dst_port, protocol,
   duration_sec, sbytes, dbytes, spkts, dpkts, sttl, dttl, state, service,
   ct_srv_src, ct_dst_ltm, ct_src_dport_ltm,
   trans_depth, response_body_len, is_ftp_login, ct_ftp_cmd,
   sinpkt, dinpkt, sjit, djit,
   dataset_label, attack_category)
SELECT
  now() - (n || ' hours')::INTERVAL,
  ('59.166.0.' || (n % 30))::INET,
  ('149.171.126.' || (n % 15))::INET,
  50000 + n,
  CASE n % 4 WHEN 0 THEN 22 WHEN 1 THEN 21 WHEN 2 THEN 3306 ELSE 3389 END,
  'tcp',
  5.0 + n * 0.5,
  8000 + n * 300,
  150000 + n * 1000,
  25 + n, 20 + n,
  62, 252, 'FIN',
  CASE n % 4 WHEN 0 THEN 'ssh' WHEN 1 THEN 'ftp' WHEN 2 THEN 'http' ELSE 'http' END,
  5 + n, 3 + n, 2,
  4 + (n % 8), 60000 + n * 500,
  CASE WHEN n % 4 = 1 THEN 1 ELSE 0 END,
  CASE WHEN n % 4 = 1 THEN 6 + n ELSE 0 END,
  0.25, 0.10, 0.05, 0.02,
  '1', 'Exploits'
FROM generate_series(1, 20) AS t(n);


-- ── Backdoor Events (10 rows) ─────────────────────────────────────────────
-- Long duration, low volume, regular beaconing intervals
INSERT INTO cs.network_event
  (event_time, src_ip, dst_ip, src_port, dst_port, protocol,
   duration_sec, sbytes, dbytes, spkts, dpkts, sttl, dttl, state, service,
   ct_srv_src, ct_dst_src_ltm,
   sinpkt, dinpkt, sjit, djit,
   dataset_label, attack_category)
SELECT
  now() - (n * 2 || ' hours')::INTERVAL,
  ('10.40.85.' || (n % 10))::INET,
  ('192.168.1.' || (n % 5 + 1))::INET,
  4444 + n, 4444,
  'tcp',
  120.0 + n * 20.0,
  200 + n * 15,
  150 + n * 10,
  8 + n, 6 + n,
  128, 128, 'CON', '-',
  2, 10 + n,
  15.0, 18.5, 0.08, 0.06,
  '1', 'Backdoors'
FROM generate_series(1, 10) AS t(n);


-- ── Normal Traffic (15 rows) ──────────────────────────────────────────────
INSERT INTO cs.network_event
  (event_time, src_ip, dst_ip, src_port, dst_port, protocol,
   duration_sec, sbytes, dbytes, spkts, dpkts, sttl, dttl, state, service,
   ct_srv_src, ct_srv_dst,
   sinpkt, dinpkt,
   dataset_label, attack_category)
SELECT
  now() - (n * 20 || ' minutes')::INTERVAL,
  ('192.168.1.' || (n % 50 + 1))::INET,
  ('10.0.0.' || (n % 20 + 1))::INET,
  50000 + n,
  CASE n % 3 WHEN 0 THEN 80 WHEN 1 THEN 443 ELSE 53 END,
  CASE n % 2 WHEN 0 THEN 'tcp' ELSE 'udp' END,
  0.1 + n * 0.05,
  1500 + n * 100,
  800 + n * 50,
  5 + n % 10, 4 + n % 8,
  64, 128, 'FIN',
  CASE n % 3 WHEN 0 THEN 'http' WHEN 1 THEN 'https' ELSE 'dns' END,
  3, 2, 0.5, 0.3,
  '0', 'Normal'
FROM generate_series(1, 15) AS t(n);


-- ── Alerts per detection rule ─────────────────────────────────────────────
INSERT INTO cs.alert (rule_id, severity, status, window_start, window_end, summary)
SELECT
  rule_id, severity,
  CASE (rule_id % 3)
    WHEN 0 THEN 'OPEN'::cs.alert_status
    WHEN 1 THEN 'OPEN'::cs.alert_status
    ELSE        'ACKNOWLEDGED'::cs.alert_status
  END,
  now() - '3 hours'::INTERVAL,
  now() - '1 hour'::INTERVAL,
  'DEMO WORKFLOW RECORD: ' || rule_name || ' — rule evaluation is not wired to live events'
FROM cs.detection_rule
WHERE is_active = true;


-- ── Refresh materialized views ────────────────────────────────────────────
REFRESH MATERIALIZED VIEW cs.mv_hourly_traffic;
REFRESH MATERIALIZED VIEW cs.mv_severity_summary;


-- ── Final summary ─────────────────────────────────────────────────────────
SELECT tbl, cnt FROM (
  SELECT 'network_events'   AS tbl, COUNT(*)::INT AS cnt FROM cs.network_event UNION ALL
  SELECT 'dos_events',              COUNT(*)       FROM cs.network_event WHERE attack_category = 'DoS' UNION ALL
  SELECT 'exploit_events',          COUNT(*)       FROM cs.network_event WHERE attack_category = 'Exploits' UNION ALL
  SELECT 'backdoor_events',         COUNT(*)       FROM cs.network_event WHERE attack_category = 'Backdoors' UNION ALL
  SELECT 'normal_events',           COUNT(*)       FROM cs.network_event WHERE dataset_label = '0' UNION ALL
  SELECT 'detection_rules',         COUNT(*)       FROM cs.detection_rule UNION ALL
  SELECT 'alerts',                  COUNT(*)       FROM cs.alert UNION ALL
  SELECT 'open_alerts',             COUNT(*)       FROM cs.alert WHERE status = 'OPEN' UNION ALL
  SELECT 'mv_hourly_rows',          COUNT(*)       FROM cs.mv_hourly_traffic
) x ORDER BY tbl;
