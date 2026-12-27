from pathlib import Path
import pandas as pd
from data_sources import reference_pair
from driver_analysis import prepare_lap, align_laps, sector_table, segment_table, region_metrics

ROOT = Path(__file__).resolve().parents[1]
out = ROOT / "04_Results"
out.mkdir(exist_ok=True)
a,b = reference_pair()
frames,delta = align_laps(prepare_lap(a),prepare_lap(b))
sector_table(a,b).to_csv(out/"DPA_01_Sector_Timing.csv",index=False)
segment_table(frames[0].progress_pct,delta,10).to_csv(out/"DPA_02_Time_Loss.csv",index=False)
ma,mb = [region_metrics(d,(0,100)) for d in frames]
pd.DataFrame([{"Metric":k,"A":ma[k],"B":mb[k],"B − A":mb[k]-ma[k]} for k in ma if k in mb]).to_csv(out/"DPA_03_Metrics.csv",index=False)
print(sector_table(a,b).round(3).to_string(index=False))
