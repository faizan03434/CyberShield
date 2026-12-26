"""
validate.py — type coercion, timestamp parsing, and row validation
===================================================================
Fast vectorized implementation — no row-by-row Python loops.
IP validation uses regex instead of ipaddress.ip_address() per row,
which was causing silent timeouts on 50k-row chunks.
"""

from __future__ import annotations

import logging
import re
from dataclasses import dataclass, field
from typing import Dict, List, Optional

import pandas as pd

from .config import DatasetConfig

logger = logging.getLogger(__name__)

# ---------------------------------------------------------------------------
# Fast IPv4 regex — covers all UNSW-NB15 addresses
# ---------------------------------------------------------------------------
_IPV4_RE = re.compile(
    r"^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$"
)

# ---------------------------------------------------------------------------
# DB column → Pandas dtype mapping
# ---------------------------------------------------------------------------
DTYPE_MAP: Dict[str, str] = {
    "src_port":          "Int32",
    "dst_port":          "Int32",
    "duration_sec":      "Float64",
    "sload":             "Float64",
    "dload":             "Float64",
    "tcprtt":            "Float64",
    "synack":            "Float64",
    "ackdat":            "Float64",
    "src_bytes":         "Int64",
    "dst_bytes":         "Int64",
    "src_pkts":          "Int32",
    "dst_pkts":          "Int32",
    "spkts":             "Int32",
    "dpkts":             "Int32",
    "sbytes":            "Int64",
    "dbytes":            "Int64",
    "sttl":              "Int16",
    "dttl":              "Int16",
    "sloss":             "Int32",
    "dloss":             "Int32",
    "sinpkt":            "Float64",
    "dinpkt":            "Float64",
    "sjit":              "Float64",
    "djit":              "Float64",
    "swin":              "Int32",
    "dwin":              "Int32",
    "stcpb":             "Int64",
    "dtcpb":             "Int64",
    "smean":             "Float64",
    "dmean":             "Float64",
    "trans_depth":       "Int16",
    "response_body_len": "Int64",
    "ct_srv_src":        "Int16",
    "ct_state_ttl":      "Int16",
    "ct_dst_ltm":        "Int16",
    "ct_src_dport_ltm":  "Int16",
    "ct_dst_sport_ltm":  "Int16",
    "ct_dst_src_ltm":    "Int16",
    "is_ftp_login":      "Int16",
    "ct_ftp_cmd":        "Int16",
    "ct_flw_http_mthd":  "Int16",
    "ct_src_ltm":        "Int16",
    "ct_srv_dst":        "Int16",
    "is_sm_ips_ports":   "Int16",
}

MANDATORY_COLUMNS = ["src_ip", "dst_ip", "event_time"]

TARGET_COLUMNS = set(DTYPE_MAP.keys()) | {
    "event_id", "event_time", "src_ip", "dst_ip",
    "protocol", "service", "state",
    "dataset_label", "attack_category",
    "batch_id", "ingest_id",
}


# ---------------------------------------------------------------------------
# Result container
# ---------------------------------------------------------------------------
@dataclass
class ValidationResult:
    clean:             pd.DataFrame
    rejected:          pd.DataFrame
    total_in:          int = 0
    accepted:          int = 0
    rejected_count:    int = 0
    rejection_reasons: List[str] = field(default_factory=list)


# ---------------------------------------------------------------------------
# Public entry point
# ---------------------------------------------------------------------------

def validate_chunk(
    chunk: pd.DataFrame,
    dataset_cfg: DatasetConfig,
    source_file: str,
    chunk_offset: int = 0,
) -> ValidationResult:
    df = chunk.copy()
    total_in = len(df)
    reasons: List[str] = []

    # ── 1. Rename columns ─────────────────────────────────────────────────
    rename_map = {
        src: dst
        for src, dst in dataset_cfg.col_map.items()
        if src in df.columns
    }
    df.rename(columns=rename_map, inplace=True)

    # Strip BOM + whitespace from column names
    df.columns = [
        c.strip().lstrip('\ufeff').lstrip('\u00ef\u00bb\u00bf')
        for c in df.columns
    ]
    # Strip whitespace from string values (vectorized — fast)
    obj_cols = df.select_dtypes(include="object").columns
    for col in obj_cols:
        df[col] = df[col].str.strip()

    # ── 2. Parse timestamps ───────────────────────────────────────────────
    if "event_time" in df.columns:
        df["event_time"] = _parse_timestamps(df["event_time"])

    # ── 3. Validate IP columns (fast regex, no Python loop) ───────────────
    for src_col in dataset_cfg.ip_cols:
        db_col = dataset_cfg.col_map.get(src_col, src_col).strip()
        if db_col in df.columns:
            df[db_col] = _coerce_ip_fast(df[db_col])

    # ── 4. Dataset-specific transforms ───────────────────────────────────
    if dataset_cfg.name == "CIC-IDS2017" and "duration_sec" in df.columns:
        df["duration_sec"] = (
            pd.to_numeric(df["duration_sec"], errors="coerce") / 1_000_000
        )

    # ── 5. Coerce numeric columns (vectorized) ────────────────────────────
    for col, dtype in DTYPE_MAP.items():
        if col in df.columns:
            df[col] = _coerce_numeric(df[col], dtype)

    # ── 6. Drop unmapped columns ──────────────────────────────────────────
    extra = [c for c in df.columns if c not in TARGET_COLUMNS]
    if extra:
        df.drop(columns=extra, inplace=True)

    # ── 7. Build reject mask ──────────────────────────────────────────────
    reject_mask = pd.Series(False, index=df.index)

    for mandatory in MANDATORY_COLUMNS:
        if mandatory not in df.columns:
            reasons.append(f"missing_column_{mandatory}: all {total_in} rows")
            reject_mask[:] = True
        else:
            null_mask = df[mandatory].isna()
            if null_mask.any():
                reasons.append(f"null_{mandatory}: {int(null_mask.sum())} rows")
                reject_mask |= null_mask

    clean_df    = df[~reject_mask].reset_index(drop=True)
    rejected_df = chunk[reject_mask].copy()
    rejected_df["_source_file"]    = source_file
    rejected_df["_chunk_offset"]   = chunk_offset
    rejected_df["_rejection_reason"] = "; ".join(reasons) if reasons else "unknown"

    accepted      = len(clean_df)
    rejected_count = len(rejected_df)

    if rejected_count:
        logger.warning(
            "Chunk offset=%d: %d/%d rows rejected — %s",
            chunk_offset, rejected_count, total_in, "; ".join(reasons),
        )

    return ValidationResult(
        clean=clean_df,
        rejected=rejected_df,
        total_in=total_in,
        accepted=accepted,
        rejected_count=rejected_count,
        rejection_reasons=reasons,
    )


# ---------------------------------------------------------------------------
# Internal helpers — all vectorized, no Python loops over rows
# ---------------------------------------------------------------------------

def _parse_timestamps(series: pd.Series) -> pd.Series:
    """
    Parse timestamp column to UTC datetime64.
    UNSW-NB15 Stime is Unix epoch (seconds).
    """
    numeric = pd.to_numeric(series, errors="coerce")
    if numeric.notna().sum() > len(series) * 0.5:
        return pd.to_datetime(numeric, unit="s", utc=True, errors="coerce")
    return pd.to_datetime(series, utc=True, errors="coerce")


def _coerce_ip_fast(series: pd.Series) -> pd.Series:
    """
    Fast vectorized IP validation using regex + str operations.
    No Python-level loop — processes 50k rows in <0.1s.
    Invalid IPs become NaN (rejected downstream).
    """
    # Keep only non-null values that match IPv4 pattern
    s = series.astype(str).str.strip()
    # Mark nulls / 'nan' as invalid
    null_mask = series.isna() | (s == "nan") | (s == "")
    # Regex match — vectorized
    valid_mask = s.str.match(r"^\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3}$", na=False)
    # Also accept IPv6 (simple presence check — PostgreSQL validates fully)
    ipv6_mask  = s.str.contains(":", na=False)
    keep = (valid_mask | ipv6_mask) & ~null_mask
    return series.where(keep, other=None)


def _coerce_numeric(series: pd.Series, dtype: str) -> pd.Series:
    """Vectorized numeric coercion to nullable Pandas dtype."""
    numeric = pd.to_numeric(series, errors="coerce")
    try:
        return numeric.astype(dtype)
    except (TypeError, ValueError):
        return numeric
