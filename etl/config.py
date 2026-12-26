"""
config.py — environment and dataset configuration
==================================================
Reads .env (or the shell environment) and exposes a single Settings object
used by every other module.  Uses python-dotenv so the file is optional;
all values can be overridden via real environment variables (useful in Docker).

Dataset registry
----------------
Each dataset entry declares:
  name         canonical name used in cs.batch / cs.ingest_registry
  columns      ordered list of CSV column names as they appear in the raw file
  col_map      mapping from CSV column → database column (identity if same)
  timestamp_cols  columns that must be parsed as datetimes
  ip_cols      columns that hold IP-address strings
  label_col    the attack-label column (evaluation only; never a detection input)
  category_col sub-category column (evaluation only)
"""

from __future__ import annotations

import os
from dataclasses import dataclass, field
from pathlib import Path
from typing import Dict, List, Optional

from dotenv import load_dotenv

# ---------------------------------------------------------------------------
# Load .env from the workspace root (two levels up from etl/)
# ---------------------------------------------------------------------------
_ENV_PATH = Path(__file__).resolve().parents[1] / ".env"
load_dotenv(_ENV_PATH, override=False)   # shell env takes precedence


# ---------------------------------------------------------------------------
# Database connection
# ---------------------------------------------------------------------------
@dataclass
class DBSettings:
    host: str = field(default_factory=lambda: os.getenv("POSTGRES_HOST", "localhost"))
    port: int = field(default_factory=lambda: int(os.getenv("POSTGRES_PORT", "5432")))
    dbname: str = field(default_factory=lambda: os.getenv("POSTGRES_DB", "cybershield"))
    user: str = field(default_factory=lambda: os.getenv("POSTGRES_USER", "cybershield"))
    password: str = field(default_factory=lambda: os.getenv("POSTGRES_PASSWORD", ""))

    @property
    def dsn(self) -> str:
        """psycopg2-compatible DSN string."""
        return (
            f"host={self.host} port={self.port} "
            f"dbname={self.dbname} user={self.user} "
            f"password={self.password}"
        )

    @property
    def url(self) -> str:
        """SQLAlchemy-style URL (for pandas read_sql fallback)."""
        return (
            f"postgresql+psycopg2://{self.user}:{self.password}"
            f"@{self.host}:{self.port}/{self.dbname}"
        )


# ---------------------------------------------------------------------------
# Dataset column descriptors
# ---------------------------------------------------------------------------
@dataclass
class DatasetConfig:
    name: str                          # canonical name: 'UNSW-NB15', 'CIC-IDS2017'
    # CSV column names exactly as they appear in the raw header row.
    columns: List[str]
    # Maps CSV column name → DB column name.  Identity entries can be omitted.
    col_map: Dict[str, str] = field(default_factory=dict)
    timestamp_cols: List[str] = field(default_factory=list)
    ip_cols: List[str] = field(default_factory=list)
    label_col: Optional[str] = None    # evaluation-only attack label
    category_col: Optional[str] = None # evaluation-only sub-category


# ---------------------------------------------------------------------------
# UNSW-NB15 column layout
# Source: UNSW-NB15 feature description (45 features + label)
# Ref: Moustafa & Slay, MILCOM 2015
# ---------------------------------------------------------------------------
_UNSW_COLUMNS = [
    "srcip", "sport", "dstip", "dsport", "proto",
    "state", "dur", "sbytes", "dbytes", "sttl", "dttl",
    "sloss", "dloss", "service", "Sload", "Dload",
    "Spkts", "Dpkts", "swin", "dwin", "stcpb", "dtcpb",
    "smeansz", "dmeansz", "trans_depth", "res_bdy_len",
    "Sjit", "Djit", "Stime", "Ltime", "Sintpkt", "Dintpkt",
    "tcprtt", "synack", "ackdat",
    "is_sm_ips_ports", "ct_state_ttl", "ct_flw_http_mthd",
    "is_ftp_login", "ct_ftp_cmd", "ct_srv_src", "ct_srv_dst",
    "ct_dst_ltm", "ct_src_ltm", "ct_src_dport_ltm", "ct_dst_sport_ltm",
    "ct_dst_src_ltm",
    "attack_cat",   # evaluation-only sub-category label
    "Label",        # evaluation-only binary label (0 = normal, 1 = attack)
]

# Map CSV name → DB column name where they differ.
_UNSW_COL_MAP: Dict[str, str] = {
    "srcip":           "src_ip",
    "sport":           "src_port",
    "dstip":           "dst_ip",
    "dsport":          "dst_port",
    "proto":           "protocol",
    "dur":             "duration_sec",
    "Sload":           "sload",
    "Dload":           "dload",
    "sbytes":          "sbytes",
    "dbytes":          "dbytes",
    "Spkts":           "spkts",
    "Dpkts":           "dpkts",
    "smeansz":         "smean",
    "dmeansz":         "dmean",
    "res_bdy_len":     "response_body_len",
    "Sjit":            "sjit",
    "Djit":            "djit",
    "Stime":           "event_time",   # flow start time → event_time
    "Ltime":           "ltime",        # flow last-seen time (not in DB; dropped)
    "Sintpkt":         "sinpkt",
    "Dintpkt":         "dinpkt",
    "attack_cat":      "attack_category",
    "Label":           "dataset_label",
}

UNSW_NB15 = DatasetConfig(
    name="UNSW-NB15",
    columns=_UNSW_COLUMNS,
    col_map=_UNSW_COL_MAP,
    timestamp_cols=["Stime", "Ltime"],
    ip_cols=["srcip", "dstip"],
    label_col="Label",
    category_col="attack_cat",
)

# ---------------------------------------------------------------------------
# CIC-IDS2017 column layout
# Source: CICFlowMeter output (83 features)
# Only the subset that maps to cs.network_event is listed; extras are dropped.
# ---------------------------------------------------------------------------
_CIC_COLUMNS = [
    " Source IP", " Source Port", " Destination IP", " Destination Port",
    " Protocol", " Flow Duration",
    " Total Fwd Packets", " Total Backward Packets",
    " Total Length of Fwd Packets", " Total Length of Bwd Packets",
    " Fwd Packet Length Max", " Fwd Packet Length Min",
    " Fwd Packet Length Mean", " Fwd Packet Length Std",
    "Bwd Packet Length Max", " Bwd Packet Length Min",
    " Bwd Packet Length Mean", " Bwd Packet Length Std",
    "Flow Bytes/s", " Flow Packets/s",
    " Flow IAT Mean", " Flow IAT Std", " Flow IAT Max", " Flow IAT Min",
    "Fwd IAT Total", " Fwd IAT Mean", " Fwd IAT Std",
    " Fwd IAT Max", " Fwd IAT Min",
    "Bwd IAT Total", " Bwd IAT Mean", " Bwd IAT Std",
    " Bwd IAT Max", " Bwd IAT Min",
    "Fwd PSH Flags", " Bwd PSH Flags", " Fwd URG Flags", " Bwd URG Flags",
    " Fwd Header Length", " Bwd Header Length",
    "Fwd Packets/s", " Bwd Packets/s",
    " Min Packet Length", " Max Packet Length",
    " Packet Length Mean", " Packet Length Std", " Packet Length Variance",
    "FIN Flag Count", " SYN Flag Count", " RST Flag Count",
    " PSH Flag Count", " ACK Flag Count", " URG Flag Count",
    " CWE Flag Count", " ECE Flag Count",
    " Down/Up Ratio", " Average Packet Size", " Avg Fwd Segment Size",
    " Avg Bwd Segment Size", " Fwd Header Length.1",
    "Fwd Avg Bytes/Bulk", " Fwd Avg Packets/Bulk", " Fwd Avg Bulk Rate",
    " Bwd Avg Bytes/Bulk", " Bwd Avg Packets/Bulk", "Bwd Avg Bulk Rate",
    "Subflow Fwd Packets", " Subflow Fwd Bytes",
    " Subflow Bwd Packets", " Subflow Bwd Bytes",
    "Init_Win_bytes_forward", " Init_Win_bytes_backward",
    " act_data_pkt_fwd", " min_seg_size_forward",
    "Active Mean", " Active Std", " Active Max", " Active Min",
    "Idle Mean", " Idle Std", " Idle Max", " Idle Min",
    " Label",          # evaluation-only attack label
]

_CIC_COL_MAP: Dict[str, str] = {
    " Source IP":                    "src_ip",
    " Source Port":                  "src_port",
    " Destination IP":               "dst_ip",
    " Destination Port":             "dst_port",
    " Protocol":                     "protocol",
    " Flow Duration":                "duration_sec",   # microseconds; converted in validate.py
    " Total Fwd Packets":            "spkts",
    " Total Backward Packets":       "dpkts",
    " Total Length of Fwd Packets":  "sbytes",
    " Total Length of Bwd Packets":  "dbytes",
    " Fwd Packet Length Mean":       "smean",
    " Bwd Packet Length Mean":       "dmean",
    " Label":                        "dataset_label",
}

CIC_IDS2017 = DatasetConfig(
    name="CIC-IDS2017",
    columns=_CIC_COLUMNS,
    col_map=_CIC_COL_MAP,
    timestamp_cols=[],          # CIC-IDS2017 has no explicit timestamp column;
                                # event_time is derived from the filename date + flow start
    ip_cols=[" Source IP", " Destination IP"],
    label_col=" Label",
    category_col=None,
)

# ---------------------------------------------------------------------------
# Registry: name → DatasetConfig
# ---------------------------------------------------------------------------
DATASETS: Dict[str, DatasetConfig] = {
    "unsw":    UNSW_NB15,
    "cic":     CIC_IDS2017,
    # Short aliases
    "unsw-nb15":   UNSW_NB15,
    "cic-ids2017": CIC_IDS2017,
}


# ---------------------------------------------------------------------------
# ETL runtime settings
# ---------------------------------------------------------------------------
@dataclass
class ETLSettings:
    chunk_size: int = field(
        default_factory=lambda: int(os.getenv("ETL_CHUNK_SIZE", "50000"))
    )
    data_dir: Path = field(
        default_factory=lambda: Path(os.getenv("DATA_DIR", "data"))
    )
    stage_schema: str = "cs"
    stage_table: str = "network_event_stage"   # temp staging table
    target_schema: str = "cs"
    target_table: str = "network_event"


# ---------------------------------------------------------------------------
# Convenience singleton accessors
# ---------------------------------------------------------------------------
_db: Optional[DBSettings] = None
_etl: Optional[ETLSettings] = None


def db_settings() -> DBSettings:
    global _db
    if _db is None:
        _db = DBSettings()
    return _db


def etl_settings() -> ETLSettings:
    global _etl
    if _etl is None:
        _etl = ETLSettings()
    return _etl


def dataset_config(key: str) -> DatasetConfig:
    """Return DatasetConfig for 'unsw', 'cic', or full dataset name."""
    key_lower = key.lower()
    if key_lower not in DATASETS:
        raise ValueError(
            f"Unknown dataset '{key}'. "
            f"Valid keys: {sorted(DATASETS.keys())}"
        )
    return DATASETS[key_lower]
