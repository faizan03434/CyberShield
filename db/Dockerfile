# ── CyberShield DB image ──────────────────────────────────────────────────────
# Extends the official postgres:16 image with pgAudit and pg_stat_statements.
# pg_stat_statements ships with PostgreSQL; pgAudit must be compiled/installed.
FROM postgres:16

RUN apt-get update \
    && apt-get install -y --no-install-recommends \
        postgresql-16-pgaudit \
    && rm -rf /var/lib/apt/lists/*
