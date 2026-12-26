ALTER TABLE cs.app_user
    ADD COLUMN IF NOT EXISTS full_name VARCHAR(150),
    ADD COLUMN IF NOT EXISTS department VARCHAR(150),
    ADD COLUMN IF NOT EXISTS institution VARCHAR(150);

CREATE UNIQUE INDEX IF NOT EXISTS uq_app_user_email_lower
    ON cs.app_user (lower(email))
    WHERE email IS NOT NULL AND email <> '';

CREATE TABLE IF NOT EXISTS cs.user_notification_preference (
    user_id        INTEGER NOT NULL REFERENCES cs.app_user (user_id) ON DELETE CASCADE,
    preference_key VARCHAR(50) NOT NULL,
    enabled        BOOLEAN NOT NULL,
    updated_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT pk_user_notification_preference PRIMARY KEY (user_id, preference_key)
);
