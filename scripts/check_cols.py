"""Test ETL pipeline with 5 rows from UNSW-NB15_1.csv"""
import sys
sys.path.insert(0, '.')
import pandas as pd
from etl.config import UNSW_NB15
from etl.validate import validate_chunk

# Simulate exactly what load.py _read_chunks does now
col_names = UNSW_NB15.columns
df = pd.read_csv(
    "data/unsw/UNSW-NB15_1.csv",
    header=None,
    names=col_names,
    nrows=5,
    dtype=str,
    encoding="utf-8-sig",
)

print("=== After read_csv ===")
print("srcip[0]:", repr(df['srcip'].iloc[0]))
print("Stime[0]:", repr(df['Stime'].iloc[0]))

# Run validate
result = validate_chunk(df, UNSW_NB15, "test.csv", 0)
print(f"\nAccepted: {result.accepted}, Rejected: {result.rejected_count}")
if result.rejection_reasons:
    print("Reasons:", result.rejection_reasons)
if result.accepted > 0:
    c = result.clean
    print("event_time[0]:", c['event_time'].iloc[0])
    print("src_ip[0]:    ", c['src_ip'].iloc[0])
    print("dst_ip[0]:    ", c['dst_ip'].iloc[0])
    print("protocol[0]:  ", c['protocol'].iloc[0])
