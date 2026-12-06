-- =============================================================================
-- V002 · role, app_user, detection_rule, login_event
-- =============================================================================
-- Design notes (3NF rationale):
--   • "role" is extracted into its own table rather than stored as a plain
--     VARCHAR on app_user so that permission metadata (description, created_at)
--     is held in one place and FK integrity is enforced. This eliminates the
--     update anomaly that would exist if the same role name were repeated across
--     many app_user rows.
--   • app_user is the application-layer identity table; it maps to PostgreSQL
--     roles through the "pg_role_name" column so that RLS policies can compare
--     current_user against app_user.username.
--   • detection_rule stores the analyst-authored rule definitions.  Rules are
--     intentionally decoupled from alert: a rule may fire zero or many alerts
--     and can be disabled without deleting historical alert data.
--   • login_event records authentication attempts (synthetic dataset).  It is
--     separate from network_event because its key facts (username, success flag,
--     auth method) are logically distinct from network-flow facts; merging them
--     would violate 3NF by mixing two independent entity types.
-- =============================================================================

SET search_path = cs, public;

-- ── role ──────────────────────────────────────────────────────────────────────

CREATE TABLE cs.role (
    role_id     SMALLINT        GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    role_name   VARCHAR(50)     NOT NULL,
    description TEXT,
    created_at  TIMESTAMPTZ     NOT NULL DEFAULT now(),

    CONSTRAINT uq_role_name UNIQUE (role_name)
);

COMMENT ON TABLE  cs.role           IS 'Application-layer role definitions (analyst, admin, viewer, …).';
COMMENT ON COLUMN cs.role.role_name IS 'Short mnemonic, e.g. "analyst", "admin", "readonly".';

-- Seed standard roles so FK from app_user is immediately usable.
INSERT INTO cs.role (role_name, description) VALUES
    ('admin',    'Full read/write access including schema changes'),
    ('analyst',  'Read access to events and alerts; can open/close alerts'),
    ('readonly', 'Read-only access to summary views');

-- ── app_user ──────────────────────────────────────────────────────────────────

CREATE TABLE cs.app_user (
    user_id      INTEGER         GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    username     VARCHAR(63)     NOT NULL,  -- matches max PostgreSQL role-name length
    email        VARCHAR(255),
    role_id      SMALLINT        NOT NULL   REFERENCES cs.role (role_id),
    pg_role_name VARCHAR(63),               -- corresponding PostgreSQL role, for RLS
    is_active    BOOLEAN         NOT NULL DEFAULT TRUE,
    created_at   TIMESTAMPTZ     NOT NULL DEFAULT now(),
    updated_at   TIMESTAMPTZ     NOT NULL DEFAULT now(),

    CONSTRAINT uq_app_user_username UNIQUE (username)
);

COMMENT ON TABLE  cs.app_user              IS 'Application-layer users; maps to PostgreSQL roles for RLS.';
COMMENT ON COLUMN cs.app_user.pg_role_name IS
    'The PostgreSQL role name that this user connects as. '
    'RLS policies compare current_user to this column.';
COMMENT ON COLUMN cs.app_user.is_active    IS 'Soft-delete flag; deactivated users cannot log in.';

-- ── detection_rule ────────────────────────────────────────────────────────────
-- Stores analyst-authored rules that the alert-generation procedure evaluates.
-- Keeping rule metadata here (rather than hard-coding thresholds in procedures)
-- allows rules to be updated without redeploying code.

CREATE TABLE cs.detection_rule (
    rule_id      INTEGER         GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    rule_name    VARCHAR(100)    NOT NULL,
    description  TEXT,
    -- The rule logic expressed as a SQL predicate fragment or JSON condition tree.
    -- Using TEXT keeps it schema-agnostic; the evaluation procedure interprets it.
    rule_body    TEXT            NOT NULL,
    severity     SMALLINT        NOT NULL DEFAULT 2
                                 CHECK (severity BETWEEN 1 AND 5),
                                 -- 1 = informational … 5 = critical
    is_active    BOOLEAN         NOT NULL DEFAULT TRUE,
    created_by   INTEGER         REFERENCES cs.app_user (user_id),
    created_at   TIMESTAMPTZ     NOT NULL DEFAULT now(),
    updated_at   TIMESTAMPTZ     NOT NULL DEFAULT now(),

    CONSTRAINT uq_rule_name UNIQUE (rule_name)
);

COMMENT ON TABLE  cs.detection_rule          IS
    'Analyst-authored detection rules. Decoupled from alerts so rules can be '
    'toggled or versioned without destroying alert history.';
COMMENT ON COLUMN cs.detection_rule.severity IS
    '1 = informational, 2 = low, 3 = medium, 4 = high, 5 = critical.';
COMMENT ON COLUMN cs.detection_rule.rule_body IS
    'SQL predicate or JSON condition tree interpreted by the alert procedure. '
    'Stored as TEXT to remain flexible across rule-engine implementations.';

-- ── login_event ───────────────────────────────────────────────────────────────
-- Records authentication attempts from the synthetic login dataset.
--
-- Why separate from network_event?
--   Login events have a different grain (per authentication attempt, identified
--   by username + timestamp) versus network flows (per 5-tuple + window).
--   Storing them together would create NULLs in almost every column on one side
--   of a combined table — a classic 3NF violation.  The two tables are linked
--   only when an alert bridges both via alert_evidence.

CREATE TABLE cs.login_event (
    login_id        BIGINT          GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    event_time      TIMESTAMPTZ     NOT NULL,
    username        VARCHAR(63)     NOT NULL,
    source_ip       INET,
    destination_ip  INET,
    auth_method     VARCHAR(30),    -- e.g. 'password', 'kerberos', 'certificate'
    success         BOOLEAN         NOT NULL,
    failure_reason  VARCHAR(100),   -- NULL when success = TRUE
    session_id      VARCHAR(64),    -- application session token or OS session ID
    user_agent      TEXT,
    -- Provenance
    batch_id        INTEGER,        -- FK added in V003 after batch table exists
    created_at      TIMESTAMPTZ     NOT NULL DEFAULT now()
);

COMMENT ON TABLE  cs.login_event               IS
    'Authentication-attempt log from synthetic dataset. '
    'Separate from network_event (different grain and key facts).';
COMMENT ON COLUMN cs.login_event.failure_reason IS
    'Human-readable reason for failed login; NULL on success.';
COMMENT ON COLUMN cs.login_event.batch_id       IS
    'FK to cs.batch added in V003 once that table is created.';

-- Index to support per-user and per-IP timeline queries.
CREATE INDEX ix_login_event_username   ON cs.login_event (username, event_time DESC);
CREATE INDEX ix_login_event_source_ip  ON cs.login_event (source_ip, event_time DESC);
