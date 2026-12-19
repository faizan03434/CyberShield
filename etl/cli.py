"""
cli.py — CyberShield ETL command-line interface
================================================
Commands
--------
  profile   Profile UNSW-NB15 raw CSV files and save docs/profile_report.md.
  load      Run the full ETL pipeline (validate → stage → COPY → insert).
  reconcile Compare cs.batch loaded_rows against cs.ingest_registry counts.

Usage examples
--------------
  # Profile all four raw files (run from workspace root)
  python -m etl.cli profile

  # Profile a single file
  python -m etl.cli profile --file data/unsw/UNSW-NB15_1.csv

  # Custom chunk size or features path
  python -m etl.cli profile --chunk-size 100000 --features data/unsw/NUSW-NB15_features.csv

  # Load UNSW-NB15 (full)
  python -m etl.cli load --dataset unsw --file data/unsw/UNSW-NB15_1.csv

  # Load with row limit (testing)
  python -m etl.cli load --dataset unsw --file data/unsw/UNSW-NB15_1.csv --limit 50000

  # Reconcile all batches
  python -m etl.cli reconcile

Run all commands from the workspace root (CyberShield/).
"""

from __future__ import annotations

import argparse
import json
import logging
import sys
from pathlib import Path

from .profile import (
    CHUNK_SIZE,
    FEATURES_CSV,
    RAW_FILES,
    REPORT_PATH,
    load_column_names,
    profile_all,
    profile_file,
    save_markdown_report,
)

# ---------------------------------------------------------------------------
# Logging
# ---------------------------------------------------------------------------

def _configure_logging(verbose: bool) -> None:
    level = logging.DEBUG if verbose else logging.INFO
    fmt   = "%(asctime)s  %(levelname)-8s  %(name)s  %(message)s"
    logging.basicConfig(level=level, format=fmt, stream=sys.stderr)
    if not verbose:
        logging.getLogger("psycopg2").setLevel(logging.WARNING)


# ---------------------------------------------------------------------------
# Command: profile
# ---------------------------------------------------------------------------

def cmd_profile(args: argparse.Namespace) -> int:
    """
    Profile UNSW-NB15 raw files.

    Steps:
      1. Read column names from NUSW-NB15_features.csv.
      2. For each raw file (or the one given with --file):
           - count rows
           - count nulls per column
           - find stime/ltime range (epoch → UTC)
           - distinct protocols
           - label distribution  (eval only)
           - attack_cat distribution  (eval only)
           - rows where sport/dsport are not integers
      3. Print per-file summary to stdout.
      4. Save full report to docs/profile_report.md (or --output).
    """
    features_path = Path(args.features)
    chunk_size    = args.chunk_size
    out_path      = Path(args.output)

    # Validate features file exists early
    if not features_path.exists():
        print(f"ERROR: features file not found: {features_path}", file=sys.stderr)
        print(
            "Expected at: data/unsw/NUSW-NB15_features.csv\n"
            "Run from the workspace root (CyberShield/).",
            file=sys.stderr,
        )
        return 1

    # Determine which files to profile
    if args.file:
        files = [Path(f) for f in args.file]
        missing = [f for f in files if not f.exists()]
        if missing:
            for m in missing:
                print(f"ERROR: file not found: {m}", file=sys.stderr)
            return 1
    else:
        files = RAW_FILES
        missing = [f for f in files if not f.exists()]
        if missing:
            print(
                f"WARNING: {len(missing)} of 4 raw files not found — profiling available files only.",
                file=sys.stderr,
            )
            for m in missing:
                print(f"  missing: {m}", file=sys.stderr)
            files = [f for f in files if f.exists()]
        if not files:
            print(
                "ERROR: no raw data files found.\n"
                "Place UNSW-NB15_1..4.csv in data/unsw/ and run from the workspace root.",
                file=sys.stderr,
            )
            return 1

    # Show what we're about to do
    print(f"\nCyberShield ETL — UNSW-NB15 Profiler")
    print(f"Features : {features_path}")
    print(f"Chunk    : {chunk_size:,} rows")
    print(f"Files    : {len(files)}")
    for f in files:
        print(f"  {f}")
    print()

    # Load column names once and show them
    try:
        columns = load_column_names(features_path)
    except Exception as e:
        print(f"ERROR reading features file: {e}", file=sys.stderr)
        return 1

    print(f"Columns  : {len(columns)}")
    if args.verbose:
        print("  " + ", ".join(columns))
    print()

    # Profile
    reports = []
    for path in files:
        try:
            report = profile_file(path, columns, chunk_size)
            reports.append(report)
        except Exception as e:
            print(f"ERROR profiling {path.name}: {e}", file=sys.stderr)
            if args.verbose:
                import traceback
                traceback.print_exc()
            return 1

    # Save Markdown report
    try:
        save_markdown_report(reports, out_path)
    except Exception as e:
        print(f"ERROR saving report: {e}", file=sys.stderr)
        return 1

    # Optionally dump raw JSON
    if args.json:
        json_path = Path(args.json)
        json_path.parent.mkdir(parents=True, exist_ok=True)
        with open(json_path, "w", encoding="utf-8") as fh:
            json.dump(reports, fh, indent=2, default=str)
        print(f"JSON saved → {json_path}")

    return 0


# ---------------------------------------------------------------------------
# Command: load
# ---------------------------------------------------------------------------

def cmd_load(args: argparse.Namespace) -> int:
    # Import here so profile command works even if DB deps missing
    try:
        from .config import dataset_config
        from .load import load_file
        from . import TRANSFORM_VERSION
    except ImportError as e:
        print(f"ERROR: missing dependency for load command: {e}", file=sys.stderr)
        return 1

    cfg      = dataset_config(args.dataset)
    csv_path = Path(args.file)

    if not csv_path.exists():
        print(f"ERROR: file not found: {csv_path}", file=sys.stderr)
        return 1

    print(
        f"Loading  : {csv_path}\n"
        f"Dataset  : {cfg.name}\n"
        f"Limit    : {args.limit or 'all rows'}\n"
        f"Transform: {TRANSFORM_VERSION}\n"
    )

    summary = load_file(csv_path=csv_path, dataset_cfg=cfg, limit=args.limit)

    print(
        f"\n{'-'*50}\n"
        f"batch_id     : {summary['batch_id']}\n"
        f"loaded_rows  : {summary['loaded_rows']:,}\n"
        f"skipped_rows : {summary['skipped_rows']:,}  (already in ingest_registry)\n"
        f"rejected_rows: {summary['rejected_rows']:,}  (failed validation)\n"
        f"elapsed      : {summary['elapsed_sec']}s\n"
        f"throughput   : {summary['rows_per_sec']:,.0f} rows/sec\n"
        f"{'-'*50}"
    )

    if args.output:
        with open(args.output, "w") as fh:
            json.dump(summary, fh, indent=2)
        print(f"Summary written to {args.output}")

    return 0


# ---------------------------------------------------------------------------
# Command: reconcile
# ---------------------------------------------------------------------------

def cmd_reconcile(args: argparse.Namespace) -> int:
    try:
        import pandas as pd
        from .load import reconcile
        from .config import dataset_config
    except ImportError as e:
        print(f"ERROR: missing dependency for reconcile command: {e}", file=sys.stderr)
        return 1

    dataset = getattr(args, "dataset", None)
    if dataset:
        dataset = dataset_config(dataset).name
    print(f"Reconciling {'dataset=' + dataset if dataset else 'all datasets'} ...\n")

    df = reconcile(dataset=dataset)

    if df.empty:
        print("No batches found.")
        return 0

    discrepant = df[df["discrepancy"].abs() > 0]
    ok_count   = len(df) - len(discrepant)

    print(df.to_string(index=False))
    print(f"\n{ok_count} batch(es) OK, {len(discrepant)} with discrepancies.")

    if args.output:
        df.to_csv(args.output, index=False)
        print(f"Report written to {args.output}")

    return 1 if len(discrepant) > 0 else 0


# ---------------------------------------------------------------------------
# Argument parser
# ---------------------------------------------------------------------------

def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(
        prog="python -m etl.cli",
        description="CyberShield ETL — profile, load, and reconcile datasets.",
        formatter_class=argparse.RawDescriptionHelpFormatter,
        epilog=__doc__,
    )
    parser.add_argument("-v", "--verbose", action="store_true",
                        help="Enable DEBUG-level logging.")

    sub = parser.add_subparsers(dest="command", required=True)

    # ── profile ──────────────────────────────────────────────────────────────
    p_profile = sub.add_parser(
        "profile",
        help="Profile UNSW-NB15 raw CSV files and save docs/profile_report.md.",
        formatter_class=argparse.RawDescriptionHelpFormatter,
        description=(
            "Profile one or all UNSW-NB15 raw files.\n"
            "Run from the workspace root (CyberShield/).\n\n"
            "Examples:\n"
            "  python -m etl.cli profile\n"
            "  python -m etl.cli profile --file data/unsw/UNSW-NB15_1.csv\n"
            "  python -m etl.cli profile --chunk-size 100000"
        ),
    )
    p_profile.add_argument(
        "--file", metavar="PATH", nargs="+", default=None,
        help=(
            "One or more raw CSV paths to profile. "
            "Defaults to all four UNSW-NB15_1..4.csv files."
        ),
    )
    p_profile.add_argument(
        "--features", metavar="PATH",
        default=str(FEATURES_CSV),
        help=f"Path to NUSW-NB15_features.csv. Default: {FEATURES_CSV}",
    )
    p_profile.add_argument(
        "--chunk-size", metavar="N", type=int,
        default=CHUNK_SIZE,
        help=f"Rows per chunk. Default: {CHUNK_SIZE:,}",
    )
    p_profile.add_argument(
        "--output", metavar="PATH",
        default=str(REPORT_PATH),
        help=f"Where to save the Markdown report. Default: {REPORT_PATH}",
    )
    p_profile.add_argument(
        "--json", metavar="PATH", default=None,
        help="Also save raw report as JSON to this path.",
    )

    # ── load ─────────────────────────────────────────────────────────────────
    p_load = sub.add_parser("load", help="Validate and load a dataset CSV.")
    p_load.add_argument("--dataset", required=True,
                        help="Dataset key: 'unsw' or 'cic'.")
    p_load.add_argument("--file", required=True,
                        help="Path to the source CSV.")
    p_load.add_argument("--limit", type=int, default=None,
                        help="Load only the first N rows (testing).")
    p_load.add_argument("--output", default=None,
                        help="Write load summary as JSON to this path.")

    # ── reconcile ─────────────────────────────────────────────────────────────
    p_rec = sub.add_parser(
        "reconcile",
        help="Compare cs.batch counts against cs.ingest_registry.",
    )
    p_rec.add_argument("--dataset", default=None,
                       help="Restrict to one dataset name (optional).")
    p_rec.add_argument("--output", default=None,
                       help="Write reconcile report as CSV to this path.")

    return parser


# ---------------------------------------------------------------------------
# Entry point
# ---------------------------------------------------------------------------

def main() -> None:
    parser = build_parser()
    args   = parser.parse_args()
    _configure_logging(args.verbose)

    dispatch = {
        "profile":   cmd_profile,
        "load":      cmd_load,
        "reconcile": cmd_reconcile,
    }
    sys.exit(dispatch[args.command](args))


if __name__ == "__main__":
    main()
