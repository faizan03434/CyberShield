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
# Edit .env and set a strong POSTGRES_PASSWORD

# 3. Build and start the database container
docker compose up --build -d

# 4. Verify the container is healthy
docker compose ps
```

The PostgreSQL instance will be available at `localhost:${POSTGRES_PORT}` (default **5432**) with pgAudit and pg_stat_statements already loaded.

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
