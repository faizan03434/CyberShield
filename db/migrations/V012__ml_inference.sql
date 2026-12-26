-- =============================================================================
-- V012 · ML-compatible flow fields and idempotent model inference records
-- =============================================================================

ALTER TABLE cs.network_event
    ADD COLUMN IF NOT EXISTS sload NUMERIC(24, 8),
    ADD COLUMN IF NOT EXISTS dload NUMERIC(24, 8),
    ADD COLUMN IF NOT EXISTS tcprtt NUMERIC(12, 6),
    ADD COLUMN IF NOT EXISTS synack NUMERIC(12, 6),
    ADD COLUMN IF NOT EXISTS ackdat NUMERIC(12, 6);

ALTER TABLE cs.network_event_flat
    ADD COLUMN IF NOT EXISTS sload NUMERIC(24, 8),
    ADD COLUMN IF NOT EXISTS dload NUMERIC(24, 8),
    ADD COLUMN IF NOT EXISTS tcprtt NUMERIC(12, 6),
    ADD COLUMN IF NOT EXISTS synack NUMERIC(12, 6),
    ADD COLUMN IF NOT EXISTS ackdat NUMERIC(12, 6);

INSERT INTO cs.detection_rule (rule_name, description, rule_body, severity)
VALUES (
    'UNSW-NB15 ML baseline',
    'Random Forest model prediction for binary UNSW-NB15 attack detection.',
    'Create an alert when the versioned model predicts attack probability at or above its stored threshold.',
    4
)
ON CONFLICT (rule_name) DO NOTHING;

CREATE TABLE IF NOT EXISTS cs.model_inference (
    network_event_time TIMESTAMPTZ NOT NULL,
    network_event_id   UUID        NOT NULL,
    model_version      VARCHAR(64) NOT NULL,
    attack_probability NUMERIC(9, 8) NOT NULL
        CHECK (attack_probability BETWEEN 0 AND 1),
    decision_threshold NUMERIC(9, 8) NOT NULL
        CHECK (decision_threshold BETWEEN 0 AND 1),
    predicted_label    SMALLINT NOT NULL CHECK (predicted_label IN (0, 1)),
    alert_id           UUID REFERENCES cs.alert (alert_id),
    created_at         TIMESTAMPTZ NOT NULL DEFAULT now(),

    CONSTRAINT pk_model_inference PRIMARY KEY
        (network_event_time, network_event_id, model_version),
    CONSTRAINT fk_model_inference_network_event
        FOREIGN KEY (network_event_time, network_event_id)
        REFERENCES cs.network_event (event_time, event_id)
);

CREATE INDEX IF NOT EXISTS ix_model_inference_label_time
    ON cs.model_inference (predicted_label, created_at DESC);

COMMENT ON TABLE cs.model_inference IS
    'Versioned ML decisions for stored network events. The composite key makes '
    'scoring idempotent per event and model version; attack decisions link to alerts.';
