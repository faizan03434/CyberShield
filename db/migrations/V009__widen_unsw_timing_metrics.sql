-- UNSW-NB15 inter-packet timing and jitter values exceed 9,999 in the raw
-- dataset. Keep six decimal places while allowing up to ten integer digits.
ALTER TABLE cs.network_event
    ALTER COLUMN sinpkt TYPE NUMERIC(16, 6),
    ALTER COLUMN dinpkt TYPE NUMERIC(16, 6),
    ALTER COLUMN sjit   TYPE NUMERIC(16, 6),
    ALTER COLUMN djit   TYPE NUMERIC(16, 6);

ALTER TABLE cs.network_event_flat
    ALTER COLUMN sinpkt TYPE NUMERIC(16, 6),
    ALTER COLUMN dinpkt TYPE NUMERIC(16, 6),
    ALTER COLUMN sjit   TYPE NUMERIC(16, 6),
    ALTER COLUMN djit   TYPE NUMERIC(16, 6);
