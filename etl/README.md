# CyberShield ETL

Python package that ingests UNSW-NB15 and CIC-IDS2017 CSV files into the
PostgreSQL `cs.network_event` table with full provenance, idempotency, and
row-level rejection tracking.

---

## Setup

```bash
# From the workspace root
python -m venv .venv
source .venv/bin/activate        # Windows: .venv\Scripts\activate
pip install -r etl/requirements.txt

# Copy and populate .env
cp .env.example .env
# Set POSTGRES_USER, POSTGRES_PASSWORD, POSTGRES_DB, POSTGRES_PORT
```

The Docker Postgres container must be running (`docker compose up -d`) before
any ETL command that touches the database.

---

## Commands

### `profile` — inspect a CSV before loading

```bash
python -m etl.cli profile --dataset unsw --file data/UNSW_NB15_training-set.csv
python -m etl.cli profile --dataset unsw --file data/UNSW_NB15_training-set.csv --limit 50000
python -m etl.cli profile --dataset cic  --file data/Friday-WorkingHours.pcap_ISCX.csv --output benchmarks/results/cic_profile.json
```

Prints null rates, cardinality, timestamp range, and label distribution
(evaluation metadata only).  No data is written to the database.

---

### `load` — validate and bulk-load a dataset

```bash
# Full UNSW-NB15 load
python -m etl.cli load --dataset unsw --file data/UNSW_NB15_training-set.csv

# Test run: first 100 000 rows only
python -m etl.cli load --dataset unsw --file data/UNSW_NB15_training-set.csv --limit 100000

# CIC-IDS2017 subset
python -m etl.cli load --dataset cic --file data/Friday-WorkingHours.pcap_ISCX.csv
```

Re-running the same command against the same file is safe: rows already in
`cs.ingest_registry` are skipped (`skipped_rows` counter) and never
re-inserted into `cs.network_event`.

**What gets logged per run:**

| Field | Where stored |
|---|---|
| Dataset name | `cs.batch.dataset_name` |
| Source file path | `cs.batch.source_file` |
| File SHA-256 | `cs.batch.file_sha256` |
| Transform version | `cs.batch.error_message` (when status=DONE) |
| Row counts (attempted / loaded / skipped) | `cs.batch` |
| Timing (started\_at, finished\_at) | `cs.batch` |
| Per-row source identity | `cs.ingest_registry` |
| rows/sec | stderr log |
| Rejected rows + reasons | stderr log |

---

### `reconcile` — verify batch counts against the registry

```bash
python -m etl.cli reconcile
python -m etl.cli reconcile --dataset unsw
python -m etl.cli reconcile --output reports/reconcile.csv
```

Compares `cs.batch.loaded_rows` against the actual row count in
`cs.ingest_registry` for each batch.  Exits with code `1` if any
discrepancy is found, `0` if everything matches.

---

## Package layout

```
etl/
├── __init__.py          TRANSFORM_VERSION constant
├── config.py            DBSettings, ETLSettings, DatasetConfig registry
├── profile.py           CSV profiling (null rates, stats, label dist)
├── validate.py          Type coercion, timestamp parsing, row rejection
├── load.py              Staging → COPY → ingest_registry → network_event
├── cli.py               Click-free argparse CLI (profile / load / reconcile)
├── requirements.txt     Runtime dependencies
└── README.md            This file
```

---

## Pipeline flow

```
CSV file
  │
  ├─ profile.py ──────────────────────────────────► profile report (JSON)
  │
  └─ load.py
       │
       ├─ sha256_file()              hash source file
       ├─ CREATE cs.batch (RUNNING)  open provenance record
       │
       └─ per chunk (default 50 000 rows):
            │
            ├─ validate_chunk()      rename cols, parse timestamps,
            │                        coerce types, reject bad rows
            ├─ COPY → stage table    bulk load into session-scoped temp table
            ├─ INSERT ingest_registry ON CONFLICT DO NOTHING
            │                        idempotency gate
            └─ INSERT network_event  only newly registered rows, with
                                     batch_id + ingest_id provenance
       │
       └─ UPDATE cs.batch (DONE)     final counts + transform_version
```

---

## Idempotency

The key is `cs.ingest_registry.UNIQUE(dataset, source_file, row_id)`.

| Scenario | Result |
|---|---|
| First load of a file | All valid rows inserted; `loaded_rows = N` |
| Re-run same file | `skipped_rows = N`, `loaded_rows = 0` — no duplicates |
| Partial load (crash mid-run), then re-run | Only rows not yet in registry are inserted |
| Same row appears in two different files | Treated as two distinct source rows (different `source_file`) |

---

## Environment variables

| Variable | Default | Purpose |
|---|---|---|
| `POSTGRES_HOST` | `localhost` | DB host |
| `POSTGRES_PORT` | `5432` | DB port |
| `POSTGRES_DB` | `cybershield` | Database name |
| `POSTGRES_USER` | `cybershield` | DB user |
| `POSTGRES_PASSWORD` | *(required)* | DB password |
| `ETL_CHUNK_SIZE` | `50000` | Rows per chunk |
| `DATA_DIR` | `data` | Root directory for dataset files |
