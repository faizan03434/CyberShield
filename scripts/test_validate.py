import sys, time
sys.path.insert(0, '.')
import pandas as pd
from etl.config import UNSW_NB15
from etl.validate import validate_chunk

df = pd.read_csv(
    'data/unsw/UNSW-NB15_1.csv',
    header=None, names=UNSW_NB15.columns,
    nrows=1000, dtype=str, encoding='utf-8-sig'
)

t0 = time.perf_counter()
r = validate_chunk(df, UNSW_NB15, 'test.csv', 0)
elapsed = round(time.perf_counter() - t0, 3)

result = [
    f"rows_in   = {r.total_in}",
    f"accepted  = {r.accepted}",
    f"rejected  = {r.rejected_count}",
    f"time_sec  = {elapsed}",
]
if r.accepted:
    result += [
        f"src_ip    = {r.clean['src_ip'].iloc[0]}",
        f"event_time= {r.clean['event_time'].iloc[0]}",
        f"protocol  = {r.clean['protocol'].iloc[0]}",
    ]
if r.rejection_reasons:
    result.append(f"reasons   = {r.rejection_reasons}")

output = '\n'.join(result)
print(output)

with open('C:/Temp/validate_result.txt', 'w') as f:
    f.write(output + '\n')
