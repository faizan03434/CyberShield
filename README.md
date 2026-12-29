# CyberShield

A PostgreSQL 16 security-event analytics prototype built for the Database Management Systems course at **UET Lahore**.  
CyberShield is an academic demonstration of advanced DBMS concepts — partitioning, ACID/MVCC, RBAC, pgAudit, and analytics — applied to network-intrusion datasets. It is **not** a real intrusion-detection system.

---

## Team Members

| Name | Roll No. |
|------|----------|
| *(add name)* | *(add roll no.)* |
| *(add name)* | *(add roll no.)* |
| *(add name)* | *(add roll no.)* |

---

## Quick Start

```bash
# 1. Clone the repository
git clone <repo-url>
cd CyberShield

# 2. Configure environment
cp .env.example .env
# Set strong POSTGRES_PASSWORD and JWT_SECRETKEY values. Configure SMTP_* for email OTP.
# Generate JWT_SECRETKEY with: openssl rand -hex 32

# 3. Build and start PostgreSQL, model service, API, and dashboard
docker compose up --build -d

# 4. Verify service status
docker compose ps
```

The dashboard is available at `http://localhost:5173`, the API at
`http://localhost:5082`, and PostgreSQL at `localhost:${POSTGRES_PORT}` (default
**5432**). The model service stays on the Compose network. PostgreSQL includes
pgAudit and pg_stat_statements.

---

## Folder Overview

```
CyberShield/
├── benchmarks/
│   └── results/          # JSON query-benchmark outputs (git-ignored)
├── dashboard/            # React + Chart.js frontend
├── data/                 # Raw datasets — NEVER committed (git-ignored)
├── db/
│   ├── Dockerfile        # postgres:16 + pgAudit image
│   ├── functions/        # Stored procedures and PL/pgSQL functions
│   ├── migrations/       # Ordered SQL migration files (run by initdb)
│   ├── recovery/         # Backup / PITR scripts and configs
│   ├── roles/            # RBAC role-definition scripts
│   ├── tests/            # pgTAP or SQL-level tests
│   └── views/            # Materialized and regular view definitions
├── docs/                 # Design documents, ER diagrams, reports
├── etl/                  # Python/Pandas ETL pipeline
├── ml/                   # Reproducible UNSW-NB15 classifier training
├── scripts/              # Utility shell/Python scripts
├── src/                  # ASP.NET Core Web API (Npgsql)
├── docker-compose.yml
├── .env.example
└── README.md
```

---

## Datasets

| Dataset | Purpose |
|---------|---------|
| UNSW-NB15 (~2.54 M rows) | Primary analytics workload |
| CIC-IDS2017 (subset) | Cross-dataset validation |
| Synthetic login / DB activity logs | RBAC, audit, and trigger demos |

> Dataset labels are used **only** for post-hoc evaluation and are never fed into the detection logic as input features.

### Train the baseline classifier

With the Python environment active and dependencies installed, run:

```bash
python -m ml.train_unsw
```

This uses the local CSV contents with the canonical UNSW split sizes. In this
workspace, the 175,341-row split is stored in `UNSW_NB15_testing-set.csv` and
the 82,332-row split in `UNSW_NB15_training-set.csv`, so the command trains on
the former and evaluates on the latter. The binary `label` is the target;
`attack_cat` and `id` are excluded from input features. The model is written to
`models/unsw_nb15.joblib` with its tuned decision threshold, and
evaluation metrics to `models/unsw_nb15_metrics.json`. The threshold is chosen
by maximizing attack F1 on a stratified validation slice of the training data;
the separate test split is only used for the final comparison.
The compact training CSV contains a `rate` column that is absent from the raw
ETL format, so `rate` is excluded from model inputs along with `id` and labels.

### Run model inference

Install the model service dependencies and start it from the workspace root:

```bash
python -m pip install -r ml/requirements.txt
python -m uvicorn ml.api:app --host 127.0.0.1 --port 8001
```

The service exposes `GET /health` and `POST /predict`. The authenticated ASP.NET
API proxies scoring through `GET /api/detections/model-health` and
`POST /api/detections/score`. Score requests provide an existing event's
`eventId` and `eventTime`; the API loads only model features from that database
row. Analyst/admin requests are recorded in `cs.model_inference`; attack
predictions create an alert with linked event evidence. Scoring is idempotent
for each event and model version.

Migrations V012–V015 add ML flow fields, inference records, user settings,
automatic UNSW batch scoring, PostgreSQL row policies, and the alert workflow
functions, history triggers, and materialized views. Completed UNSW ETL
batches enter a durable scoring queue; the API worker scores their events and
links attack decisions to alerts. New database containers apply all migrations
on first start. For a volume created before these migrations, run
`pwsh -File scripts/apply_current_migrations.ps1` after starting PostgreSQL.

Run the model schema/runtime tests with:

```bash
python -m unittest discover -s ml/tests -v
```

---

## Key DBMS Features Demonstrated

- Range-partitioned `network_event` table with composite PK (`event_time`, `event_id`)
- ETL staging → bulk `COPY` load with provenance and idempotency (`ingest_registry`)
- ACID / MVCC / isolation-level demos and deadlock tests
- B-tree, composite, and BRIN indexes
- Materialized views with scheduled refresh
- Stored procedures and row-versioning triggers (`record_history`)
- SHA-256 hash chain in `audit_log`
- RBAC + Row-Level Security (RLS) with `app_user` / `role` tables
- pgAudit session and object auditing
- Backup and restore (pg_dump / pg_restore, PITR optional)
- Backend: ASP.NET Core Web API via Npgsql
- Frontend: React + Chart.js dashboard

### Backup and restore

With Docker Compose running, create a custom-format backup archive:

```powershell
pwsh -File db/recovery/backup.ps1
```

Verify that it can be restored into a temporary database:

```powershell
pwsh -File db/recovery/verify-backup.ps1 -BackupFile db/recovery/backups/<archive>.dump
```

Restore to the configured database only after checking the archive and target:

```powershell
pwsh -File db/recovery/restore.ps1 -BackupFile db/recovery/backups/<archive>.dump -Confirm
```

Archives are stored under the ignored `db/recovery/backups/` directory. Set a
host Task Scheduler or cron job to run the backup script; retention cleanup and
point-in-time recovery still need explicit host/WAL configuration.
