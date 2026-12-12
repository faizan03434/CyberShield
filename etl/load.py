"""
load.py — staging, COPY bulk load, idempotent insert into network_event
=======================================================================
Pipeline per chunk
------------------
  1. validate_chunk()           — type-coerce, reject bad rows
  2. create_stage_table()       — temp table (session-scoped, no WAL)
  3. copy_to_stage()            — psycopg2 copy_expert for maximum throughput
  4. insert_ingest_registry()   — INSERT … ON CONFLICT DO NOTHING; returns
                                  only the ingest_ids that were newly created
  5. copy_stage_to_target()     — INSERT INTO cs.network_event … SELECT …
                                  WHERE ingest_id IN (new_ids)
  6. update_batch()             — running counts on cs.batch
  7. finalise_batch()           — set status=DONE / FAILED, finished_at

Idempotency guarantee
---------------------
Step 4 is the gate: if (dataset, source_file, row_id) already exists in
cs.ingest_registry the conflict is silently ignored and that row_id is NOT
in the new_ids set, so it is never re-inserted into cs.network_event.

Provenance columns written per row
-----------------------------------
  batch_id          → FK to cs.batch
  ingest_id         → FK to cs.ingest_registry (the newly created row)

Provenance carried in cs.batch
-------------------------------
  dataset_name, source_file, file_sha256, row_count, loaded_rows,
  skipped_rows, started_at, finished_at, status, created_by

Transform version is logged in the batch's error_message field (overloaded
as a metadata field when status=DONE) and in Python's logging output.
"""

from __future__ import annotations

import io
import logging
import time
from pathlib import Path
from typing import Iterator, List, Optional, Tuple

import pandas as pd
import psycopg2
import psycopg2.extras

from . import TRANSFORM_VERSION
from .config import DatasetConfig, DBSettings, ETLSettings, db_settings, etl_settings
from .profile import sha256_file
from .validate import TARGET_COLUMNS, validate_chunk

logger = logging.getLogger(__name__)

# Columns written to the stage table (excludes generated columns).
# 'total_bytes' is GENERATED ALWAYS STORED — cannot be supplied by INSERT.
# 'event_id' has a DB DEFAULT (gen_random_uuid()) — also excluded.
_STAGE_COLS = [
    c for c in sorted(TARGET_COLUMNS)
    if c not in ("event_id", "ingest_id")  # ingest_id added after registry step
]

_REGISTRY_COLS = ["dataset", "source_file", "row_id", "batch_id"]


# ---------------------------------------------------------------------------
# Public entry point
# ---------------------------------------------------------------------------

def load_file(
    csv_path: Path,
    dataset_cfg: DatasetConfig,
    limit: Optional[int] = None,
    db: Optional[DBSettings] = None,
    settings: Optional[ETLSettings] = None,
) -> dict:
    """
    Load *csv_path* into cs.network_event.

    Returns a summary dict with keys: batch_id, loaded_rows, skipped_rows,
    rejected_rows, elapsed_sec, rows_per_sec.
    """
    db = db or db_settings()
    settings = settings or etl_settings()
    csv_path = Path(csv_path)

    logger.info(
        "Starting load: dataset=%s file=%s limit=%s transform_version=%s",
        dataset_cfg.name, csv_path, limit, TRANSFORM_VERSION,
    )

    file_hash = sha256_file(csv_path)
    t_start = time.perf_counter()

    conn = psycopg2.connect(db.dsn)
    conn.autocommit = False

    try:
        batch_id = _create_batch(conn, dataset_cfg.name, str(csv_path), file_hash)
        logger.info("Batch created: batch_id=%d", batch_id)

        total_rows_attempted = 0
        total_loaded = 0
        total_skipped = 0
        total_rejected = 0
        chunk_index = 0

        for chunk_df, chunk_offset in _read_chunks(csv_path, dataset_cfg, settings, limit):
            chunk_rows = len(chunk_df)
            total_rows_attempted += chunk_rows

            result = validate_chunk(
                chunk_df,
                dataset_cfg,
                source_file=str(csv_path),
                chunk_offset=chunk_offset,
            )
            total_rejected += result.rejected_count

            if result.clean.empty:
                logger.debug("Chunk %d: all rows rejected, skipping.", chunk_index)
                chunk_index += 1
                continue

            clean = result.clean.copy()

            # Assign row_ids: 0-based index within the source file.
            row_ids = list(range(chunk_offset, chunk_offset + len(clean)))

            # -- Stage → registry → target, all in one transaction per chunk --
            with conn:   # savepoint per chunk; roll back only the failing chunk
                loaded, skipped = _load_chunk(
                    conn=conn,
                    df=clean,
                    row_ids=row_ids,
                    batch_id=batch_id,
                    dataset=dataset_cfg.name,
                    source_file=str(csv_path),
                    settings=settings,
                )

            total_loaded += loaded
            total_skipped += skipped

            elapsed_so_far = time.perf_counter() - t_start
            rps = total_loaded / elapsed_so_far if elapsed_so_far > 0 else 0
            logger.info(
                "Chunk %d: loaded=%d skipped=%d rejected=%d | "
                "cumulative: loaded=%d skipped=%d | %.0f rows/sec",
                chunk_index, loaded, skipped, result.rejected_count,
                total_loaded, total_skipped, rps,
            )
            chunk_index += 1

        _finalise_batch(
            conn=conn,
            batch_id=batch_id,
            row_count=total_rows_attempted,
            loaded_rows=total_loaded,
            skipped_rows=total_skipped,
            status="DONE",
            error_message=f"transform_version={TRANSFORM_VERSION}",
        )
        conn.commit()

    except Exception as exc:
        logger.exception("Load failed: %s", exc)
        try:
            _finalise_batch(
                conn=conn,
                batch_id=batch_id,  # type: ignore[possibly-undefined]
                row_count=total_rows_attempted,  # type: ignore
                loaded_rows=total_loaded,  # type: ignore
                skipped_rows=total_skipped,  # type: ignore
                status="FAILED",
                error_message=str(exc)[:500],
            )
            conn.commit()
        except Exception:
            pass
        raise
    finally:
        conn.close()

    elapsed = round(time.perf_counter() - t_start, 2)
    rps = round(total_loaded / elapsed, 1) if elapsed > 0 else 0

    summary = {
        "batch_id":     batch_id,
        "loaded_rows":  total_loaded,
        "skipped_rows": total_skipped,
        "rejected_rows": total_rejected,
        "elapsed_sec":  elapsed,
        "rows_per_sec": rps,
    }
    logger.info("Load complete: %s", summary)
    return summary


# ---------------------------------------------------------------------------
# Reconcile
# ---------------------------------------------------------------------------

def reconcile(
    dataset: Optional[str] = None,
    db: Optional[DBSettings] = None,
) -> pd.DataFrame:
    """
    Compare cs.batch counts against cs.ingest_registry for each batch.
    Returns a DataFrame flagging batches where loaded_rows ≠ registry count.
    """
    db = db or db_settings()
    sql = """
        SELECT
            b.batch_id,
            b.dataset_name,
            b.source_file,
            b.status,
            b.loaded_rows       AS batch_loaded,
            b.skipped_rows      AS batch_skipped,
            COUNT(ir.ingest_id) AS registry_rows,
            b.loaded_rows - COUNT(ir.ingest_id)::INT AS discrepancy
        FROM cs.batch b
        LEFT JOIN cs.ingest_registry ir USING (batch_id)
        {where}
        GROUP BY b.batch_id
        ORDER BY b.batch_id DESC
    """
    where = "WHERE b.dataset_name = %(dataset)s" if dataset else ""
    sql = sql.format(where=where)

    conn = psycopg2.connect(db.dsn)
    try:
        df = pd.read_sql(sql, conn, params={"dataset": dataset} if dataset else None)
    finally:
        conn.close()

    flagged = df[df["discrepancy"].abs() > 0]
    if flagged.empty:
        logger.info("Reconcile: all batches match registry counts.")
    else:
        logger.warning("Reconcile: %d batch(es) have discrepancies.", len(flagged))
    return df


# ---------------------------------------------------------------------------
# Internal: batch lifecycle
# ---------------------------------------------------------------------------

def _create_batch(
    conn: psycopg2.extensions.connection,
    dataset_name: str,
    source_file: str,
    file_sha256: str,
) -> int:
    with conn.cursor() as cur:
        cur.execute(
            """
            INSERT INTO cs.batch
                (dataset_name, source_file, file_sha256, status)
            VALUES (%s, %s, %s, 'RUNNING')
            RETURNING batch_id
            """,
            (dataset_name, source_file, file_sha256),
        )
        batch_id: int = cur.fetchone()[0]
    conn.commit()
    return batch_id


def _finalise_batch(
    conn: psycopg2.extensions.connection,
    batch_id: int,
    row_count: int,
    loaded_rows: int,
    skipped_rows: int,
    status: str,
    error_message: Optional[str] = None,
) -> None:
    with conn.cursor() as cur:
        cur.execute(
            """
            UPDATE cs.batch SET
                row_count     = %s,
                loaded_rows   = %s,
                skipped_rows  = %s,
                status        = %s,
                finished_at   = clock_timestamp(),
                error_message = %s
            WHERE batch_id = %s
            """,
            (row_count, loaded_rows, skipped_rows, status, error_message, batch_id),
        )


# ---------------------------------------------------------------------------
# Internal: per-chunk load pipeline
# ---------------------------------------------------------------------------

def _load_chunk(
    conn: psycopg2.extensions.connection,
    df: pd.DataFrame,
    row_ids: List[int],
    batch_id: int,
    dataset: str,
    source_file: str,
    settings: ETLSettings,
) -> Tuple[int, int]:
    """
    Returns (loaded, skipped) counts for this chunk.
    All work happens inside the caller's transaction (conn.autocommit=False).
    """
    stage_table = f"{settings.stage_schema}.{settings.stage_table}"

    # 1. Create (or truncate) session-scoped temp staging table.
    _ensure_stage_table(conn, stage_table, df)

    # 2. COPY chunk into stage.
    _copy_to_stage(conn, stage_table, df)

    # 3. Insert into ingest_registry (ON CONFLICT DO NOTHING).
    #    Returns only ingest_ids that were newly created.
    new_ingest_ids, skipped = _insert_registry(
        conn, dataset, source_file, row_ids, batch_id
    )
    loaded_candidate = len(new_ingest_ids)

    if not new_ingest_ids:
        logger.debug("All %d rows in chunk already in registry — skipped.", len(row_ids))
        return 0, skipped

    # 4. Insert from stage into network_event using new ingest_ids as the gate.
    inserted = _insert_network_events(
        conn, stage_table, batch_id, dataset, source_file, row_ids, new_ingest_ids
    )

    return inserted, skipped


def _ensure_stage_table(
    conn: psycopg2.extensions.connection,
    stage_table: str,
    df: pd.DataFrame,
) -> None:
    """
    Create a temporary staging table matching the clean DataFrame's columns.
    Uses TEMP so it is session-scoped and requires no manual cleanup.
    Uses UNLOGGED semantics (TEMP tables skip WAL by default in PG).
    """
    # Build column definitions dynamically from the DataFrame dtypes.
    col_defs = []
    for col in df.columns:
        if col in ("src_ip", "dst_ip"):
            col_defs.append(f"{col} TEXT")           # validated IP strings
        elif col == "event_time":
            col_defs.append(f"{col} TIMESTAMPTZ")
        elif col == "batch_id":
            col_defs.append(f"{col} INTEGER")
        else:
            col_defs.append(f"{col} TEXT")           # all others as text; PG casts on INSERT

    col_defs_sql = ", ".join(col_defs)

    with conn.cursor() as cur:
        # stage_table may already exist from a prior chunk in the same session.
        cur.execute(f"TRUNCATE TABLE IF EXISTS {stage_table}")
        # Create only if it does not exist yet.
        cur.execute(
            f"""
            CREATE TEMP TABLE IF NOT EXISTS {stage_table.split('.')[-1]} (
                _row_id BIGINT,
                {col_defs_sql}
            ) ON COMMIT DELETE ROWS
            """
        )


def _copy_to_stage(
    conn: psycopg2.extensions.connection,
    stage_table: str,
    df: pd.DataFrame,
) -> None:
    """
    Bulk-load the DataFrame into the stage table using COPY FROM STDIN.
    This bypasses row-by-row execute() overhead and is 10–100× faster for
    large chunks.
    """
    table_name = stage_table.split(".")[-1]
    # Include _row_id as the first column so we can correlate back.
    cols = ["_row_id"] + list(df.columns)
    df_copy = df.copy()
    df_copy.insert(0, "_row_id", range(len(df)))   # local sequence; not the source row_id

    buf = io.StringIO()
    df_copy.to_csv(buf, index=False, header=False, na_rep=r"\N")
    buf.seek(0)

    col_list = ", ".join(cols)
    with conn.cursor() as cur:
        cur.copy_expert(
            f"COPY {table_name} ({col_list}) FROM STDIN WITH (FORMAT csv, NULL '\\N')",
            buf,
        )
    logger.debug("COPY loaded %d rows into %s", len(df), table_name)


def _insert_registry(
    conn: psycopg2.extensions.connection,
    dataset: str,
    source_file: str,
    row_ids: List[int],
    batch_id: int,
) -> Tuple[List[int], int]:
    """
    INSERT INTO cs.ingest_registry … ON CONFLICT DO NOTHING.

    Returns (list_of_new_ingest_ids, skipped_count).
    The returned ingest_ids are in the same positional order as row_ids.
    """
    records = [(dataset, source_file, rid, batch_id) for rid in row_ids]

    with conn.cursor() as cur:
        psycopg2.extras.execute_values(
            cur,
            """
            INSERT INTO cs.ingest_registry (dataset, source_file, row_id, batch_id)
            VALUES %s
            ON CONFLICT (dataset, source_file, row_id) DO NOTHING
            RETURNING ingest_id, row_id
            """,
            records,
            page_size=5000,
        )
        returned = cur.fetchall()

    new_ingest_ids = [row[0] for row in returned]
    skipped = len(row_ids) - len(new_ingest_ids)
    return new_ingest_ids, skipped


def _insert_network_events(
    conn: psycopg2.extensions.connection,
    stage_table: str,
    batch_id: int,
    dataset: str,
    source_file: str,
    row_ids: List[int],
    new_ingest_ids: List[int],
) -> int:
    """
    INSERT INTO cs.network_event … SELECT from stage, joining on ingest_registry
    to attach ingest_id.  Only rows whose (dataset, source_file, row_id) is in
    the freshly created ingest_registry entries are inserted.

    Returns the number of rows actually inserted.
    """
    table_name = stage_table.split(".")[-1]

    # We need the mapping row_id → ingest_id from the registry for this batch.
    # Fetch it once to build the ingest_id list aligned with stage rows.
    with conn.cursor() as cur:
        cur.execute(
            """
            SELECT row_id, ingest_id
            FROM   cs.ingest_registry
            WHERE  batch_id    = %s
            AND    dataset     = %s
            AND    source_file = %s
            AND    ingest_id   = ANY(%s)
            """,
            (batch_id, dataset, source_file, new_ingest_ids),
        )
        mapping = {row[0]: row[1] for row in cur.fetchall()}

    if not mapping:
        return 0

    # Build the INSERT using the stage table joined to the registry mapping.
    # We use a VALUES list for the mapping to avoid a subquery scan.
    # Columns inserted: everything in TARGET_COLUMNS except generated ones.
    insert_cols = [
        c for c in sorted(TARGET_COLUMNS)
        if c not in ("event_id",)   # event_id is DB DEFAULT gen_random_uuid()
    ]
    # 'total_bytes' is GENERATED ALWAYS STORED — exclude it.
    insert_cols = [c for c in insert_cols if c != "total_bytes"]

    # Build the SELECT clause mapping stage columns → target types.
    # batch_id and ingest_id come from parameters, not the stage table.
    select_parts = []
    for col in insert_cols:
        if col == "batch_id":
            select_parts.append(f"{batch_id}::INTEGER AS batch_id")
        elif col == "ingest_id":
            select_parts.append("ir.ingest_id")
        elif col in ("src_ip", "dst_ip"):
            select_parts.append(f"s.{col}::INET")
        elif col == "event_time":
            select_parts.append(f"s.{col}::TIMESTAMPTZ")
        elif col in ("src_port", "dst_port", "spkts", "dpkts",
                     "swin", "dwin", "sloss", "dloss", "trans_depth",
                     "is_ftp_login", "ct_ftp_cmd", "ct_flw_http_mthd",
                     "is_sm_ips_ports", "ct_srv_src", "ct_srv_dst",
                     "ct_state_ttl", "ct_dst_ltm", "ct_src_dport_ltm",
                     "ct_dst_sport_ltm", "ct_dst_src_ltm", "ct_src_ltm",
                     "sttl", "dttl", "src_pkts", "dst_pkts"):
            select_parts.append(f"NULLIF(s.{col}, '')::INTEGER AS {col}")
        elif col in ("src_bytes", "dst_bytes", "sbytes", "dbytes",
                     "stcpb", "dtcpb", "response_body_len"):
            select_parts.append(f"NULLIF(s.{col}, '')::BIGINT AS {col}")
        elif col in ("duration_sec", "sinpkt", "dinpkt", "sjit", "djit",
                     "smean", "dmean"):
            select_parts.append(f"NULLIF(s.{col}, '')::NUMERIC AS {col}")
        else:
            select_parts.append(f"s.{col}")

    select_sql = ",\n       ".join(select_parts)
    col_list = ", ".join(insert_cols)

    # Build a VALUES list for the row_id → ingest_id mapping so we can join.
    mapping_values = ", ".join(f"({rid}, {iid})" for rid, iid in mapping.items())

    sql = f"""
        INSERT INTO cs.network_event ({col_list})
        SELECT {select_sql}
        FROM   {table_name} s
        JOIN   (VALUES {mapping_values}) AS ir(row_id, ingest_id)
               ON s._row_id = ir.row_id - {min(mapping.keys())}
        ON CONFLICT (event_time, event_id) DO NOTHING
    """

    with conn.cursor() as cur:
        cur.execute(sql)
        inserted = cur.rowcount

    logger.debug("Inserted %d rows into cs.network_event", inserted)
    return inserted


# ---------------------------------------------------------------------------
# CSV reader
# ---------------------------------------------------------------------------

def _read_chunks(
    csv_path: Path,
    dataset_cfg: DatasetConfig,
    settings: ETLSettings,
    limit: Optional[int],
) -> Iterator[Tuple[pd.DataFrame, int]]:
    """
    Yield (chunk_df, chunk_offset) pairs.
    chunk_offset is the 0-based index of the first row in the chunk within
    the full file (excluding the header row).

    UNSW-NB15 raw files have NO header row — column names come from config.
    CIC-IDS2017 files DO have a header row — use header=0.
    """
    rows_yielded = 0
    offset = 0

    # UNSW-NB15 has no header; use column names from DatasetConfig.
    has_header = dataset_cfg.name != "UNSW-NB15"
    col_names  = dataset_cfg.columns if not has_header else None

    for chunk in pd.read_csv(
        csv_path,
        header=0 if has_header else None,
        names=col_names,
        low_memory=False,
        dtype=str,
        chunksize=settings.chunk_size,
        encoding="utf-8-sig",   # handles BOM at start of file
        on_bad_lines="skip",
    ):
        if limit and rows_yielded >= limit:
            break

        if limit:
            remaining = limit - rows_yielded
            if len(chunk) > remaining:
                chunk = chunk.iloc[:remaining]

        yield chunk, offset
        offset += len(chunk)
        rows_yielded += len(chunk)
