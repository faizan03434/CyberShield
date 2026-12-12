"""
profile.py — UNSW-NB15 dataset profiling
=========================================
Reads the four raw UNSW-NB15 CSV files (no header row) using column names
from NUSW-NB15_features.csv.  Processes each file in chunks of 200 000 rows
so the full ~2.5 M row dataset fits comfortably in memory.

Per-file report covers:
  - Total row count
  - Null count per column
  - stime / ltime range (epoch seconds → UTC datetime strings)
  - Distinct protocol values (proto column)
  - Label distribution  (evaluation-only; column "label")
  - Attack-category distribution  (evaluation-only; column "attack_cat")
  - Rows where sport or dsport are not castable to integer

The combined report is saved to docs/profile_report.md.

Column-name normalisation rules (match the features CSV quirks):
  - Strip leading/trailing whitespace from each name
  - Lowercase the whole name
  - "ct_src_ ltm" (has an interior space) → "ct_src_ltm"
"""

from __future__ import annotations

import datetime
import hashlib
import logging
import time
from pathlib import Path
from typing import Any, Dict, List, Optional

import pandas as pd

logger = logging.getLogger(__name__)

# ---------------------------------------------------------------------------
# Constants
# ---------------------------------------------------------------------------
FEATURES_CSV   = Path("data/unsw/NUSW-NB15_features.csv")
RAW_FILES      = [
    Path("data/unsw/UNSW-NB15_1.csv"),
    Path("data/unsw/UNSW-NB15_2.csv"),
    Path("data/unsw/UNSW-NB15_3.csv"),
    Path("data/unsw/UNSW-NB15_4.csv"),
]
REPORT_PATH    = Path("docs/profile_report.md")
CHUNK_SIZE     = 200_000
TIMESTAMP_COLS = ("stime", "ltime")
PORT_COLS      = ("sport", "dsport")
LABEL_COL      = "label"
ATTACK_CAT_COL = "attack_cat"
PROTO_COL      = "proto"


# ---------------------------------------------------------------------------
# SHA-256 file checksum (used by load.py for provenance)
# ---------------------------------------------------------------------------

def sha256_file(path: Path, buf_size: int = 1 << 20) -> str:
    """Return lowercase hex SHA-256 of a file without loading it fully."""
    h = hashlib.sha256()
    with open(path, "rb") as fh:
        while chunk := fh.read(buf_size):
            h.update(chunk)
    return h.hexdigest()


# ---------------------------------------------------------------------------
# Step 1 — read column names from features CSV
# ---------------------------------------------------------------------------

def load_column_names(features_path: Path = FEATURES_CSV) -> List[str]:
    """
    Read the 'Name' column from NUSW-NB15_features.csv.

    Normalisation applied to every name:
      1. Strip surrounding whitespace.
      2. Lowercase.
      3. Replace interior spaces with underscores
         (handles "ct_src_ ltm" → "ct_src_ltm").
    """
    features_path = Path(features_path)
    if not features_path.exists():
        raise FileNotFoundError(
            f"Features file not found: {features_path}\n"
            "Expected at: data/unsw/NUSW-NB15_features.csv"
        )

    df = pd.read_csv(features_path, encoding="latin-1")

    # The header row uses 'Name' — find it case-insensitively.
    name_col = next(
        (c for c in df.columns if c.strip().lower() == "name"), None
    )
    if name_col is None:
        raise ValueError(
            f"'Name' column not found in {features_path}. "
            f"Columns found: {list(df.columns)}"
        )

    names: List[str] = []
    for raw in df[name_col]:
        # Strip outer whitespace, lowercase, then collapse any run of
        # whitespace + underscores into a single underscore.
        # This turns "ct_src_ ltm" → "ct_src_ltm" (not "ct_src__ltm").
        import re as _re
        stripped = str(raw).strip().lower()
        normalised = _re.sub(r"[\s_]+", "_", stripped)
        names.append(normalised)

    logger.debug("Loaded %d column names from %s", len(names), features_path)
    return names


# ---------------------------------------------------------------------------
# Step 2 — epoch → UTC string helper
# ---------------------------------------------------------------------------

def _epoch_to_utc(value: float) -> str:
    """Convert a Unix epoch float to a UTC ISO-8601 string, or 'N/A'."""
    try:
        return datetime.datetime.utcfromtimestamp(float(value)).strftime(
            "%Y-%m-%d %H:%M:%S UTC"
        )
    except (ValueError, TypeError, OSError):
        return "N/A"


# ---------------------------------------------------------------------------
# Step 3 — profile a single file
# ---------------------------------------------------------------------------

def profile_file(
    csv_path: Path,
    columns: List[str],
    chunk_size: int = CHUNK_SIZE,
) -> Dict[str, Any]:
    """
    Profile one raw UNSW-NB15 CSV file by reading it in chunks.

    Returns a dict with keys:
        file, row_count, null_counts, stime_min, stime_max,
        ltime_min, ltime_max, protocols, label_dist,
        attack_cat_dist, bad_port_rows, elapsed_sec
    """
    csv_path = Path(csv_path)
    if not csv_path.exists():
        raise FileNotFoundError(f"Data file not found: {csv_path}")

    logger.info("Profiling %s ...", csv_path.name)
    t0 = time.perf_counter()

    # Accumulators
    row_count      = 0
    null_counts: Dict[str, int] = {c: 0 for c in columns}
    stime_min      = float("inf")
    stime_max      = float("-inf")
    ltime_min      = float("inf")
    ltime_max      = float("-inf")
    protocols: Dict[str, int] = {}
    label_dist: Dict[str, int] = {}
    attack_cat_dist: Dict[str, int] = {}
    bad_port_rows  = 0

    reader = pd.read_csv(
        csv_path,
        header=None,           # no header row in raw files
        names=columns,
        dtype=str,             # read all as str; we coerce selectively
        chunksize=chunk_size,
        encoding="utf-8-sig",  # handles BOM at start of UNSW-NB15 files
        low_memory=False,
        on_bad_lines="skip",   # skip malformed rows gracefully
    )

    for chunk in reader:
        row_count += len(chunk)

        # ── Null counts ───────────────────────────────────────────────────
        for col in columns:
            if col in chunk.columns:
                # Count empty strings AND NaN as null
                null_counts[col] += int(
                    chunk[col].isna().sum()
                    + (chunk[col].str.strip() == "").sum()
                )

        # ── stime / ltime range ───────────────────────────────────────────
        for ts_col, mn_ref, mx_ref in [
            ("stime", "stime_min", "stime_max"),
            ("ltime", "ltime_min", "ltime_max"),
        ]:
            if ts_col in chunk.columns:
                numeric = pd.to_numeric(chunk[ts_col], errors="coerce").dropna()
                if len(numeric):
                    col_min = float(numeric.min())
                    col_max = float(numeric.max())
                    if mn_ref == "stime_min":
                        if col_min < stime_min: stime_min = col_min
                        if col_max > stime_max: stime_max = col_max
                    else:
                        if col_min < ltime_min: ltime_min = col_min
                        if col_max > ltime_max: ltime_max = col_max

        # ── Protocol distribution ─────────────────────────────────────────
        if PROTO_COL in chunk.columns:
            counts = (
                chunk[PROTO_COL]
                .str.strip()
                .str.lower()
                .fillna("(null)")
                .value_counts()
            )
            for proto, cnt in counts.items():
                protocols[proto] = protocols.get(proto, 0) + int(cnt)

        # ── Label distribution ────────────────────────────────────────────
        if LABEL_COL in chunk.columns:
            counts = (
                chunk[LABEL_COL]
                .str.strip()
                .fillna("(null)")
                .value_counts()
            )
            for lbl, cnt in counts.items():
                label_dist[lbl] = label_dist.get(lbl, 0) + int(cnt)

        # ── Attack-category distribution ──────────────────────────────────
        if ATTACK_CAT_COL in chunk.columns:
            counts = (
                chunk[ATTACK_CAT_COL]
                .str.strip()
                .fillna("(null)")
                .value_counts()
            )
            for cat, cnt in counts.items():
                attack_cat_dist[cat] = attack_cat_dist.get(cat, 0) + int(cnt)

        # ── Non-integer sport / dsport ────────────────────────────────────
        for port_col in PORT_COLS:
            if port_col in chunk.columns:
                bad = pd.to_numeric(
                    chunk[port_col].str.strip(), errors="coerce"
                ).isna()
                # Exclude rows that are simply empty/null (already counted above)
                bad = bad & chunk[port_col].notna() & (chunk[port_col].str.strip() != "")
                bad_port_rows += int(bad.sum())

    elapsed = round(time.perf_counter() - t0, 2)

    # Sort distributions largest-first for readability
    protocols       = dict(sorted(protocols.items(),       key=lambda x: -x[1]))
    label_dist      = dict(sorted(label_dist.items(),      key=lambda x: -x[1]))
    attack_cat_dist = dict(sorted(attack_cat_dist.items(), key=lambda x: -x[1]))

    # Only report columns that actually had nulls
    null_counts_nonzero = {k: v for k, v in null_counts.items() if v > 0}

    return {
        "file":             csv_path.name,
        "row_count":        row_count,
        "null_counts":      null_counts_nonzero,
        "stime_min":        _epoch_to_utc(stime_min) if stime_min != float("inf")  else "N/A",
        "stime_max":        _epoch_to_utc(stime_max) if stime_max != float("-inf") else "N/A",
        "ltime_min":        _epoch_to_utc(ltime_min) if ltime_min != float("inf")  else "N/A",
        "ltime_max":        _epoch_to_utc(ltime_max) if ltime_max != float("-inf") else "N/A",
        "protocols":        protocols,
        "label_dist":       label_dist,
        "attack_cat_dist":  attack_cat_dist,
        "bad_port_rows":    bad_port_rows,
        "elapsed_sec":      elapsed,
    }


# ---------------------------------------------------------------------------
# Step 4 — profile all four files
# ---------------------------------------------------------------------------

def profile_all(
    raw_files: Optional[List[Path]] = None,
    features_path: Path = FEATURES_CSV,
    chunk_size: int = CHUNK_SIZE,
) -> List[Dict[str, Any]]:
    """Profile every UNSW-NB15 raw file and return a list of report dicts."""
    columns = load_column_names(features_path)
    files   = raw_files or RAW_FILES

    reports = []
    for path in files:
        path = Path(path)
        if not path.exists():
            logger.warning("Skipping missing file: %s", path)
            continue
        report = profile_file(path, columns, chunk_size)
        reports.append(report)
        _print_file_summary(report)

    return reports


# ---------------------------------------------------------------------------
# Step 5 — console summary
# ---------------------------------------------------------------------------

def _print_file_summary(r: Dict[str, Any]) -> None:
    """Print a concise per-file summary to stdout."""
    sep = "─" * 60
    print(f"\n{sep}")
    print(f"  {r['file']}")
    print(sep)
    print(f"  Rows          : {r['row_count']:>12,}")
    print(f"  stime range   : {r['stime_min']}  →  {r['stime_max']}")
    print(f"  ltime range   : {r['ltime_min']}  →  {r['ltime_max']}")
    print(f"  Bad port rows : {r['bad_port_rows']:>12,}")
    print(f"  Elapsed       : {r['elapsed_sec']}s")

    if r["null_counts"]:
        print(f"\n  Columns with nulls ({len(r['null_counts'])}):")
        for col, cnt in sorted(r["null_counts"].items(), key=lambda x: -x[1])[:10]:
            print(f"    {col:<30} {cnt:>10,}")
        if len(r["null_counts"]) > 10:
            print(f"    … and {len(r['null_counts']) - 10} more")
    else:
        print("  Nulls         : none")

    print(f"\n  Protocols ({len(r['protocols'])}):")
    for proto, cnt in list(r["protocols"].items())[:8]:
        print(f"    {proto:<20} {cnt:>10,}")

    print(f"\n  Label distribution (eval only):")
    for lbl, cnt in r["label_dist"].items():
        print(f"    {lbl:<10} {cnt:>10,}")

    print(f"\n  Attack categories (eval only):")
    for cat, cnt in list(r["attack_cat_dist"].items())[:12]:
        print(f"    {cat:<30} {cnt:>10,}")


# ---------------------------------------------------------------------------
# Step 6 — save Markdown report
# ---------------------------------------------------------------------------

def save_markdown_report(
    reports: List[Dict[str, Any]],
    out_path: Path = REPORT_PATH,
) -> None:
    """Write a Markdown profile report to docs/profile_report.md."""
    out_path = Path(out_path)
    out_path.parent.mkdir(parents=True, exist_ok=True)

    now = datetime.datetime.utcnow().strftime("%Y-%m-%d %H:%M UTC")
    lines: List[str] = []

    lines += [
        "# CyberShield — UNSW-NB15 Dataset Profile Report",
        "",
        f"Generated: {now}  ",
        f"Chunk size: {CHUNK_SIZE:,} rows  ",
        f"Column source: `{FEATURES_CSV}`",
        "",
        "---",
        "",
    ]

    for r in reports:
        lines += [
            f"## {r['file']}",
            "",
            f"| Metric | Value |",
            f"|--------|-------|",
            f"| Row count | {r['row_count']:,} |",
            f"| stime range | {r['stime_min']} → {r['stime_max']} |",
            f"| ltime range | {r['ltime_min']} → {r['ltime_max']} |",
            f"| Non-integer sport/dsport rows | {r['bad_port_rows']:,} |",
            f"| Elapsed | {r['elapsed_sec']}s |",
            "",
        ]

        # Null counts
        if r["null_counts"]:
            lines += [
                "### Columns with nulls",
                "",
                "| Column | Null count |",
                "|--------|-----------|",
            ]
            for col, cnt in sorted(r["null_counts"].items(), key=lambda x: -x[1]):
                lines.append(f"| `{col}` | {cnt:,} |")
            lines.append("")
        else:
            lines += ["### Columns with nulls", "", "_None_", ""]

        # Protocols
        lines += [
            "### Protocol distribution",
            "",
            "| Protocol | Count |",
            "|----------|-------|",
        ]
        for proto, cnt in r["protocols"].items():
            lines.append(f"| `{proto}` | {cnt:,} |")
        lines.append("")

        # Label distribution
        lines += [
            "### Label distribution _(evaluation only)_",
            "",
            "| Label | Count |",
            "|-------|-------|",
        ]
        for lbl, cnt in r["label_dist"].items():
            lines.append(f"| `{lbl}` | {cnt:,} |")
        lines.append("")

        # Attack-category distribution
        lines += [
            "### Attack-category distribution _(evaluation only)_",
            "",
            "| Category | Count |",
            "|----------|-------|",
        ]
        for cat, cnt in r["attack_cat_dist"].items():
            lines.append(f"| `{cat}` | {cnt:,} |")
        lines += ["", "---", ""]

    out_path.write_text("\n".join(lines), encoding="utf-8")
    logger.info("Profile report saved → %s", out_path)
    print(f"\nReport saved → {out_path}")
