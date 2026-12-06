"""
cli.py — CyberShield ETL command-line interface
================================================
Commands
--------
  profile   Profile a dataset CSV without loading anything.
  load      Run the full ETL pipeline (validate → stage → COPY → insert).
  reconcile Compare cs.batch loaded_rows against cs.ingest_registry counts.

Usage examples
--------------
  python -m etl.cli profile --dataset unsw --file data/UNSW_NB15_training-set.csv
  python -m etl.cli load --dataset unsw --file data/UNSW_NB15_training-set.csv
  python -m etl.cli load --dataset unsw --file data/UNSW_NB15_training-set.csv --limit 100000
  python -m etl.cli load --dataset cic  --file data/Friday-WorkingHours.pcap_ISCX.csv
  python -m etl.cli reconcile
  python -m etl.cli reconcile --dataset unsw
"""

from __future__ import annotations

import argparse
import json
import logging
import sys
from pathlib import Path

from . import TRANSFORM_VERSION
from .config import dataset_config
from .load import load_file, reconcile
from .profile import print_profile, profile_dataset, save_profile

# ---------------------------------------------------------------------------
# Logging setup
# ---------------------------------------------------------------------------

def _configure_logging(verbose: bool) -> None:
    level = logging.DEBUG if verbose else logging.INFO
    fmt = "%(asctime)s  %(levelname)-8s  %(name)s  %(message)s"
    logging.basicConfig(level=level, format=fmt, stream=sys.stderr)
    # Suppress noisy third-party loggers unless verbose.
    if not verbose:
        logging.getLogger("psycopg2").setLevel(logging.WARNING)


# ---------------------------------------------------------------------------
# Command: profile
# ---------------------------------------------------------------------------

def cmd_profile(args: argparse.Namespace) -> int:
    cfg = dataset_config(args.dataset)
    csv_path = Path(args.file)

    if not csv_path.exists():
        print(f"ERROR: file not found: {csv_path}", file=sys.stderr)
        return 1

    report = profile_dataset(
        csv_path=csv_path,
        dataset_cfg=cfg,
        limit=args.limit,
    )
    print_profile(report)

    if args.output:
        save_profile(report, Path(args.output))
        print(f"Profile saved to {args.output}")

    return 0


# ---------------------------------------------------------------------------
# Command: load
# ---------------------------------------------------------------------------

def cmd_load(args: argparse.Namespace) -> int:
    cfg = dataset_config(args.dataset)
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

    summary = load_file(
        csv_path=csv_path,
        dataset_cfg=cfg,
        limit=args.limit,
    )

    print(
        f"\n{'─'*50}\n"
        f"batch_id     : {summary['batch_id']}\n"
        f"loaded_rows  : {summary['loaded_rows']:,}\n"
        f"skipped_rows : {summary['skipped_rows']:,}  (already in ingest_registry)\n"
        f"rejected_rows: {summary['rejected_rows']:,}  (failed validation)\n"
        f"elapsed      : {summary['elapsed_sec']}s\n"
        f"throughput   : {summary['rows_per_sec']:,.0f} rows/sec\n"
        f"{'─'*50}"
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
    dataset = getattr(args, "dataset", None)

    print(
        f"Reconciling {'dataset=' + dataset if dataset else 'all datasets'} ...\n"
    )
    df = reconcile(dataset=dataset)

    if df.empty:
        print("No batches found.")
        return 0

    # Align column widths for readability.
    discrepant = df[df["discrepancy"].abs() > 0]
    ok_count = len(df) - len(discrepant)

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
    )
    parser.add_argument(
        "-v", "--verbose",
        action="store_true",
        help="Enable DEBUG-level logging.",
    )

    sub = parser.add_subparsers(dest="command", required=True)

    # ── profile ──────────────────────────────────────────────────────────────
    p_profile = sub.add_parser("profile", help="Profile a CSV without loading.")
    p_profile.add_argument(
        "--dataset", required=True,
        help="Dataset key: 'unsw' or 'cic'.",
    )
    p_profile.add_argument(
        "--file", required=True,
        help="Path to the source CSV.",
    )
    p_profile.add_argument(
        "--limit", type=int, default=None,
        help="Profile only the first N rows.",
    )
    p_profile.add_argument(
        "--output", default=None,
        help="Optional path to write the profile report as JSON.",
    )

    # ── load ─────────────────────────────────────────────────────────────────
    p_load = sub.add_parser("load", help="Validate and load a dataset CSV.")
    p_load.add_argument(
        "--dataset", required=True,
        help="Dataset key: 'unsw' or 'cic'.",
    )
    p_load.add_argument(
        "--file", required=True,
        help="Path to the source CSV.",
    )
    p_load.add_argument(
        "--limit", type=int, default=None,
        help="Load only the first N rows (useful for testing).",
    )
    p_load.add_argument(
        "--output", default=None,
        help="Optional path to write the load summary as JSON.",
    )

    # ── reconcile ─────────────────────────────────────────────────────────────
    p_rec = sub.add_parser(
        "reconcile",
        help="Compare cs.batch counts against cs.ingest_registry.",
    )
    p_rec.add_argument(
        "--dataset", default=None,
        help="Restrict reconcile to one dataset name (optional).",
    )
    p_rec.add_argument(
        "--output", default=None,
        help="Optional path to write the reconcile report as CSV.",
    )

    return parser


# ---------------------------------------------------------------------------
# Entry point
# ---------------------------------------------------------------------------

def main() -> None:
    parser = build_parser()
    args = parser.parse_args()
    _configure_logging(args.verbose)

    dispatch = {
        "profile":   cmd_profile,
        "load":      cmd_load,
        "reconcile": cmd_reconcile,
    }

    handler = dispatch.get(args.command)
    if handler is None:
        parser.print_help()
        sys.exit(1)

    sys.exit(handler(args))


if __name__ == "__main__":
    main()
