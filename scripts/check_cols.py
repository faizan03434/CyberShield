"""Quick speed test for validate_chunk on 1000 UNSW rows."""
import sys, time
sys.path.insert(0, '.')
import pandas as pd
from etl.config import UNSW_NB15
from etl.validate import validate_chunk

df = pd.read_csv(
    "data/unsw/UNSW-NB15_1.csv",
    header=None, names=UNSW_NB15.columns,
    nrows=1000, dtype=str, encoding="utf-8-sig",
)
print(f"Loaded {len(df)} rows")

t0 = time.perf_counter()
result = validate_chunk(df, UNSW_NB15, "test.csv", 0)
elapsed = time.perf_counter() - t0

print(f"Time    : {elapsed:.2f}s")
print(f"Accepted: {result.accepted}")
print(f"Rejected: {result.rejected_count}")
if result.rejection_reasons:
    print(f"Reasons : {result.rejection_reasons}")
if result.accepted > 0:
    c = result.clean
    print(f"event_time[0]: {c['event_time'].iloc[0]}")
    print(f"src_ip[0]:     {c['src_ip'].iloc[0]}")
    print(f"protocol[0]:   {c['protocol'].iloc[0]}")
