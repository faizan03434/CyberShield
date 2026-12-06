-- =============================================================================
-- V005 · alert + alert_evidence
-- =============================================================================
-- Design notes:
--   • alert holds one row per fired detection; it is linked to the rule that
--     generated it (detection_rule) and carries lifecycle state via the
--     alert_status enum defined in V001.
--
--   • alert_evidence is a many-to-many bridge between an alert and the
--     specific network_event (or login_event) rows that contributed to it.
--     Keeping evidence separate from the alert itself is a 3NF decision:
--     a single alert can be supported by many events, and an event could
--     theoretically appear in multiple alerts (e.g. two overlapping rules).
--     Folding evidence into alert would require arrays or repeated columns,
--     neither of which satisfies first-normal form cleanly.
--
--   • FK to network_event uses the COMPOSITE key (event_time, event_id)
--     because that is the only PRIMARY KEY on the partitioned table.
--     PostgreSQL requires that the referenced columns form a PK or unique
--     constraint on the referenced table; a plain event_id FK would not
--     compile against a composite PK parent.
--
--   • login_event_id is a nullable alternative reference for evidence rows
--     that come from the login dataset rather than the network flow table.
--     Exactly one of (event_time + network_event_id) or login_event_id
--     should be non-NULL; this is enforced by the CHECK constraint below.
-- =============================================================================

SET search_path = cs, public;

-- ── alert ─────────────────────────────────────────────────────────────────────

CREATE TABLE cs.alert (
    alert_id        UUID            NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
    rule_id         INTEGER         NOT NULL REFERENCES cs.detection_rule (rule_id),
    severity        SMALLINT        NOT NULL
                                    CHECK (severity BETWEEN 1 AND 5),
    status          cs.alert_status NOT NULL DEFAULT 'OPEN',

    -- Time window that triggered this alert (may span multiple events).
    window_start    TIMESTAMPTZ     NOT NULL,
    window_end      TIMESTAMPTZ     NOT NULL,
    CHECK (window_end >= window_start),

    -- Human-readable summary generated at rule-fire time.
    summary         TEXT,

    -- Analyst workflow columns.
    assigned_to     INTEGER         REFERENCES cs.app_user (user_id),
    acknowledged_at TIMESTAMPTZ,
    closed_at       TIMESTAMPTZ,
    resolution_note TEXT,

    -- Provenance.
    created_at      TIMESTAMPTZ     NOT NULL DEFAULT now(),
    updated_at      TIMESTAMPTZ     NOT NULL DEFAULT now()
);

COMMENT ON TABLE  cs.alert                 IS
    'One row per fired detection rule instance.  Lifecycle managed via status enum.';
COMMENT ON COLUMN cs.alert.window_start    IS
    'Earliest event_time among the contributing evidence rows.';
COMMENT ON COLUMN cs.alert.window_end      IS
    'Latest event_time among the contributing evidence rows.';
COMMENT ON COLUMN cs.alert.severity        IS
    '1 = informational … 5 = critical. Copied from rule at fire time so that '
    'rule severity changes do not retroactively alter open alerts.';

-- Status-based queue index (analysts filter by OPEN / ACKNOWLEDGED).
CREATE INDEX ix_alert_status       ON cs.alert (status, created_at DESC);
-- Rule-level incident history.
CREATE INDEX ix_alert_rule_id      ON cs.alert (rule_id, created_at DESC);
-- Analyst assignment queue.
CREATE INDEX ix_alert_assigned_to  ON cs.alert (assigned_to) WHERE assigned_to IS NOT NULL;

-- ── alert_evidence ────────────────────────────────────────────────────────────

CREATE TABLE cs.alert_evidence (
    evidence_id         BIGINT      GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    alert_id            UUID        NOT NULL REFERENCES cs.alert (alert_id) ON DELETE CASCADE,

    -- Reference to a network_event row.
    -- Both columns must be provided together because network_event's PK is
    -- composite (event_time, event_id).
    network_event_time  TIMESTAMPTZ,            -- partition key column
    network_event_id    UUID,                   -- UUID portion of PK

    -- Alternative reference to a login_event row.
    login_event_id      BIGINT      REFERENCES cs.login_event (login_id),

    -- Exactly one evidence type must be set.
    CONSTRAINT chk_evidence_source CHECK (
        (
            -- Network evidence: both FK columns provided, login column NULL.
            network_event_time IS NOT NULL
            AND network_event_id IS NOT NULL
            AND login_event_id IS NULL
        )
        OR
        (
            -- Login evidence: login FK provided, network columns NULL.
            login_event_id IS NOT NULL
            AND network_event_time IS NULL
            AND network_event_id IS NULL
        )
    ),

    -- FK to the composite PK on the partitioned table.
    -- PostgreSQL resolves this correctly through partition inheritance.
    CONSTRAINT fk_evidence_network_event
        FOREIGN KEY (network_event_time, network_event_id)
        REFERENCES cs.network_event (event_time, event_id),

    -- Optional annotation: why this event was included as evidence.
    relevance_note  TEXT,
    added_at        TIMESTAMPTZ NOT NULL DEFAULT now()
);

COMMENT ON TABLE  cs.alert_evidence IS
    'Bridge table linking an alert to the specific events that triggered it. '
    'An alert may have many evidence rows; an event may appear in multiple alerts. '
    'Exactly one of (network_event_time + network_event_id) or login_event_id '
    'must be non-NULL per row.';

COMMENT ON COLUMN cs.alert_evidence.network_event_time IS
    'Partition-key portion of the composite FK to cs.network_event. '
    'Must match the network_event_id''s actual event_time.';

-- Note: chk_evidence_source is a CHECK constraint, not a column.
-- Constraints cannot be commented via COMMENT ON COLUMN.

-- Evidence lookup by alert (most common join direction).
CREATE INDEX ix_ae_alert_id         ON cs.alert_evidence (alert_id);
-- Reverse lookup: "which alerts reference this network event?"
CREATE INDEX ix_ae_network_event    ON cs.alert_evidence (network_event_time, network_event_id)
    WHERE network_event_id IS NOT NULL;
-- Reverse lookup for login events.
CREATE INDEX ix_ae_login_event      ON cs.alert_evidence (login_event_id)
    WHERE login_event_id IS NOT NULL;
