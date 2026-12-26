-- Queue completed UNSW batches for durable model scoring.
CREATE TABLE IF NOT EXISTS cs.model_scoring_queue (
    batch_id       INTEGER PRIMARY KEY REFERENCES cs.batch(batch_id) ON DELETE CASCADE,
    enqueued_at    TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
    claimed_at     TIMESTAMPTZ,
    completed_at   TIMESTAMPTZ,
    attempts       INTEGER NOT NULL DEFAULT 0,
    last_error     TEXT
);
CREATE INDEX IF NOT EXISTS ix_model_scoring_queue_pending
    ON cs.model_scoring_queue (enqueued_at)
    WHERE completed_at IS NULL;

-- App DB sessions switch into one of these non-login roles. This makes RLS
-- apply even when the configured migration account owns the database.
DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='cs_admin') THEN CREATE ROLE cs_admin NOLOGIN; END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='cs_analyst') THEN CREATE ROLE cs_analyst NOLOGIN; END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='cs_viewer') THEN CREATE ROLE cs_viewer NOLOGIN; END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='cs_auth') THEN CREATE ROLE cs_auth NOLOGIN; END IF;
    EXECUTE format('GRANT cs_admin, cs_analyst, cs_viewer, cs_auth TO %I', current_user);
END $$;

GRANT USAGE ON SCHEMA cs TO cs_admin, cs_analyst, cs_viewer, cs_auth;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA cs TO cs_admin;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA cs TO cs_admin;
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA cs TO cs_admin;
GRANT EXECUTE ON ALL PROCEDURES IN SCHEMA cs TO cs_admin;
GRANT SELECT ON cs.network_event, cs.network_event_flat, cs.batch,
    cs.login_event, cs.alert, cs.alert_evidence, cs.detection_rule,
    cs.app_user, cs.role, cs.record_history, cs.model_inference,
    cs.user_notification_preference TO cs_analyst;
GRANT INSERT, UPDATE ON cs.alert TO cs_analyst;
GRANT INSERT ON cs.alert_evidence TO cs_analyst;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA cs TO cs_analyst;
GRANT INSERT, UPDATE ON cs.model_inference TO cs_analyst;
GRANT EXECUTE ON PROCEDURE cs.transition_alert(UUID, cs.alert_status, VARCHAR, TEXT) TO cs_analyst;
GRANT EXECUTE ON FUNCTION cs.verify_audit_chain() TO cs_admin;
GRANT UPDATE (full_name, department, institution, email, password_hash, updated_at)
    ON cs.app_user TO cs_analyst, cs_viewer;
GRANT SELECT ON cs.network_event, cs.network_event_flat, cs.batch,
    cs.login_event, cs.alert, cs.alert_evidence, cs.detection_rule,
    cs.app_user, cs.role, cs.model_inference, cs.user_notification_preference TO cs_viewer;
DO $$
BEGIN
    IF to_regclass('cs.mv_hourly_traffic') IS NOT NULL THEN
        EXECUTE 'GRANT SELECT ON cs.mv_hourly_traffic TO cs_analyst, cs_viewer';
    END IF;
    IF to_regclass('cs.v_refresh_status') IS NOT NULL THEN
        EXECUTE 'GRANT SELECT ON cs.v_refresh_status TO cs_analyst, cs_viewer';
    END IF;
END $$;
GRANT SELECT ON cs.role TO cs_auth;
GRANT SELECT, INSERT, UPDATE ON cs.app_user TO cs_auth;
GRANT UPDATE (email, password_hash, updated_at) ON cs.app_user TO cs_analyst, cs_viewer;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA cs TO cs_auth;
GRANT SELECT, INSERT, UPDATE, DELETE ON cs.user_notification_preference TO cs_analyst, cs_viewer;

-- Restrict tables whose rows carry sensitive state. Policies use the mapped
-- PostgreSQL role and app.username set by DbConnectionFactory per request.
ALTER TABLE cs.alert ENABLE ROW LEVEL SECURITY;
ALTER TABLE cs.alert FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS cs_alert_analyst ON cs.alert;
CREATE POLICY cs_alert_analyst ON cs.alert FOR ALL TO cs_admin, cs_analyst USING (TRUE) WITH CHECK (TRUE);
DROP POLICY IF EXISTS cs_alert_viewer ON cs.alert;
CREATE POLICY cs_alert_viewer ON cs.alert FOR SELECT TO cs_viewer
    USING (status IN ('OPEN'::cs.alert_status, 'ACKNOWLEDGED'::cs.alert_status));

ALTER TABLE cs.network_event ENABLE ROW LEVEL SECURITY;
ALTER TABLE cs.network_event FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS cs_event_read ON cs.network_event;
CREATE POLICY cs_event_read ON cs.network_event FOR SELECT TO cs_admin, cs_analyst, cs_viewer
    USING (
        current_user = 'cs_admin'
        OR batch_id IS NULL
        OR EXISTS (SELECT 1 FROM cs.batch b WHERE b.batch_id=network_event.batch_id AND b.status='DONE')
    );

ALTER TABLE cs.network_event_flat ENABLE ROW LEVEL SECURITY;
ALTER TABLE cs.network_event_flat FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS cs_flat_event_read ON cs.network_event_flat;
CREATE POLICY cs_flat_event_read ON cs.network_event_flat FOR SELECT TO cs_admin, cs_analyst, cs_viewer
    USING (
        current_user = 'cs_admin'
        OR batch_id IS NULL
        OR EXISTS (SELECT 1 FROM cs.batch b WHERE b.batch_id=network_event_flat.batch_id AND b.status='DONE')
    );

ALTER TABLE cs.batch ENABLE ROW LEVEL SECURITY;
ALTER TABLE cs.batch FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS cs_batch_admin_analyst ON cs.batch;
CREATE POLICY cs_batch_admin_analyst ON cs.batch FOR SELECT TO cs_admin, cs_analyst USING (TRUE);
DROP POLICY IF EXISTS cs_batch_viewer ON cs.batch;
CREATE POLICY cs_batch_viewer ON cs.batch FOR SELECT TO cs_viewer USING (status='DONE');

ALTER TABLE cs.login_event ENABLE ROW LEVEL SECURITY;
ALTER TABLE cs.login_event FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS cs_login_event_read ON cs.login_event;
CREATE POLICY cs_login_event_read ON cs.login_event FOR SELECT TO cs_admin, cs_analyst, cs_viewer
    USING (
        current_user = 'cs_admin'
        OR batch_id IS NULL
        OR EXISTS (SELECT 1 FROM cs.batch b WHERE b.batch_id=login_event.batch_id AND b.status='DONE')
    );

ALTER TABLE cs.app_user ENABLE ROW LEVEL SECURITY;
ALTER TABLE cs.app_user FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS rls_app_user_self ON cs.app_user;
DROP POLICY IF EXISTS cs_user_auth ON cs.app_user;
CREATE POLICY cs_user_auth ON cs.app_user FOR ALL TO cs_auth USING (TRUE) WITH CHECK (TRUE);
DROP POLICY IF EXISTS cs_user_admin ON cs.app_user;
CREATE POLICY cs_user_admin ON cs.app_user FOR ALL TO cs_admin USING (TRUE) WITH CHECK (TRUE);
DROP POLICY IF EXISTS cs_user_self ON cs.app_user;
CREATE POLICY cs_user_self ON cs.app_user FOR SELECT TO cs_analyst, cs_viewer
    USING (username = current_setting('app.username', true));
DROP POLICY IF EXISTS cs_user_self_update ON cs.app_user;
CREATE POLICY cs_user_self_update ON cs.app_user FOR UPDATE TO cs_analyst, cs_viewer
    USING (username = current_setting('app.username', true))
    WITH CHECK (username = current_setting('app.username', true));

ALTER TABLE cs.alert_evidence ENABLE ROW LEVEL SECURITY;
ALTER TABLE cs.alert_evidence FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS cs_evidence_analyst ON cs.alert_evidence;
CREATE POLICY cs_evidence_analyst ON cs.alert_evidence FOR ALL TO cs_admin, cs_analyst
    USING (TRUE) WITH CHECK (TRUE);
DROP POLICY IF EXISTS cs_evidence_viewer ON cs.alert_evidence;
CREATE POLICY cs_evidence_viewer ON cs.alert_evidence FOR SELECT TO cs_viewer
    USING (EXISTS (SELECT 1 FROM cs.alert a WHERE a.alert_id=alert_evidence.alert_id));

ALTER TABLE cs.user_notification_preference ENABLE ROW LEVEL SECURITY;
ALTER TABLE cs.user_notification_preference FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS cs_notification_self ON cs.user_notification_preference;
CREATE POLICY cs_notification_self ON cs.user_notification_preference FOR ALL TO cs_analyst, cs_viewer
    USING (EXISTS (SELECT 1 FROM cs.app_user u WHERE u.user_id=user_notification_preference.user_id
                   AND u.username=current_setting('app.username', true)))
    WITH CHECK (EXISTS (SELECT 1 FROM cs.app_user u WHERE u.user_id=user_notification_preference.user_id
                        AND u.username=current_setting('app.username', true)));
DROP POLICY IF EXISTS cs_notification_admin ON cs.user_notification_preference;
CREATE POLICY cs_notification_admin ON cs.user_notification_preference FOR ALL TO cs_admin USING (TRUE) WITH CHECK (TRUE);

ALTER TABLE cs.model_inference ENABLE ROW LEVEL SECURITY;
ALTER TABLE cs.model_inference FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS cs_inference_read ON cs.model_inference;
CREATE POLICY cs_inference_read ON cs.model_inference FOR SELECT TO cs_admin, cs_analyst, cs_viewer USING (TRUE);
DROP POLICY IF EXISTS cs_inference_insert ON cs.model_inference;
CREATE POLICY cs_inference_insert ON cs.model_inference FOR INSERT TO cs_admin, cs_analyst WITH CHECK (TRUE);
DROP POLICY IF EXISTS cs_inference_update ON cs.model_inference;
CREATE POLICY cs_inference_update ON cs.model_inference FOR UPDATE TO cs_admin, cs_analyst USING (TRUE) WITH CHECK (TRUE);

COMMENT ON TABLE cs.model_scoring_queue IS
    'Durable outbox for automatically scoring completed UNSW-NB15 ETL batches.';
