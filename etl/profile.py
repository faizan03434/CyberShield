"""
profile.py — dataset profiling
================================
Reads a CSV in chunks and produces a summary report covering:
  - Row and column counts
  - Per-column null rate, cardinality, min/max, mean/std for numerics
  - Timestamp range for time columns
  - IP address value samples
  - Label distribution (evaluation metadata only; never used as detection input)

The report is returned as a dict and optionally printed as a formatted table.
No data is written to the database; this is a read-only analysis step.
"""

from __future__ import annotations

import hashlib
import json
import logging
import time
from pathlib import Path
from typing import Any, Dict, List, Optional

import pandas as pd

from .config import DatasetConfig, ETLSettings, etl_settings

logger = logging.getLogger(__name__)


# ---------------------------------------------------------------------------
# File checksum
# ---------------------------------------------------------------------------

def sha256_file(path: Path, buf_size: int = 1 << 20) -> str:
    """Return lowercase hex SHA-256 of a file without loading it fully."""
    h = hashlib.sha256()
    with open(path, "rb") as fh:
        while chunk := fh.read(buf_size):
            h.update(chunk)
    return h.hexdigest()


# ---------------------------------------------------------------------------
# Core profiling logic
# ---------------------------------------------------------------------------

def profile_dataset(
    csv_path: Path,
    dataset_cfg: DatasetConfig,
    limit: Optional[int] = None,
    settings: Optional[ETLSettings] = None,
) -> Dict[str, Any]:
    """
    Profile *csv_path* against *dataset_cfg*.

    Parameters
    ----------
    csv_path    : path to raw CSV file
    dataset_cfg : DatasetConfig for this dataset
    limit       : if set, profile only the first *limit* rows
    settings    : ETLSettings (uses global default if None)

    Returns
    -------
    dict with keys: file, file_sha256, dataset, row_count, col_count,
                    columns (list of per-column dicts), label_distribution,
                    timestamp_range, profiled_rows, elapsed_sec
    """
    settings = settings or etl_settings()
    csv_path = Path(csv_path)

    logger.info("Profiling %s (dataset=%s, limit=%s)", csv_path, dataset_cfg.name, limit)
    t0 = time.perf_counter()

    file_hash = sha256_file(csv_path)
    logger.debug("SHA-256: %s", file_hash)

    # ── Load data (chunked to handle large files within memory) ──────────────
    chunks: List[pd.DataFrame] = []
    rows_read = 0
    chunk_size = settings.chunk_size

    for chunk in pd.read_csv(
        csv_path,
        names=dataset_cfg.columns if _has_no_header(csv_path) else None,
        header=0,
        low_memory=False,
        dtype=str,         # read everything as str first; type coercion in validate.py
        chunksize=chunk_size,
    ):
        chunks.append(chunk)
        rows_read += len(chunk)
        if limit and rows_read >= limit:
            # Trim the last chunk so total does not exceed limit.
            excess = rows_read - limit
            if excess > 0:
                chunks[-1] = chunks[-1].iloc[: len(chunks[-1]) - excess]
            break

    df = pd.concat(chunks, ignore_index=True) if chunks else pd.DataFrame()
    total_rows, total_cols = df.shape
    logger.info("Loaded %d rows × %d columns", total_rows, total_cols)

    # ── Per-column statistics ─────────────────────────────────────────────────
    col_stats: List[Dict[str, Any]] = []
    for col in df.columns:
        series = df[col]
        null_count = int(series.isna().sum())
        null_rate = round(null_count / total_rows, 4) if total_rows else 0.0
        unique_count = int(series.nunique(dropna=True))

        stat: Dict[str, Any] = {
            "column":       col,
            "db_column":    dataset_cfg.col_map.get(col, col),
            "null_count":   null_count,
            "null_rate":    null_rate,
            "unique_count": unique_count,
            "sample_values": series.dropna().unique()[:5].tolist(),
        }

        # Numeric summary (attempt coercion).
        numeric = pd.to_numeric(series, errors="coerce")
        if numeric.notna().sum() > total_rows * 0.5:
            stat.update({
                "min":  _safe_float(numeric.min()),
                "max":  _safe_float(numeric.max()),
                "mean": _safe_float(numeric.mean()),
                "std":  _safe_float(numeric.std()),
            })

        # Timestamp column range.
        if col in dataset_cfg.timestamp_cols:
            parsed = pd.to_datetime(series, errors="coerce", utc=True)
            stat["ts_min"] = str(parsed.min()) if parsed.notna().any() else None
            stat["ts_max"] = str(parsed.max()) if parsed.notna().any() else None

        col_stats.append(stat)

    # ── Label distribution (evaluation metadata only) ─────────────────────────
    label_dist: Dict[str, int] = {}
    if dataset_cfg.label_col and dataset_cfg.label_col in df.columns:
        label_dist = df[dataset_cfg.label_col].value_counts(dropna=False).to_dict()
        label_dist = {str(k): int(v) for k, v in label_dist.items()}

    category_dist: Dict[str, int] = {}
    if dataset_cfg.category_col and dataset_cfg.category_col in df.columns:
        category_dist = (
            df[dataset_cfg.category_col].value_counts(dropna=False).to_dict()
        )
        category_dist = {str(k): int(v) for k, v in category_dist.items()}

    # ── Timestamp range across all timestamp columns ──────────────────────────
    ts_ranges: Dict[str, Dict[str, str]] = {}
    for col in dataset_cfg.timestamp_cols:
        if col in df.columns:
            parsed = pd.to_datetime(df[col], errors="coerce", utc=True)
            if parsed.notna().any():
                ts_ranges[col] = {
                    "min": str(parsed.min()),
                    "max": str(parsed.max()),
                }

    elapsed = round(time.perf_counter() - t0, 2)

    report = {
        "file":              str(csv_path),
        "file_sha256":       file_hash,
        "dataset":           dataset_cfg.name,
        "profiled_rows":     total_rows,
        "col_count":         total_cols,
        "columns":           col_stats,
        "label_distribution": label_dist,
        "category_distribution": category_dist,
        "timestamp_ranges":  ts_ranges,
        "elapsed_sec":       elapsed,
    }

    logger.info(
        "Profile complete: %d rows, %d columns, %.2fs",
        total_rows, total_cols, elapsed,
    )
    return report


# ---------------------------------------------------------------------------
# Pretty-print helpers
# ---------------------------------------------------------------------------

def print_profile(report: Dict[str, Any]) -> None:
    """Print a human-readable summary of a profile report."""
    print(f"\n{'='*60}")
    print(f"Dataset  : {report['dataset']}")
    print(f"File     : {report['file']}")
    print(f"SHA-256  : {report['file_sha256']}")
    print(f"Rows     : {report['profiled_rows']:,}")
    print(f"Columns  : {report['col_count']}")
    print(f"Elapsed  : {report['elapsed_sec']}s")

    # Timestamp ranges.
    if report.get("timestamp_ranges"):
        print("\nTimestamp ranges:")
        for col, rng in report["timestamp_ranges"].items():
            print(f"  {col}: {rng['min']}  →  {rng['max']}")

    # Label distribution (evaluation info only).
    if report.get("label_distribution"):
        print("\nLabel distribution (evaluation only):")
        for lbl, cnt in sorted(report["label_distribution"].items(),
                                key=lambda x: -x[1]):
            print(f"  {lbl!s:30s} {cnt:>10,}")

    if report.get("category_distribution"):
        print("\nCategory distribution (evaluation only):")
        for cat, cnt in sorted(report["category_distribution"].items(),
                                key=lambda x: -x[1])[:20]:
            print(f"  {cat!s:30s} {cnt:>10,}")

    # Column summary: highlight high-null columns.
    high_null = [
        c for c in report["columns"] if c["null_rate"] > 0.0
    ]
    if high_null:
        print(f"\nColumns with nulls ({len(high_null)} of {report['col_count']}):")
        print(f"  {'Column':<30} {'Null%':>7}  {'Unique':>8}")
        for c in sorted(high_null, key=lambda x: -x["null_rate"])[:20]:
            print(
                f"  {c['column']:<30} "
                f"{c['null_rate']*100:>6.1f}%  "
                f"{c['unique_count']:>8,}"
            )
    print(f"{'='*60}\n")


def save_profile(report: Dict[str, Any], out_path: Path) -> None:
    """Save the profile report as JSON."""
    out_path = Path(out_path)
    out_path.parent.mkdir(parents=True, exist_ok=True)
    with open(out_path, "w") as fh:
        json.dump(report, fh, indent=2, default=str)
    logger.info("Profile saved to %s", out_path)


# ---------------------------------------------------------------------------
# Internal helpers
# ---------------------------------------------------------------------------

def _has_no_header(path: Path) -> bool:
    """Heuristic: return True if the first cell looks like a number (no header row)."""
    try:
        with open(path, "r", encoding="utf-8", errors="replace") as fh:
            first = fh.readline().split(",")[0].strip()
        float(first)
        return True
    except (ValueError, StopIteration):
        return False


def _safe_float(val: Any) -> Optional[float]:
    try:
        f = float(val)
        return None if pd.isna(f) else round(f, 6)
    except (TypeError, ValueError):
        return None
